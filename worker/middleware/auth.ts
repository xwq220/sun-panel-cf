import type { MiddlewareHandler } from 'hono'
import type { AppVariables, AuthUser, Env } from '../env'
import { resolveJwtSecret, sha256Hex, verifyJwt } from '../lib/crypto'
import { DEFAULT_ADMIN_HASH } from '../lib/dbInit'
import { ERR, fail } from '../lib/response'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

function extractToken(req: Request): string | null {
  const headerToken = req.headers.get('token')?.trim()
  if (headerToken) return headerToken
  const auth = req.headers.get('authorization')?.trim()
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim()
  }
  return null
}

export async function revokeToken(env: Env, token: string): Promise<void> {
  const tokenHash = await sha256Hex(token)
  const secret = await resolveJwtSecret(env)
  const payload = await verifyJwt(token, secret)
  const expiresAt = payload?.exp ?? Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7

  if (env.KV) {
    await env.KV.delete(`sess:${tokenHash}`).catch(() => null)
  }

  if (env.DB) {
    await env.DB.batch([
      env.DB.prepare(
        'INSERT OR REPLACE INTO revoked_token (token_hash, expires_at) VALUES (?, ?)',
      ).bind(tokenHash, expiresAt),
      // Lazily prune expired revocation rows
      env.DB.prepare('DELETE FROM revoked_token WHERE expires_at < ?').bind(
        Math.floor(Date.now() / 1000),
      ),
    ]).catch(() => null)
  }
}

export async function bumpUserTokenVersion(env: Env, userId: number): Promise<void> {
  if (!env.DB) return
  await env.DB.prepare(
    'UPDATE user SET token_version = COALESCE(token_version, 1) + 1, updated_at = unixepoch() WHERE id = ?',
  )
    .bind(userId)
    .run()
    .catch(() => null)
}

async function resolveUserByToken(env: Env, token: string): Promise<AuthUser | null> {
  const secret = await resolveJwtSecret(env)
  const jwt = await verifyJwt(token, secret)
  if (!jwt) return null

  const tokenHash = await sha256Hex(token)

  // Check D1 revocation list + user status & token_version in one batch (works without KV!)
  const [revokedRow, userRow] = await Promise.all([
    env.DB.prepare('SELECT 1 AS revoked FROM revoked_token WHERE token_hash = ? AND expires_at >= ?')
      .bind(tokenHash, Math.floor(Date.now() / 1000))
      .first<{ revoked: number }>()
      .catch(() => null),
    env.DB.prepare(
      'SELECT id, username, password, name, head_image, status, role, mail, COALESCE(token_version, 1) AS token_version FROM user WHERE id = ? AND status = 1',
    )
      .bind(jwt.sub)
      .first<{
        id: number
        username: string
        password: string
        name: string
        head_image: string
        status: number
        role: number
        mail: string
        token_version: number
      }>(),
  ])

  if (revokedRow) return null
  if (!userRow) return null

  // Enforce token_version match so password changes & admin disable instantly invalidate old tokens
  const tokenVer = typeof jwt.ver === 'number' ? jwt.ver : 1
  if (tokenVer !== userRow.token_version) return null

  return {
    id: userRow.id,
    username: userRow.username,
    name: userRow.name,
    headImage: userRow.head_image,
    status: userRow.status,
    role: userRow.role,
    mail: userRow.mail,
    tokenVersion: userRow.token_version,
    isDefaultPassword: userRow.role === 1 && userRow.password === DEFAULT_ADMIN_HASH,
  }
}

export const requireAuth: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const token = extractToken(c.req.raw)
  if (!token) {
    return fail(c, ERR.NOT_LOGGED_IN, 'Not logged in yet')
  }
  const user = await resolveUserByToken(c.env, token)
  if (!user) {
    return fail(c, ERR.TOKEN_EXPIRED, 'Token expired or invalid')
  }
  c.set('user', user)
  c.set('token', token)
  c.set('visitMode', 0)
  await next()
}

export const requireAdmin: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const user = c.get('user')
  if (!user) {
    return fail(c, ERR.NOT_LOGGED_IN, 'Not logged in yet')
  }
  if (user.role !== 1) {
    return fail(c, ERR.NO_PERMISSION, 'Admin permission required')
  }
  await next()
}

/**
 * Allows either an authenticated user (visitMode = 0) OR the configured public guest user (visitMode = 1).
 * Matches Sun-Panel's PublicModeInterceptor.
 */
export const allowPublicMode: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const token = extractToken(c.req.raw)
  if (token) {
    const user = await resolveUserByToken(c.env, token)
    if (user) {
      c.set('user', user)
      c.set('token', token)
      c.set('visitMode', 0)
      await next()
      return
    }
  }

  // Fallback to configured public visit user
  const setting = await c.env.DB.prepare(
    'SELECT config_value FROM system_setting WHERE config_name = ?',
  )
    .bind('panel_public_user_id')
    .first<{ config_value: string }>()

  if (setting?.config_value) {
    const publicUserId = Number(setting.config_value)
    if (Number.isFinite(publicUserId) && publicUserId > 0) {
      const row = await c.env.DB.prepare(
        'SELECT id, username, name, head_image, status, role, mail, COALESCE(token_version, 1) AS token_version FROM user WHERE id = ?',
      )
        .bind(publicUserId)
        .first<{
          id: number
          username: string
          name: string
          head_image: string
          status: number
          role: number
          mail: string
          token_version: number
        }>()

      if (row) {
        c.set('user', {
          id: row.id,
          username: row.username,
          name: row.name,
          headImage: row.head_image,
          status: row.status,
          role: row.role,
          mail: row.mail,
          tokenVersion: row.token_version,
        })
        c.set('token', null)
        c.set('visitMode', 1)
        await next()
        return
      }
    }
  }

  return fail(c, ERR.NOT_LOGGED_IN, 'Not logged in yet')
}

export const requireOpenApiToken: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const token =
    c.req.header('token')?.trim() ||
    c.req.header('authorization')?.replace(/^Bearer\s+/i, '').trim() ||
    ''
  if (!token) {
    return fail(c, ERR.NOT_LOGGED_IN, 'OpenAPI token required')
  }

  const row = await c.env.DB.prepare(
    `SELECT u.id, u.username, u.name, u.head_image, u.status, u.role, u.mail, COALESCE(u.token_version, 1) AS token_version
     FROM open_api_token t
     JOIN user u ON u.id = t.user_id
     WHERE t.token = ? AND u.status = 1`,
  )
    .bind(token)
    .first<{
      id: number
      username: string
      name: string
      head_image: string
      status: number
      role: number
      mail: string
      token_version: number
    }>()

  if (!row) {
    return fail(c, ERR.TOKEN_EXPIRED, 'Invalid OpenAPI token')
  }

  c.set('user', {
    id: row.id,
    username: row.username,
    name: row.name,
    headImage: row.head_image,
    status: row.status,
    role: row.role,
    mail: row.mail,
    tokenVersion: row.token_version,
  })
  c.set('token', token)
  c.set('visitMode', 0)
  await next()
}

import type { MiddlewareHandler } from 'hono'
import type { AppVariables, AuthUser, Env } from '../env'
import { getJwtSecret, verifyJwt } from '../lib/crypto'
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

async function resolveUserByToken(env: Env, token: string): Promise<AuthUser | null> {
  // Fast path: check KV session cache first
  const cached = await env.KV.get<AuthUser>(`sess:${token}`, 'json')
  if (cached && cached.id) {
    return cached
  }

  // Fallback: verify stateless HMAC-SHA256 JWT (zero DB read if valid & active)
  const jwt = await verifyJwt(token, getJwtSecret(env.JWT_SECRET))
  if (!jwt) return null

  const row = await env.DB.prepare(
    'SELECT id, username, name, head_image, status, role, mail FROM user WHERE id = ? AND status = 1',
  )
    .bind(jwt.sub)
    .first<{
      id: number
      username: string
      name: string
      head_image: string
      status: number
      role: number
      mail: string
    }>()

  if (!row) return null
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    headImage: row.head_image,
    status: row.status,
    role: row.role,
    mail: row.mail,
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
        'SELECT id, username, name, head_image, status, role, mail FROM user WHERE id = ?',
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
    `SELECT u.id, u.username, u.name, u.head_image, u.status, u.role, u.mail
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
  })
  c.set('token', token)
  c.set('visitMode', 0)
  await next()
}

import { Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import { hashPassword, randomToken, resolveJwtSecret, signJwt, verifyPassword } from '../lib/crypto'
import { DEFAULT_ADMIN_HASH } from '../lib/dbInit'
import { fetchProbeSnapshot } from '../lib/probeAdapter'
import { ERR, fail, ok, okList, readJson } from '../lib/response'
import {
  allowPublicMode,
  bumpUserTokenVersion,
  requireAdmin,
  requireAuth,
  revokeToken,
} from '../middleware/auth'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

const ALLOWED_IMAGE_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.avif',
])

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
}

const MAX_LOGIN_FAILS = 5
const LOGIN_LOCK_SECONDS = 15 * 60

export const systemRoutes = new Hono<HonoEnv>()

async function verifyTurnstileIfEnabled(env: Env, token: string, remoteIp: string): Promise<boolean> {
  if (!env.TURNSTILE_SECRET_KEY) return true
  const settingRow = await env.DB.prepare(
    'SELECT config_value FROM system_setting WHERE config_name = ?',
  )
    .bind('global_site_setting')
    .first<{ config_value: string }>()
    .catch(() => null)
  let enabled = false
  try {
    const parsed = JSON.parse(settingRow?.config_value || '{}') as { isEnableLoginCaptcha?: boolean }
    enabled = Boolean(parsed.isEnableLoginCaptcha)
  } catch {
    enabled = false
  }
  if (!enabled) return true
  if (!token) return false

  try {
    const form = new URLSearchParams()
    form.set('secret', env.TURNSTILE_SECRET_KEY)
    form.set('response', token)
    if (remoteIp) form.set('remoteip', remoteIp)
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(5000),
    })
    const data = (await res.json()) as { success?: boolean }
    return Boolean(data.success)
  } catch {
    return false
  }
}

// --- Login / Logout ---
systemRoutes.post('/login', async (c) => {
  const body = await readJson<{ username?: string; password?: string; turnstileToken?: string }>(c)
  const username = (body.username || '').trim()
  const password = body.password || ''

  if (!username || !password) {
    return fail(c, ERR.PARAM_ERROR, '请输入用户名和密码')
  }

  const clientIp = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const attemptKey = `${clientIp}:${username.toLowerCase()}`
  const nowSec = Math.floor(Date.now() / 1000)

  // Brute-force lock check (D1-backed, works without KV)
  const attemptRow = await c.env.DB.prepare(
    'SELECT fail_count, locked_until FROM login_attempt WHERE attempt_key = ?',
  )
    .bind(attemptKey)
    .first<{ fail_count: number; locked_until: number }>()
    .catch(() => null)

  if (attemptRow && attemptRow.locked_until > nowSec) {
    const waitMin = Math.ceil((attemptRow.locked_until - nowSec) / 60)
    return fail(c, ERR.RATE_LIMITED, `登录失败次数过多，请 ${waitMin} 分钟后重试`)
  }

  const captchaOk = await verifyTurnstileIfEnabled(c.env, body.turnstileToken || '', clientIp)
  if (!captchaOk) {
    return fail(c, ERR.CAPTCHA_ERROR, '人机验证失败，请重试')
  }

  const row = await c.env.DB.prepare(
    'SELECT id, username, password, name, head_image, status, role, mail, COALESCE(token_version, 1) AS token_version FROM user WHERE username = ?',
  )
    .bind(username)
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
    }>()

  const valid = row ? await verifyPassword(password, row.password) : false
  if (!row || !valid) {
    const nextFails = (attemptRow?.fail_count || 0) + 1
    const lockedUntil = nextFails >= MAX_LOGIN_FAILS ? nowSec + LOGIN_LOCK_SECONDS : 0
    await c.env.DB.prepare(
      `INSERT INTO login_attempt (attempt_key, fail_count, locked_until, updated_at)
       VALUES (?, ?, ?, unixepoch())
       ON CONFLICT(attempt_key) DO UPDATE SET
         fail_count = excluded.fail_count,
         locked_until = excluded.locked_until,
         updated_at = unixepoch()`,
    )
      .bind(attemptKey, nextFails, lockedUntil)
      .run()
      .catch(() => null)

    if (lockedUntil > nowSec) {
      return fail(c, ERR.RATE_LIMITED, '连续登录失败次数过多，账号已临时锁定 15 分钟')
    }
    return fail(c, ERR.BAD_CREDENTIALS, '用户名或密码错误')
  }

  if (row.status !== 1) {
    return fail(c, ERR.ACCOUNT_DISABLED, '账号已被禁用或未激活')
  }

  // Clear failed attempts on successful login
  if (attemptRow) {
    await c.env.DB.prepare('DELETE FROM login_attempt WHERE attempt_key = ?')
      .bind(attemptKey)
      .run()
      .catch(() => null)
  }

  const secret = await resolveJwtSecret(c.env)
  const jwt = await signJwt(
    { sub: row.id, username: row.username, role: row.role, ver: row.token_version },
    secret,
    60 * 60 * 24 * 7,
  )

  const userPayload = {
    id: row.id,
    username: row.username,
    name: row.name,
    headImage: row.head_image,
    status: row.status,
    role: row.role,
    mail: row.mail,
    isDefaultPassword: row.role === 1 && row.password === DEFAULT_ADMIN_HASH,
  }

  return ok(c, { ...userPayload, token: jwt })
})

systemRoutes.post('/logout', requireAuth, async (c) => {
  const token = c.get('token')
  const user = c.get('user')!
  const body = await readJson<{ allDevices?: boolean }>(c)

  if (body.allDevices) {
    await bumpUserTokenVersion(c.env, user.id)
  } else if (token) {
    await revokeToken(c.env, token)
  }
  return ok(c)
})

// --- User Profile ---
systemRoutes.post('/user/getInfo', requireAuth, async (c) => {
  const u = c.get('user')!
  return ok(c, {
    id: u.id,
    username: u.username,
    name: u.name,
    headImage: u.headImage,
    role: u.role,
    isDefaultPassword: Boolean(u.isDefaultPassword),
  })
})

systemRoutes.post('/user/getAuthInfo', allowPublicMode, async (c) => {
  const u = c.get('user')!
  const visitMode = c.get('visitMode')
  return ok(c, {
    user: {
      id: u.id,
      username: u.username,
      name: u.name,
      headImage: u.headImage,
      role: u.role,
      isDefaultPassword: visitMode === 0 && Boolean(u.isDefaultPassword),
    },
    visitMode,
  })
})

systemRoutes.post('/user/updateInfo', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ name?: string; headImage?: string }>(c)
  const name = (body.name || '').trim()
  if (name.length < 2 || name.length > 30) {
    return fail(c, ERR.PARAM_ERROR, '昵称长度需在 2 到 30 个字符之间')
  }
  const headImage = (body.headImage || '').trim()

  await c.env.DB.prepare('UPDATE user SET name = ?, head_image = ?, updated_at = unixepoch() WHERE id = ?')
    .bind(name, headImage, u.id)
    .run()

  return ok(c)
})

systemRoutes.post('/user/updatePassword', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ oldPassword?: string; newPassword?: string }>(c)
  if (!body.oldPassword || !body.newPassword || body.newPassword.length < 6) {
    return fail(c, ERR.PARAM_ERROR, '请输入当前密码与至少 6 位的新密码')
  }

  const row = await c.env.DB.prepare(
    'SELECT password, COALESCE(token_version, 1) AS token_version FROM user WHERE id = ?',
  )
    .bind(u.id)
    .first<{ password: string; token_version: number }>()
  if (!row || !(await verifyPassword(body.oldPassword, row.password))) {
    return fail(c, ERR.OLD_PASSWORD_ERROR, '当前密码不正确')
  }

  const newHash = await hashPassword(body.newPassword)
  const nextVersion = row.token_version + 1
  await c.env.DB.prepare(
    'UPDATE user SET password = ?, token_version = ?, updated_at = unixepoch() WHERE id = ?',
  )
    .bind(newHash, nextVersion, u.id)
    .run()

  // Issue a fresh JWT for the current session while all other sessions are immediately invalidated
  const secret = await resolveJwtSecret(c.env)
  const freshToken = await signJwt(
    { sub: u.id, username: u.username, role: u.role, ver: nextVersion },
    secret,
    60 * 60 * 24 * 7,
  )
  return ok(c, { token: freshToken })
})

// --- File Management (R2 + Public Gallery) ---
systemRoutes.post('/file/uploadImg', requireAuth, async (c) => {
  const u = c.get('user')!
  const formData = await c.req.formData().catch(() => null)
  if (!formData) {
    return fail(c, ERR.UPLOAD_FAILED, '无效的表单上传数据')
  }
  const fileEntry = (formData.get('imgfile') || formData.get('file')) as unknown
  if (!(fileEntry instanceof File)) {
    return fail(c, ERR.UPLOAD_FAILED, '未检测到上传文件（字段名 imgfile）')
  }
  const fileType = Number(formData.get('type') || 2)
  const isPublic = u.role === 1 && String(formData.get('isPublic') || '') === '1' ? 1 : 0
  const originalName = fileEntry.name || 'upload.png'
  const dotIdx = originalName.lastIndexOf('.')
  const ext = dotIdx >= 0 ? originalName.slice(dotIdx).toLowerCase() : '.png'

  if (!ALLOWED_IMAGE_EXTS.has(ext)) {
    return fail(c, ERR.UNSUPPORTED_FORMAT, `不支持的文件格式: ${ext}`)
  }
  if (ext === '.svg' && u.role !== 1) {
    return fail(c, ERR.NO_PERMISSION, '出于安全考虑，仅管理员可上传 SVG 文件')
  }

  const maxBytes = 10 * 1024 * 1024
  if (fileEntry.size > maxBytes) {
    return fail(c, ERR.UPLOAD_FAILED, '单个文件不能超过 10 MB')
  }

  if (!c.env.BUCKET) {
    return fail(
      c,
      ERR.UPLOAD_FAILED,
      '当前未绑定 Cloudflare R2 存储桶（BUCKET），请在 Cloudflare 控制台绑定 R2 后再上传本地图片，或直接使用 Iconify / 外链图片 URL。',
    )
  }

  const now = new Date()
  const key = `uploads/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomToken(12)}${ext}`
  const bytes = await fileEntry.arrayBuffer()

  await c.env.BUCKET.put(key, bytes, {
    httpMetadata: {
      contentType: CONTENT_TYPES[ext] || fileEntry.type || 'application/octet-stream',
      cacheControl: 'public, max-age=31536000, immutable',
    },
  })

  await c.env.DB.prepare(
    'INSERT INTO file (src, user_id, file_name, type, ext, size, is_public) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(key, u.id, originalName, fileType, ext, fileEntry.size, isPublic)
    .run()

  return ok(c, { imageUrl: `/${key}` })
})

systemRoutes.post('/file/getList', requireAuth, async (c) => {
  const u = c.get('user')!
  const { results } = await c.env.DB.prepare(
    `SELECT id, src, user_id, file_name, type, ext, size, COALESCE(is_public, 0) AS is_public, created_at, updated_at
     FROM file
     WHERE user_id = ? OR COALESCE(is_public, 0) = 1
     ORDER BY created_at DESC LIMIT 200`,
  )
    .bind(u.id)
    .all<{
      id: number
      src: string
      user_id: number
      file_name: string
      type: number
      ext: string
      size: number
      is_public: number
      created_at: number
      updated_at: number
    }>()

  const list = (results || []).map((r) => ({
    id: r.id,
    src: `/${r.src}`,
    path: `/${r.src}`,
    fileName: r.file_name,
    type: r.type,
    ext: r.ext,
    size: r.size,
    isPublic: r.is_public === 1,
    isOwner: r.user_id === u.id,
    createTime: r.created_at * 1000,
    updateTime: r.updated_at * 1000,
  }))
  return okList(c, list, list.length)
})

systemRoutes.post('/file/togglePublic', requireAuth, requireAdmin, async (c) => {
  const body = await readJson<{ id?: number; isPublic?: boolean }>(c)
  if (!body.id) return fail(c, ERR.PARAM_ERROR, 'id is required')
  await c.env.DB.prepare('UPDATE file SET is_public = ?, updated_at = unixepoch() WHERE id = ?')
    .bind(body.isPublic ? 1 : 0, body.id)
    .run()
  return ok(c)
})

systemRoutes.post('/file/deletes', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ ids?: number[] }>(c)
  const ids = Array.isArray(body.ids) ? body.ids.filter((n) => Number.isFinite(n)) : []
  if (ids.length === 0) return ok(c)

  const placeholders = ids.map(() => '?').join(',')
  const { results } =
    u.role === 1
      ? await c.env.DB.prepare(`SELECT id, src FROM file WHERE id IN (${placeholders})`)
          .bind(...ids)
          .all<{ id: number; src: string }>()
      : await c.env.DB.prepare(
          `SELECT id, src FROM file WHERE user_id = ? AND id IN (${placeholders})`,
        )
          .bind(u.id, ...ids)
          .all<{ id: number; src: string }>()

  for (const row of results || []) {
    if (c.env.BUCKET) await c.env.BUCKET.delete(row.src).catch(() => null)
  }

  if (u.role === 1) {
    await c.env.DB.prepare(`DELETE FROM file WHERE id IN (${placeholders})`).bind(...ids).run()
  } else {
    await c.env.DB.prepare(`DELETE FROM file WHERE user_id = ? AND id IN (${placeholders})`)
      .bind(u.id, ...ids)
      .run()
  }

  return ok(c)
})

// --- Module Config ---
systemRoutes.post('/system/moduleConfig/getByName', allowPublicMode, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ name?: string }>(c)
  if (!body.name) return fail(c, ERR.PARAM_ERROR, 'Config name is required')

  const row = await c.env.DB.prepare(
    'SELECT value_json FROM module_config WHERE user_id = ? AND name = ?',
  )
    .bind(u.id, body.name)
    .first<{ value_json: string }>()

  if (!row) return ok(c, null)
  try {
    return ok(c, JSON.parse(row.value_json))
  } catch {
    return ok(c, null)
  }
})

systemRoutes.post('/system/moduleConfig/save', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ name?: string; value?: unknown }>(c)
  if (!body.name) return fail(c, ERR.PARAM_ERROR, 'Config name is required')

  await c.env.DB.prepare(
    `INSERT INTO module_config (user_id, name, value_json, updated_at)
     VALUES (?, ?, ?, unixepoch())
     ON CONFLICT(user_id, name) DO UPDATE SET value_json = excluded.value_json, updated_at = unixepoch()`,
  )
    .bind(u.id, body.name, JSON.stringify(body.value ?? {}))
    .run()
  return ok(c)
})

// --- Notice ---
systemRoutes.post('/notice/getListByDisplayType', async (c) => {
  const body = await readJson<{ displayType?: number }>(c)
  const displayType = Number(body.displayType || 2)
  const { results } = await c.env.DB.prepare(
    'SELECT id, title, content, display_type, one_read, url, is_login FROM notice WHERE display_type = ? ORDER BY id DESC',
  )
    .bind(displayType)
    .all()
  return okList(c, results || [])
})

// --- OpenAPI Token Management ---
systemRoutes.post('/openApi/getTokenStatusInfo', requireAuth, async (c) => {
  const u = c.get('user')!
  const row = await c.env.DB.prepare('SELECT token FROM open_api_token WHERE user_id = ?')
    .bind(u.id)
    .first<{ token: string }>()
  return ok(c, { status: Boolean(row?.token), token: row?.token || '' })
})

systemRoutes.post('/openApi/refreshToken', requireAuth, async (c) => {
  const u = c.get('user')!
  const token = `sp_${randomToken(20)}`
  await c.env.DB.prepare(
    `INSERT INTO open_api_token (user_id, token, updated_at)
     VALUES (?, ?, unixepoch())
     ON CONFLICT(user_id) DO UPDATE SET token = excluded.token, updated_at = unixepoch()`,
  )
    .bind(u.id, token)
    .run()
  return ok(c, { token })
})

systemRoutes.post('/openApi/deleteToken', requireAuth, async (c) => {
  const u = c.get('user')!
  await c.env.DB.prepare('DELETE FROM open_api_token WHERE user_id = ?').bind(u.id).run()
  return ok(c)
})

// --- Legacy /system/monitor/* bridged to CF-Server-Monitor summary ---
systemRoutes.post('/system/monitor/getAll', allowPublicMode, async (c) => {
  const snapshot = await fetchProbeSnapshot(c.env)
  return ok(c, {
    cpuInfo: { usages: [snapshot.summary.avgCpu] },
    memoryInfo: {
      usedPercent: snapshot.summary.avgRamPercent,
      total: 0,
      used: 0,
    },
    probe: snapshot,
  })
})

systemRoutes.post('/about', async (c) => {
  return ok(c, {
    versionName: c.env.APP_VERSION || '1.2.0-cf',
    runtime: 'Cloudflare Workers',
    appName: c.env.APP_NAME || 'Sun-Panel CF',
  })
})

systemRoutes.post('/openness/proIsExpired', async (c) => {
  return ok(c, false)
})

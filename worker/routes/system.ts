import { Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import { getJwtSecret, hashPassword, randomToken, signJwt, verifyPassword } from '../lib/crypto'
import { fetchProbeSnapshot } from '../lib/probeAdapter'
import { ERR, fail, ok, okList } from '../lib/response'
import { allowPublicMode, requireAuth } from '../middleware/auth'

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

export const systemRoutes = new Hono<HonoEnv>()

// --- Login / Logout ---
systemRoutes.post('/login', async (c) => {
  const body = await c.req.json<{ username?: string; password?: string }>().catch(() => ({} as { username?: string; password?: string }))
  const username = (body.username || '').trim()
  const password = body.password || ''

  if (!username || !password) {
    return fail(c, ERR.PARAM_ERROR, 'Username and password are required')
  }

  const row = await c.env.DB.prepare(
    'SELECT id, username, password, name, head_image, status, role, mail FROM user WHERE username = ?',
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
    }>()

  if (!row) {
    return fail(c, ERR.BAD_CREDENTIALS, 'Incorrect username or password')
  }

  const valid = await verifyPassword(password, row.password)
  if (!valid) {
    return fail(c, ERR.BAD_CREDENTIALS, 'Incorrect username or password')
  }

  if (row.status !== 1) {
    return fail(c, ERR.ACCOUNT_DISABLED, 'Account disabled or not activated')
  }

  const jwt = await signJwt(
    { sub: row.id, username: row.username, role: row.role },
    getJwtSecret(c.env.JWT_SECRET),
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
  }

  // Store lightweight session in KV for instant invalidation on logout
  await c.env.KV.put(`sess:${jwt}`, JSON.stringify(userPayload), { expirationTtl: 60 * 60 * 24 * 7 })

  return ok(c, { ...userPayload, token: jwt })
})

systemRoutes.post('/logout', requireAuth, async (c) => {
  const token = c.get('token')
  if (token) {
    await c.env.KV.delete(`sess:${token}`)
  }
  return ok(c)
})

// --- User Profile ---
systemRoutes.post('/user/getInfo', requireAuth, async (c) => {
  const u = c.get('user')!
  return ok(c, { id: u.id, username: u.username, name: u.name, headImage: u.headImage, role: u.role })
})

systemRoutes.post('/user/getAuthInfo', allowPublicMode, async (c) => {
  const u = c.get('user')!
  const visitMode = c.get('visitMode')
  return ok(c, {
    user: { id: u.id, username: u.username, name: u.name, headImage: u.headImage, role: u.role },
    visitMode,
  })
})

systemRoutes.post('/user/updateInfo', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{ name?: string; headImage?: string }>().catch(() => ({} as { name?: string; headImage?: string }))
  const name = (body.name || '').trim()
  if (name.length < 2 || name.length > 30) {
    return fail(c, ERR.PARAM_ERROR, 'Display name must be between 2 and 30 characters')
  }
  const headImage = (body.headImage || '').trim()

  await c.env.DB.prepare('UPDATE user SET name = ?, head_image = ?, updated_at = unixepoch() WHERE id = ?')
    .bind(name, headImage, u.id)
    .run()

  const token = c.get('token')
  if (token) {
    await c.env.KV.delete(`sess:${token}`)
  }
  return ok(c)
})

systemRoutes.post('/user/updatePassword', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{ oldPassword?: string; newPassword?: string }>().catch(() => ({} as { oldPassword?: string; newPassword?: string }))
  if (!body.oldPassword || !body.newPassword || body.newPassword.length < 6) {
    return fail(c, ERR.PARAM_ERROR, 'Old password and new password (min 6 chars) are required')
  }

  const row = await c.env.DB.prepare('SELECT password FROM user WHERE id = ?')
    .bind(u.id)
    .first<{ password: string }>()
  if (!row || !(await verifyPassword(body.oldPassword, row.password))) {
    return fail(c, ERR.OLD_PASSWORD_ERROR, 'Old password is incorrect')
  }

  const newHash = await hashPassword(body.newPassword)
  await c.env.DB.prepare('UPDATE user SET password = ?, updated_at = unixepoch() WHERE id = ?')
    .bind(newHash, u.id)
    .run()

  const token = c.get('token')
  if (token) {
    await c.env.KV.delete(`sess:${token}`)
  }
  return ok(c)
})

// --- File Management (R2) ---
systemRoutes.post('/file/uploadImg', requireAuth, async (c) => {
  const u = c.get('user')!
  const formData = await c.req.formData().catch(() => null)
  if (!formData) {
    return fail(c, ERR.UPLOAD_FAILED, 'Invalid multipart form data')
  }
  const fileEntry = (formData.get('imgfile') || formData.get('file')) as unknown
  if (!(fileEntry instanceof File)) {
    return fail(c, ERR.UPLOAD_FAILED, 'No file provided (expected field imgfile)')
  }
  const fileType = Number(formData.get('type') || 2)
  const originalName = fileEntry.name || 'upload.png'
  const dotIdx = originalName.lastIndexOf('.')
  const ext = dotIdx >= 0 ? originalName.slice(dotIdx).toLowerCase() : '.png'

  if (!ALLOWED_IMAGE_EXTS.has(ext)) {
    return fail(c, ERR.UNSUPPORTED_FORMAT, `Unsupported file format: ${ext}`)
  }

  // Free-tier guard: max 10 MB per upload
  const maxBytes = 10 * 1024 * 1024
  if (fileEntry.size > maxBytes) {
    return fail(c, ERR.UPLOAD_FAILED, 'File exceeds 10 MB limit')
  }

  const now = new Date()
  const key = `uploads/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomToken(12)}${ext}`
  const bytes = await fileEntry.arrayBuffer()

  await c.env.BUCKET.put(key, bytes, {
    httpMetadata: {
      contentType: fileEntry.type || CONTENT_TYPES[ext] || 'application/octet-stream',
      cacheControl: 'public, max-age=31536000, immutable',
    },
  })

  await c.env.DB.prepare(
    'INSERT INTO file (src, user_id, file_name, type, ext, size) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(key, u.id, originalName, fileType, ext, fileEntry.size)
    .run()

  return ok(c, { imageUrl: `/${key}` })
})

systemRoutes.post('/file/getList', requireAuth, async (c) => {
  const u = c.get('user')!
  const { results } = await c.env.DB.prepare(
    'SELECT id, src, file_name, type, ext, size, created_at, updated_at FROM file WHERE user_id = ? ORDER BY created_at DESC LIMIT 200',
  )
    .bind(u.id)
    .all<{
      id: number
      src: string
      file_name: string
      type: number
      ext: string
      size: number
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
    createTime: r.created_at * 1000,
    updateTime: r.updated_at * 1000,
  }))
  return okList(c, list, list.length)
})

systemRoutes.post('/file/deletes', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{ ids?: number[] }>().catch(() => ({} as { ids?: number[] }))
  const ids = Array.isArray(body.ids) ? body.ids.filter((n) => Number.isFinite(n)) : []
  if (ids.length === 0) return ok(c)

  const placeholders = ids.map(() => '?').join(',')
  const { results } = await c.env.DB.prepare(
    `SELECT id, src FROM file WHERE user_id = ? AND id IN (${placeholders})`,
  )
    .bind(u.id, ...ids)
    .all<{ id: number; src: string }>()

  for (const row of results || []) {
    await c.env.BUCKET.delete(row.src).catch(() => null)
  }

  await c.env.DB.prepare(
    `DELETE FROM file WHERE user_id = ? AND id IN (${placeholders})`,
  )
    .bind(u.id, ...ids)
    .run()

  return ok(c)
})

// --- Module Config ---
systemRoutes.post('/system/moduleConfig/getByName', allowPublicMode, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{ name?: string }>().catch(() => ({} as { name?: string }))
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
  const body = await c.req.json<{ name?: string; value?: unknown }>().catch(() => ({} as { name?: string; value?: unknown }))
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
  const body = await c.req.json<{ displayType?: number }>().catch(() => ({} as { displayType?: number }))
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
    versionName: c.env.APP_VERSION || '1.0.0-cf',
    runtime: 'Cloudflare Workers',
    appName: c.env.APP_NAME || 'Sun-Panel CF',
  })
})

systemRoutes.post('/openness/proIsExpired', async (c) => {
  // All features are open in this Cloudflare port
  return ok(c, false)
})

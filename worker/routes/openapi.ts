import { Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import { ERR, fail, ok, okList, readJson } from '../lib/response'
import { requireOpenApiToken } from '../middleware/auth'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

export const openApiRoutes = new Hono<HonoEnv>()

openApiRoutes.all('/version/get', requireOpenApiToken, (c) => {
  return ok(c, { versionName: c.env.APP_VERSION || '1.2.0-cf', runtime: 'cloudflare-workers' })
})

openApiRoutes.all('/version', requireOpenApiToken, (c) => {
  return ok(c, { versionName: c.env.APP_VERSION || '1.2.0-cf', runtime: 'cloudflare-workers' })
})

openApiRoutes.post('/itemGroup/getList', requireOpenApiToken, async (c) => {
  const u = c.get('user')!
  const { results } = await c.env.DB.prepare(
    'SELECT id, title, only_name, icon, description, sort FROM item_icon_group WHERE user_id = ? ORDER BY sort ASC',
  )
    .bind(u.id)
    .all()
  return okList(c, results || [])
})

openApiRoutes.post('/itemGroup/create', requireOpenApiToken, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ title?: string; onlyName?: string; icon?: string; description?: string }>(c)
  if (!body.title) return fail(c, ERR.PARAM_ERROR, 'title is required')
  const ins = await c.env.DB.prepare(
    'INSERT INTO item_icon_group (title, only_name, icon, description, user_id) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(body.title, body.onlyName || '', body.icon || 'LayoutGrid', body.description || '', u.id)
    .run()
  return ok(c, { id: Number(ins.meta.last_row_id) })
})

openApiRoutes.post('/item/create', requireOpenApiToken, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{
    title?: string
    url?: string
    lanUrl?: string
    onlyName?: string
    description?: string
    itemIconGroupId?: number
  }>(c)
  if (!body.title || !body.itemIconGroupId) {
    return fail(c, ERR.PARAM_ERROR, 'title and itemIconGroupId are required')
  }
  const ins = await c.env.DB.prepare(
    'INSERT INTO item_icon (title, only_name, url, lan_url, description, item_icon_group_id, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(
      body.title,
      body.onlyName || '',
      body.url || '',
      body.lanUrl || '',
      body.description || '',
      body.itemIconGroupId,
      u.id,
    )
    .run()
  return ok(c, { id: Number(ins.meta.last_row_id) })
})

openApiRoutes.post('/item/getInfoByOnlyName', requireOpenApiToken, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ onlyName?: string }>(c)
  if (!body.onlyName) return fail(c, ERR.PARAM_ERROR, 'onlyName is required')
  const row = await c.env.DB.prepare('SELECT * FROM item_icon WHERE user_id = ? AND only_name = ?')
    .bind(u.id, body.onlyName)
    .first()
  if (!row) return fail(c, ERR.NOT_FOUND, 'Item not found')
  return ok(c, row)
})

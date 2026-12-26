import { Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import { hashPassword } from '../lib/crypto'
import { ERR, fail, ok, okList } from '../lib/response'
import { allowPublicMode, requireAdmin, requireAuth } from '../middleware/auth'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

export const panelRoutes = new Hono<HonoEnv>()

// --- Item Icon Groups ---
panelRoutes.post('/itemIconGroup/getList', allowPublicMode, async (c) => {
  const u = c.get('user')!
  const visitMode = c.get('visitMode')

  let { results } = await c.env.DB.prepare(
    'SELECT id, icon, title, only_name, description, sort, public_visit_hide, card_style, user_id FROM item_icon_group WHERE user_id = ? ORDER BY sort ASC, created_at ASC',
  )
    .bind(u.id)
    .all<{
      id: number
      icon: string
      title: string
      only_name: string
      description: string
      sort: number
      public_visit_hide: number
      card_style: string
      user_id: number
    }>()

  // Auto-create default group if user has none (matches Sun-Panel)
  if (!results || results.length === 0) {
    const ins = await c.env.DB.prepare(
      'INSERT INTO item_icon_group (icon, title, sort, user_id) VALUES (?, ?, ?, ?)',
    )
      .bind('LayoutGrid', 'APP', 1, u.id)
      .run()
    results = [
      {
        id: Number(ins.meta.last_row_id),
        icon: 'LayoutGrid',
        title: 'APP',
        only_name: '',
        description: '',
        sort: 1,
        public_visit_hide: 0,
        card_style: '{}',
        user_id: u.id,
      },
    ]
  }

  const list = results
    .filter((g) => !(visitMode === 1 && g.public_visit_hide === 1))
    .map((g) => {
      let cardStyle: Record<string, unknown> = {}
      try {
        cardStyle = JSON.parse(g.card_style || '{}')
      } catch {
        cardStyle = {}
      }
      return {
        id: g.id,
        icon: g.icon,
        title: g.title,
        onlyName: g.only_name,
        description: g.description,
        sort: g.sort,
        publicVisitHide: g.public_visit_hide === 1,
        cardStyle,
        userId: g.user_id,
      }
    })

  return okList(c, list, list.length)
})

panelRoutes.post('/itemIconGroup/edit', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{
    id?: number
    icon?: string
    title?: string
    onlyName?: string
    description?: string
    sort?: number
    publicVisitHide?: boolean
    cardStyle?: Record<string, unknown>
  }>()

  const title = (body.title || '').trim()
  if (!title) return fail(c, ERR.PARAM_ERROR, 'Group title is required')

  const icon = body.icon || 'LayoutGrid'
  const onlyName = (body.onlyName || '').trim()
  const description = (body.description || '').trim()
  const sort = Number(body.sort ?? 0)
  const publicVisitHide = body.publicVisitHide ? 1 : 0
  const cardStyle = JSON.stringify(body.cardStyle ?? {})

  if (body.id && body.id > 0) {
    await c.env.DB.prepare(
      `UPDATE item_icon_group
       SET icon = ?, title = ?, only_name = ?, description = ?, sort = ?, public_visit_hide = ?, card_style = ?, updated_at = unixepoch()
       WHERE id = ? AND user_id = ?`,
    )
      .bind(icon, title, onlyName, description, sort, publicVisitHide, cardStyle, body.id, u.id)
      .run()
    return ok(c, { id: body.id, icon, title, onlyName, description, sort, publicVisitHide: body.publicVisitHide })
  }

  const ins = await c.env.DB.prepare(
    `INSERT INTO item_icon_group (icon, title, only_name, description, sort, public_visit_hide, card_style, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(icon, title, onlyName, description, sort, publicVisitHide, cardStyle, u.id)
    .run()

  return ok(c, {
    id: Number(ins.meta.last_row_id),
    icon,
    title,
    onlyName,
    description,
    sort,
    publicVisitHide: Boolean(publicVisitHide),
  })
})

panelRoutes.post('/itemIconGroup/deletes', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{ ids?: number[] }>()
  const ids = Array.isArray(body.ids) ? body.ids.filter((n) => Number.isFinite(n)) : []
  if (ids.length === 0) return ok(c)

  const countRow = await c.env.DB.prepare('SELECT COUNT(*) as cnt FROM item_icon_group WHERE user_id = ?')
    .bind(u.id)
    .first<{ cnt: number }>()
  if ((countRow?.cnt ?? 0) - ids.length < 1) {
    return fail(c, ERR.KEEP_AT_LEAST_ONE, 'At least one group must be retained')
  }

  const placeholders = ids.map(() => '?').join(',')
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM item_icon WHERE user_id = ? AND item_icon_group_id IN (${placeholders})`).bind(u.id, ...ids),
    c.env.DB.prepare(`DELETE FROM item_icon_group WHERE user_id = ? AND id IN (${placeholders})`).bind(u.id, ...ids),
  ])
  return ok(c)
})

panelRoutes.post('/itemIconGroup/saveSort', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{ sortItems?: Array<{ id: number; sort: number }> }>()
  const items = Array.isArray(body.sortItems) ? body.sortItems : []
  if (items.length === 0) return ok(c)

  const stmts = items.map((item) =>
    c.env.DB.prepare('UPDATE item_icon_group SET sort = ?, updated_at = unixepoch() WHERE id = ? AND user_id = ?').bind(
      item.sort,
      item.id,
      u.id,
    ),
  )
  await c.env.DB.batch(stmts)
  return ok(c)
})

// --- Item Icons (Navigation Cards) ---
function mapItemRow(row: Record<string, unknown>) {
  let icon: Record<string, unknown> = { itemType: 1, text: '', src: '', backgroundColor: '' }
  let expandParam: Record<string, unknown> = {}
  try {
    icon = JSON.parse(String(row.icon_json || '{}'))
  } catch { /* ignore */ }
  try {
    expandParam = JSON.parse(String(row.expand_param || '{}'))
  } catch { /* ignore */ }

  return {
    id: Number(row.id),
    cardType: Number(row.card_type ?? 0),
    icon,
    title: String(row.title || ''),
    onlyName: String(row.only_name || ''),
    url: String(row.url || ''),
    lanUrl: String(row.lan_url || ''),
    description: String(row.description || ''),
    openMethod: Number(row.open_method ?? 2),
    sort: Number(row.sort ?? 0),
    backgroundColor: String(row.background_color || ''),
    itemIconGroupId: Number(row.item_icon_group_id),
    expandParam,
    userId: Number(row.user_id),
  }
}

panelRoutes.post('/itemIcon/getListByGroupId', allowPublicMode, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{ itemIconGroupId?: number }>().catch(() => ({} as { itemIconGroupId?: number }))
  const groupId = Number(body.itemIconGroupId || 0)

  const { results } = await c.env.DB.prepare(
    'SELECT * FROM item_icon WHERE user_id = ? AND item_icon_group_id = ? ORDER BY sort ASC, created_at ASC',
  )
    .bind(u.id, groupId)
    .all<Record<string, unknown>>()

  const list = (results || []).map(mapItemRow)
  return okList(c, list, list.length)
})

panelRoutes.post('/itemIcon/edit', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{
    id?: number
    cardType?: number
    icon?: Record<string, unknown>
    title?: string
    onlyName?: string
    url?: string
    lanUrl?: string
    description?: string
    openMethod?: number
    sort?: number
    backgroundColor?: string
    itemIconGroupId?: number
    expandParam?: Record<string, unknown>
  }>()

  const title = (body.title || '').trim()
  const groupId = Number(body.itemIconGroupId || 0)
  if (!title || !groupId) return fail(c, ERR.PARAM_ERROR, 'Title and group are required')

  const iconJson = JSON.stringify(body.icon ?? { itemType: 1, text: title.slice(0, 2).toUpperCase(), backgroundColor: body.backgroundColor || '#38bdf8' })
  const expandJson = JSON.stringify(body.expandParam ?? {})
  const cardType = Number(body.cardType ?? 0)
  const openMethod = Number(body.openMethod ?? 2)
  const sort = Number(body.sort ?? 0)
  const bg = (body.backgroundColor || '').trim()

  if (body.id && body.id > 0) {
    await c.env.DB.prepare(
      `UPDATE item_icon
       SET card_type = ?, icon_json = ?, title = ?, only_name = ?, url = ?, lan_url = ?,
           description = ?, open_method = ?, sort = ?, background_color = ?, item_icon_group_id = ?,
           expand_param = ?, updated_at = unixepoch()
       WHERE id = ? AND user_id = ?`,
    )
      .bind(
        cardType,
        iconJson,
        title,
        (body.onlyName || '').trim(),
        (body.url || '').trim(),
        (body.lanUrl || '').trim(),
        (body.description || '').trim(),
        openMethod,
        sort,
        bg,
        groupId,
        expandJson,
        body.id,
        u.id,
      )
      .run()

    return ok(c, { ...body, id: body.id })
  }

  const ins = await c.env.DB.prepare(
    `INSERT INTO item_icon
      (card_type, icon_json, title, only_name, url, lan_url, description, open_method, sort, background_color, item_icon_group_id, expand_param, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      cardType,
      iconJson,
      title,
      (body.onlyName || '').trim(),
      (body.url || '').trim(),
      (body.lanUrl || '').trim(),
      (body.description || '').trim(),
      openMethod,
      sort,
      bg,
      groupId,
      expandJson,
      u.id,
    )
    .run()

  return ok(c, { ...body, id: Number(ins.meta.last_row_id) })
})

panelRoutes.post('/itemIcon/addMultiple', requireAuth, async (c) => {
  const u = c.get('user')!
  const items = await c.req.json<Array<Record<string, unknown>>>()
  if (!Array.isArray(items) || items.length === 0) return ok(c, [])

  const stmts = items.map((item, idx) =>
    c.env.DB.prepare(
      `INSERT INTO item_icon
        (card_type, icon_json, title, only_name, url, lan_url, description, open_method, sort, background_color, item_icon_group_id, expand_param, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      Number(item.cardType ?? 0),
      JSON.stringify(item.icon ?? { itemType: 1, text: String(item.title || 'A').slice(0, 2) }),
      String(item.title || 'Untitled'),
      String(item.onlyName || ''),
      String(item.url || ''),
      String(item.lanUrl || ''),
      String(item.description || ''),
      Number(item.openMethod ?? 2),
      Number(item.sort ?? idx),
      String(item.backgroundColor || ''),
      Number(item.itemIconGroupId || 1),
      JSON.stringify(item.expandParam ?? {}),
      u.id,
    ),
  )

  await c.env.DB.batch(stmts)
  return ok(c, items)
})

panelRoutes.post('/itemIcon/deletes', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{ ids?: number[] }>()
  const ids = Array.isArray(body.ids) ? body.ids.filter((n) => Number.isFinite(n)) : []
  if (ids.length === 0) return ok(c)

  const placeholders = ids.map(() => '?').join(',')
  await c.env.DB.prepare(`DELETE FROM item_icon WHERE user_id = ? AND id IN (${placeholders})`)
    .bind(u.id, ...ids)
    .run()
  return ok(c)
})

panelRoutes.post('/itemIcon/saveSort', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{
    itemIconGroupId?: number
    sortItems?: Array<{ id: number; sort: number }>
  }>()
  const items = Array.isArray(body.sortItems) ? body.sortItems : []
  if (items.length === 0) return ok(c)

  const stmts = items.map((item) =>
    body.itemIconGroupId
      ? c.env.DB.prepare(
          'UPDATE item_icon SET sort = ?, item_icon_group_id = ?, updated_at = unixepoch() WHERE id = ? AND user_id = ?',
        ).bind(item.sort, body.itemIconGroupId, item.id, u.id)
      : c.env.DB.prepare(
          'UPDATE item_icon SET sort = ?, updated_at = unixepoch() WHERE id = ? AND user_id = ?',
        ).bind(item.sort, item.id, u.id),
  )
  await c.env.DB.batch(stmts)
  return ok(c)
})

// Favicon lookup helper (lightweight Workers-safe fetch)
panelRoutes.post('/itemIcon/getSiteFaviconList', requireAuth, async (c) => {
  const body = await c.req.json<{ url?: string }>().catch(() => ({} as { url?: string }))
  try {
    const parsed = new URL(body.url || '')
    const candidates = [
      `${parsed.origin}/favicon.ico`,
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=128`,
    ]
    return okList(c, candidates, candidates.length)
  } catch {
    return fail(c, ERR.PARAM_ERROR, 'Invalid URL')
  }
})

// --- User Config (panel style + search engines) ---
panelRoutes.post('/userConfig/get', allowPublicMode, async (c) => {
  const u = c.get('user')!
  const row = await c.env.DB.prepare(
    'SELECT user_id, panel_json, search_engine_json FROM user_config WHERE user_id = ?',
  )
    .bind(u.id)
    .first<{ user_id: number; panel_json: string; search_engine_json: string }>()

  if (!row) {
    return ok(c, { userId: u.id, panel: {}, searchEngine: {} })
  }
  return ok(c, {
    userId: row.user_id,
    panel: JSON.parse(row.panel_json || '{}'),
    searchEngine: JSON.parse(row.search_engine_json || '{}'),
  })
})

panelRoutes.post('/userConfig/set', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{ panel?: Record<string, unknown>; searchEngine?: Record<string, unknown> }>()
  await c.env.DB.prepare(
    `INSERT INTO user_config (user_id, panel_json, search_engine_json, updated_at)
     VALUES (?, ?, ?, unixepoch())
     ON CONFLICT(user_id) DO UPDATE SET
       panel_json = excluded.panel_json,
       search_engine_json = excluded.search_engine_json,
       updated_at = unixepoch()`,
  )
    .bind(u.id, JSON.stringify(body.panel ?? {}), JSON.stringify(body.searchEngine ?? {}))
    .run()
  return ok(c)
})

// --- Config Import / Export ---
panelRoutes.post('/config/export', requireAuth, async (c) => {
  const u = c.get('user')!
  const [groupsRes, itemsRes, cfgRow] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM item_icon_group WHERE user_id = ? ORDER BY sort ASC').bind(u.id).all(),
    c.env.DB.prepare('SELECT * FROM item_icon WHERE user_id = ? ORDER BY sort ASC').bind(u.id).all(),
    c.env.DB.prepare('SELECT panel_json, search_engine_json FROM user_config WHERE user_id = ?').bind(u.id).first<{ panel_json: string; search_engine_json: string }>(),
  ])

  const groupMap = new Map<number, string>()
  const groups = (groupsRes.results || []).map((g: Record<string, unknown>) => {
    const title = String(g.title || '')
    groupMap.set(Number(g.id), title)
    return {
      title,
      icon: String(g.icon || 'LayoutGrid'),
      description: String(g.description || ''),
      sort: Number(g.sort ?? 0),
      publicVisitHide: Number(g.public_visit_hide ?? 0) === 1,
    }
  })

  const items = (itemsRes.results || []).map((i: Record<string, unknown>) => ({
    ...mapItemRow(i),
    groupTitle: groupMap.get(Number(i.item_icon_group_id)) || '',
  }))

  return ok(c, {
    version: c.env.APP_VERSION || '1.0.0-cf',
    exportedAt: new Date().toISOString(),
    panel: cfgRow ? JSON.parse(cfgRow.panel_json || '{}') : {},
    searchEngine: cfgRow ? JSON.parse(cfgRow.search_engine_json || '{}') : {},
    groups,
    items,
  })
})

panelRoutes.post('/config/import', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{
    replace?: boolean
    panel?: Record<string, unknown>
    searchEngine?: Record<string, unknown>
    groups?: Array<{ title: string; icon?: string; description?: string; sort?: number; publicVisitHide?: boolean }>
    items?: Array<Record<string, unknown>>
  }>()

  if (body.replace) {
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM item_icon WHERE user_id = ?').bind(u.id),
      c.env.DB.prepare('DELETE FROM item_icon_group WHERE user_id = ?').bind(u.id),
    ])
  }

  const groupTitleToId = new Map<string, number>()
  const existingGroups = await c.env.DB.prepare('SELECT id, title FROM item_icon_group WHERE user_id = ?')
    .bind(u.id)
    .all<{ id: number; title: string }>()
  for (const g of existingGroups.results || []) {
    groupTitleToId.set(g.title, g.id)
  }

  for (const [idx, g] of (body.groups || []).entries()) {
    if (!g.title) continue
    if (!groupTitleToId.has(g.title)) {
      const ins = await c.env.DB.prepare(
        'INSERT INTO item_icon_group (icon, title, description, sort, public_visit_hide, user_id) VALUES (?, ?, ?, ?, ?, ?)',
      )
        .bind(g.icon || 'LayoutGrid', g.title, g.description || '', g.sort ?? idx, g.publicVisitHide ? 1 : 0, u.id)
        .run()
      groupTitleToId.set(g.title, Number(ins.meta.last_row_id))
    }
  }

  const fallbackGroupId = groupTitleToId.values().next().value || 1
  const itemStmts = (body.items || []).map((item, idx) => {
    const targetGroupId =
      (typeof item.groupTitle === 'string' && groupTitleToId.get(item.groupTitle)) ||
      fallbackGroupId
    return c.env.DB.prepare(
      `INSERT INTO item_icon
        (card_type, icon_json, title, only_name, url, lan_url, description, open_method, sort, background_color, item_icon_group_id, expand_param, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      Number(item.cardType ?? 0),
      JSON.stringify(item.icon ?? { itemType: 1, text: String(item.title || 'A').slice(0, 2) }),
      String(item.title || 'Untitled'),
      String(item.onlyName || ''),
      String(item.url || ''),
      String(item.lanUrl || ''),
      String(item.description || ''),
      Number(item.openMethod ?? 2),
      Number(item.sort ?? idx),
      String(item.backgroundColor || ''),
      targetGroupId,
      JSON.stringify(item.expandParam ?? {}),
      u.id,
    )
  })
  if (itemStmts.length > 0) {
    await c.env.DB.batch(itemStmts)
  }

  if (body.panel || body.searchEngine) {
    await c.env.DB.prepare(
      `INSERT INTO user_config (user_id, panel_json, search_engine_json, updated_at)
       VALUES (?, ?, ?, unixepoch())
       ON CONFLICT(user_id) DO UPDATE SET panel_json = excluded.panel_json, search_engine_json = excluded.search_engine_json, updated_at = unixepoch()`,
    )
      .bind(u.id, JSON.stringify(body.panel ?? {}), JSON.stringify(body.searchEngine ?? {}))
      .run()
  }

  return ok(c, { importedGroups: (body.groups || []).length, importedItems: itemStmts.length })
})

// --- Global Settings & Custom CSS/JS (Admin) ---
panelRoutes.post('/globalSetting/getSiteStting', async (c) => {
  const row = await c.env.DB.prepare('SELECT config_value FROM system_setting WHERE config_name = ?')
    .bind('global_site_setting')
    .first<{ config_value: string }>()
  const parsed = row?.config_value ? JSON.parse(row.config_value) : { title: c.env.APP_NAME || 'Sun-Panel CF', faviconUrl: '/favicon.ico' }
  return ok(c, parsed)
})

panelRoutes.post('/globalSetting/saveSiteStting', requireAuth, requireAdmin, async (c) => {
  const body = await c.req.json<Record<string, unknown>>()
  await c.env.DB.prepare(
    `INSERT INTO system_setting (config_name, config_value, updated_at)
     VALUES ('global_site_setting', ?, unixepoch())
     ON CONFLICT(config_name) DO UPDATE SET config_value = excluded.config_value, updated_at = unixepoch()`,
  )
    .bind(JSON.stringify(body))
    .run()
  await c.env.KV.delete('site:global_setting')
  return ok(c)
})

panelRoutes.post('/globalSetting/getCustomJsAndCssCode', requireAuth, requireAdmin, async (c) => {
  const [cssContent, jsContent] = await Promise.all([
    c.env.KV.get('custom:index.css'),
    c.env.KV.get('custom:index.js'),
  ])
  return ok(c, {
    cssContent: cssContent || '',
    jsContent: jsContent || '',
  })
})

panelRoutes.post('/globalSetting/saveCustomJsAndCssCode', requireAuth, requireAdmin, async (c) => {
  const body = await c.req.json<{ cssContent?: string; jsContent?: string }>()
  await Promise.all([
    c.env.KV.put('custom:index.css', body.cssContent || ''),
    c.env.KV.put('custom:index.js', body.jsContent || ''),
  ])
  return ok(c)
})

// --- Multi-Account & Guest User Management (Admin) ---
panelRoutes.post('/users/getList', requireAuth, requireAdmin, async (c) => {
  const body = await c.req.json<{ keyword?: string }>().catch(() => ({} as { keyword?: string }))
  const keyword = (body.keyword || '').trim()

  const { results } = keyword
    ? await c.env.DB.prepare(
        'SELECT id, username, name, head_image, status, role, mail, created_at FROM user WHERE username LIKE ? OR name LIKE ? ORDER BY id ASC',
      )
        .bind(`%${keyword}%`, `%${keyword}%`)
        .all()
    : await c.env.DB.prepare(
        'SELECT id, username, name, head_image, status, role, mail, created_at FROM user ORDER BY id ASC',
      ).all()

  const list = (results || []).map((r: Record<string, unknown>) => ({
    id: r.id,
    username: r.username,
    name: r.name,
    headImage: r.head_image,
    status: r.status,
    role: r.role,
    mail: r.mail,
    createTime: Number(r.created_at || 0) * 1000,
  }))
  return okList(c, list, list.length)
})

panelRoutes.post('/users/create', requireAuth, requireAdmin, async (c) => {
  const body = await c.req.json<{ username?: string; password?: string; name?: string; role?: number }>()
  const username = (body.username || '').trim()
  if (username.length < 3 || !body.password || body.password.length < 6) {
    return fail(c, ERR.PARAM_ERROR, 'Username (>=3 chars) and password (>=6 chars) required')
  }

  const exists = await c.env.DB.prepare('SELECT id FROM user WHERE username = ?').bind(username).first()
  if (exists) {
    return fail(c, ERR.ACCOUNT_EXISTS, 'Username already exists')
  }

  const hash = await hashPassword(body.password)
  const ins = await c.env.DB.prepare(
    'INSERT INTO user (username, password, name, status, role, mail) VALUES (?, ?, ?, 1, ?, ?)',
  )
    .bind(username, hash, (body.name || username).trim(), body.role === 1 ? 1 : 2, username)
    .run()

  return ok(c, { userId: Number(ins.meta.last_row_id) })
})

panelRoutes.post('/users/update', requireAuth, requireAdmin, async (c) => {
  const body = await c.req.json<{ id?: number; username?: string; name?: string; password?: string; role?: number; status?: number }>()
  if (!body.id) return fail(c, ERR.PARAM_ERROR, 'User id is required')

  if (body.password && body.password.length >= 6) {
    const hash = await hashPassword(body.password)
    await c.env.DB.prepare(
      'UPDATE user SET name = ?, role = ?, status = ?, password = ?, updated_at = unixepoch() WHERE id = ?',
    )
      .bind((body.name || '').trim(), body.role === 1 ? 1 : 2, body.status === 2 ? 2 : 1, hash, body.id)
      .run()
  } else {
    await c.env.DB.prepare(
      'UPDATE user SET name = ?, role = ?, status = ?, updated_at = unixepoch() WHERE id = ?',
    )
      .bind((body.name || '').trim(), body.role === 1 ? 1 : 2, body.status === 2 ? 2 : 1, body.id)
      .run()
  }
  return ok(c)
})

panelRoutes.post('/users/deletes', requireAuth, requireAdmin, async (c) => {
  const body = await c.req.json<{ userIds?: number[] }>()
  const ids = Array.isArray(body.userIds) ? body.userIds.filter((n) => Number.isFinite(n)) : []
  if (ids.length === 0) return ok(c)

  const placeholders = ids.map(() => '?').join(',')
  const remainingAdmins = await c.env.DB.prepare(
    `SELECT COUNT(*) as cnt FROM user WHERE role = 1 AND id NOT IN (${placeholders})`,
  )
    .bind(...ids)
    .first<{ cnt: number }>()
  if ((remainingAdmins?.cnt ?? 0) < 1) {
    return fail(c, ERR.KEEP_AT_LEAST_ONE, 'At least one admin account must remain')
  }

  await c.env.DB.prepare(`DELETE FROM user WHERE id IN (${placeholders})`).bind(...ids).run()
  return ok(c)
})

panelRoutes.post('/users/getPublicVisitUser', requireAuth, requireAdmin, async (c) => {
  const row = await c.env.DB.prepare('SELECT config_value FROM system_setting WHERE config_name = ?')
    .bind('panel_public_user_id')
    .first<{ config_value: string }>()
  if (!row?.config_value) return ok(c, { userId: null })
  return ok(c, { userId: Number(row.config_value) })
})

panelRoutes.post('/users/setPublicVisitUser', requireAuth, requireAdmin, async (c) => {
  const body = await c.req.json<{ userId?: number | null }>()
  const val = body.userId ? String(body.userId) : ''
  await c.env.DB.prepare(
    `INSERT INTO system_setting (config_name, config_value, updated_at)
     VALUES ('panel_public_user_id', ?, unixepoch())
     ON CONFLICT(config_name) DO UPDATE SET config_value = excluded.config_value, updated_at = unixepoch()`,
  )
    .bind(val)
    .run()
  return ok(c)
})

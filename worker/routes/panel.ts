import { type Context, Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import { cacheDelete, cacheSet } from '../lib/cache'
import { hashPassword } from '../lib/crypto'
import { ERR, fail, ok, okList, readJson } from '../lib/response'
import { resolveActiveTheme } from '../lib/themeStore'
import { allowPublicMode, bumpUserTokenVersion, requireAdmin, requireAuth } from '../middleware/auth'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

export const SITE_SETTING_CACHE_KEY = 'site:global_setting:v1'
export const CUSTOM_CSS_CACHE_KEY = 'custom:index.css'
export const CUSTOM_JS_CACHE_KEY = 'custom:index.js'

export const panelRoutes = new Hono<HonoEnv>()

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  try {
    if (typeof raw !== 'string' || !raw.trim()) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function mapGroupRow(g: Record<string, unknown>) {
  return {
    id: Number(g.id),
    icon: String(g.icon || 'LayoutGrid'),
    title: String(g.title || ''),
    onlyName: String(g.only_name || ''),
    description: String(g.description || ''),
    sort: Number(g.sort ?? 0),
    publicVisitHide: Number(g.public_visit_hide ?? 0) === 1,
    cardStyle: safeJsonParse<Record<string, unknown>>(g.card_style, {}),
    userId: Number(g.user_id),
  }
}

function mapItemRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    cardType: Number(row.card_type ?? 0),
    icon: safeJsonParse<Record<string, unknown>>(row.icon_json, {
      itemType: 1,
      text: '',
      src: '',
      backgroundColor: '',
    }),
    title: String(row.title || ''),
    onlyName: String(row.only_name || ''),
    url: String(row.url || ''),
    lanUrl: String(row.lan_url || ''),
    description: String(row.description || ''),
    openMethod: Number(row.open_method ?? 2),
    sort: Number(row.sort ?? 0),
    backgroundColor: String(row.background_color || ''),
    itemIconGroupId: Number(row.item_icon_group_id),
    expandParam: safeJsonParse<Record<string, unknown>>(row.expand_param, {}),
    userId: Number(row.user_id),
  }
}

// --- Aggregated Bootstrap Endpoint (eliminates 6+N startup waterfall!) ---
async function handleBootstrap(c: Context<HonoEnv>) {
  const u = c.get('user')!
  const visitMode = c.get('visitMode')

  const [siteRow, cfgRow, groupsRes, itemsRes, activeTheme] = await Promise.all([
    c.env.DB.prepare('SELECT config_value FROM system_setting WHERE config_name = ?')
      .bind('global_site_setting')
      .first<{ config_value: string }>(),
    c.env.DB.prepare('SELECT user_id, panel_json, search_engine_json FROM user_config WHERE user_id = ?')
      .bind(u.id)
      .first<{ user_id: number; panel_json: string; search_engine_json: string }>(),
    c.env.DB.prepare(
      'SELECT id, icon, title, only_name, description, sort, public_visit_hide, card_style, user_id FROM item_icon_group WHERE user_id = ? ORDER BY sort ASC, created_at ASC',
    )
      .bind(u.id)
      .all<Record<string, unknown>>(),
    c.env.DB.prepare(
      'SELECT * FROM item_icon WHERE user_id = ? ORDER BY sort ASC, created_at ASC',
    )
      .bind(u.id)
      .all<Record<string, unknown>>(),
    resolveActiveTheme(c.env, u.id),
  ])

  let rawGroups = groupsRes.results || []
  if (rawGroups.length === 0) {
    const ins = await c.env.DB.prepare(
      'INSERT INTO item_icon_group (icon, title, sort, user_id) VALUES (?, ?, ?, ?)',
    )
      .bind('LayoutGrid', 'APP', 1, u.id)
      .run()
    rawGroups = [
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

  const visibleGroups = rawGroups
    .filter((g) => !(visitMode === 1 && Number(g.public_visit_hide) === 1))
    .map(mapGroupRow)

  const visibleGroupIds = new Set(visibleGroups.map((g) => g.id))
  const itemsByGroup: Record<number, ReturnType<typeof mapItemRow>[]> = {}
  for (const g of visibleGroups) {
    itemsByGroup[g.id] = []
  }

  for (const row of itemsRes.results || []) {
    const gid = Number(row.item_icon_group_id)
    if (visibleGroupIds.has(gid)) {
      itemsByGroup[gid].push(mapItemRow(row))
    }
  }

  const defaultSite = {
    title: c.env.APP_NAME || 'Sun-Panel CF',
    faviconUrl: '/favicon.ico',
    icp: '',
    footerText: '',
    loginBgUrl: '',
    isEnableLoginCaptcha: false,
    turnstileSiteKey: '',
  }
  const siteSetting = {
    ...defaultSite,
    ...safeJsonParse<Record<string, unknown>>(siteRow?.config_value, {}),
  }

  return ok(c, {
    siteSetting,
    auth: {
      user: {
        id: u.id,
        username: u.username,
        name: u.name,
        headImage: u.headImage,
        role: u.role,
        isDefaultPassword: visitMode === 0 && Boolean(u.isDefaultPassword),
      },
      visitMode,
    },
    userConfig: {
      userId: u.id,
      panel: safeJsonParse<Record<string, unknown>>(cfgRow?.panel_json, {}),
      searchEngine: safeJsonParse<Record<string, unknown>>(cfgRow?.search_engine_json, {}),
    },
    groups: visibleGroups,
    itemsByGroup,
    activeTheme,
    bindings: {
      d1: Boolean(c.env.DB),
      r2: Boolean(c.env.BUCKET),
      kv: Boolean(c.env.KV),
    },
    version: c.env.APP_VERSION || '1.2.0-cf',
  })
}

panelRoutes.get('/bootstrap', allowPublicMode, handleBootstrap)
panelRoutes.post('/bootstrap', allowPublicMode, handleBootstrap)

// --- Item Icon Groups ---
panelRoutes.post('/itemIconGroup/getList', allowPublicMode, async (c) => {
  const u = c.get('user')!
  const visitMode = c.get('visitMode')

  let { results } = await c.env.DB.prepare(
    'SELECT id, icon, title, only_name, description, sort, public_visit_hide, card_style, user_id FROM item_icon_group WHERE user_id = ? ORDER BY sort ASC, created_at ASC',
  )
    .bind(u.id)
    .all<Record<string, unknown>>()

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
    .filter((g) => !(visitMode === 1 && Number(g.public_visit_hide) === 1))
    .map(mapGroupRow)

  return okList(c, list, list.length)
})

panelRoutes.post('/itemIconGroup/edit', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{
    id?: number
    icon?: string
    title?: string
    onlyName?: string
    description?: string
    sort?: number
    publicVisitHide?: boolean
    cardStyle?: Record<string, unknown>
  }>(c)

  const title = (body.title || '').trim()
  if (!title) return fail(c, ERR.PARAM_ERROR, '分组名称不能为空')

  if (body.id && body.id > 0) {
    const existing = await c.env.DB.prepare(
      'SELECT icon, only_name, description, sort, public_visit_hide, card_style FROM item_icon_group WHERE id = ? AND user_id = ?',
    )
      .bind(body.id, u.id)
      .first<{
        icon: string
        only_name: string
        description: string
        sort: number
        public_visit_hide: number
        card_style: string
      }>()

    if (!existing) return fail(c, ERR.NOT_FOUND, '分组不存在')

    const icon = body.icon ?? existing.icon
    const onlyName = body.onlyName !== undefined ? body.onlyName.trim() : existing.only_name
    const description = body.description !== undefined ? body.description.trim() : existing.description
    const sort = body.sort !== undefined ? Number(body.sort) : existing.sort
    const publicVisitHide =
      body.publicVisitHide !== undefined ? (body.publicVisitHide ? 1 : 0) : existing.public_visit_hide
    const cardStyle =
      body.cardStyle !== undefined ? JSON.stringify(body.cardStyle) : existing.card_style

    await c.env.DB.prepare(
      `UPDATE item_icon_group
       SET icon = ?, title = ?, only_name = ?, description = ?, sort = ?, public_visit_hide = ?, card_style = ?, updated_at = unixepoch()
       WHERE id = ? AND user_id = ?`,
    )
      .bind(icon, title, onlyName, description, sort, publicVisitHide, cardStyle, body.id, u.id)
      .run()
    return ok(c, {
      id: body.id,
      icon,
      title,
      onlyName,
      description,
      sort,
      publicVisitHide: publicVisitHide === 1,
    })
  }

  const icon = body.icon || 'LayoutGrid'
  const onlyName = (body.onlyName || '').trim()
  const description = (body.description || '').trim()
  const sort = Number(body.sort ?? 0)
  const publicVisitHide = body.publicVisitHide ? 1 : 0
  const cardStyle = JSON.stringify(body.cardStyle ?? {})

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
  const body = await readJson<{ ids?: number[] }>(c)
  const ids = Array.isArray(body.ids) ? body.ids.filter((n) => Number.isFinite(n)) : []
  if (ids.length === 0) return ok(c)

  const countRow = await c.env.DB.prepare('SELECT COUNT(*) as cnt FROM item_icon_group WHERE user_id = ?')
    .bind(u.id)
    .first<{ cnt: number }>()
  if ((countRow?.cnt ?? 0) - ids.length < 1) {
    return fail(c, ERR.KEEP_AT_LEAST_ONE, '至少需要保留一个分组')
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
  const body = await readJson<{ sortItems?: Array<{ id: number; sort: number }> }>(c)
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
panelRoutes.post('/itemIcon/getListByGroupId', allowPublicMode, async (c) => {
  const u = c.get('user')!
  const visitMode = c.get('visitMode')
  const body = await readJson<{ itemIconGroupId?: number }>(c)
  const groupId = Number(body.itemIconGroupId || 0)

  // Security fix: verify target group is accessible in public guest mode
  if (visitMode === 1) {
    const grp = await c.env.DB.prepare(
      'SELECT public_visit_hide FROM item_icon_group WHERE id = ? AND user_id = ?',
    )
      .bind(groupId, u.id)
      .first<{ public_visit_hide: number }>()
    if (!grp || grp.public_visit_hide === 1) {
      return okList(c, [], 0)
    }
  }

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
  const body = await readJson<{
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
  }>(c)

  const title = (body.title || '').trim()
  const groupId = Number(body.itemIconGroupId || 0)
  if (!title || !groupId) return fail(c, ERR.PARAM_ERROR, '卡片标题和所属分组不能为空')

  if (body.id && body.id > 0) {
    // Preserve existing sort, only_name, card_type, expand_param when omitted
    const existing = await c.env.DB.prepare(
      'SELECT card_type, icon_json, only_name, url, lan_url, description, open_method, sort, background_color, expand_param FROM item_icon WHERE id = ? AND user_id = ?',
    )
      .bind(body.id, u.id)
      .first<{
        card_type: number
        icon_json: string
        only_name: string
        url: string
        lan_url: string
        description: string
        open_method: number
        sort: number
        background_color: string
        expand_param: string
      }>()

    if (!existing) return fail(c, ERR.NOT_FOUND, '卡片不存在')

    const cardType = body.cardType !== undefined ? Number(body.cardType) : existing.card_type
    const iconJson =
      body.icon !== undefined ? JSON.stringify(body.icon) : existing.icon_json
    const onlyName = body.onlyName !== undefined ? body.onlyName.trim() : existing.only_name
    const url = body.url !== undefined ? body.url.trim() : existing.url
    const lanUrl = body.lanUrl !== undefined ? body.lanUrl.trim() : existing.lan_url
    const description = body.description !== undefined ? body.description.trim() : existing.description
    const openMethod = body.openMethod !== undefined ? Number(body.openMethod) : existing.open_method
    const sort = body.sort !== undefined ? Number(body.sort) : existing.sort
    const bg = body.backgroundColor !== undefined ? body.backgroundColor.trim() : existing.background_color
    const expandJson =
      body.expandParam !== undefined
        ? JSON.stringify({ ...safeJsonParse<Record<string, unknown>>(existing.expand_param, {}), ...body.expandParam })
        : existing.expand_param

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
        onlyName,
        url,
        lanUrl,
        description,
        openMethod,
        sort,
        bg,
        groupId,
        expandJson,
        body.id,
        u.id,
      )
      .run()

    return ok(c, { ...body, id: body.id, sort })
  }

  // Place newly created card at the end of its group if sort is omitted
  let sort = body.sort !== undefined ? Number(body.sort) : 0
  if (body.sort === undefined) {
    const maxRow = await c.env.DB.prepare(
      'SELECT COALESCE(MAX(sort), 0) AS max_sort FROM item_icon WHERE user_id = ? AND item_icon_group_id = ?',
    )
      .bind(u.id, groupId)
      .first<{ max_sort: number }>()
    sort = (maxRow?.max_sort ?? 0) + 1
  }

  const iconJson = JSON.stringify(
    body.icon ?? {
      itemType: 1,
      text: title.slice(0, 2).toUpperCase(),
      backgroundColor: body.backgroundColor || '#38bdf8',
    },
  )
  const expandJson = JSON.stringify(body.expandParam ?? { cardSize: '1x1' })
  const cardType = Number(body.cardType ?? 0)
  const openMethod = Number(body.openMethod ?? 2)
  const bg = (body.backgroundColor || '').trim()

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

  return ok(c, { ...body, id: Number(ins.meta.last_row_id), sort })
})

panelRoutes.post('/itemIcon/addMultiple', requireAuth, async (c) => {
  const u = c.get('user')!
  const items = await c.req.json<Array<Record<string, unknown>>>().catch(() => [])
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
  const body = await readJson<{ ids?: number[] }>(c)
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
  const body = await readJson<{
    itemIconGroupId?: number
    sortItems?: Array<{ id: number; sort: number }>
  }>(c)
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

// Favicon lookup helper
panelRoutes.post('/itemIcon/getSiteFaviconList', requireAuth, async (c) => {
  const body = await readJson<{ url?: string }>(c)
  try {
    const parsed = new URL(body.url || '')
    const candidates = [
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=128`,
      `${parsed.origin}/favicon.ico`,
    ]
    return okList(c, candidates, candidates.length)
  } catch {
    return fail(c, ERR.PARAM_ERROR, 'URL 格式无效')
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
    panel: safeJsonParse(row.panel_json, {}),
    searchEngine: safeJsonParse(row.search_engine_json, {}),
  })
})

panelRoutes.post('/userConfig/set', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ panel?: Record<string, unknown>; searchEngine?: Record<string, unknown> }>(c)
  await c.env.DB.prepare(
    `INSERT INTO user_config (user_id, panel_json, search_engine_json, updated_at)
     VALUES (?, ?, ?, unixepoch())
     ON CONFLICT(user_id) DO UPDATE SET
       panel_json = excluded.panel_json,
       search_engine_json = excluded.search_engine_json,
       updated_at = unixepoch()`,
  )
    .bind(u.id, JSON.stringify({ schemaVersion: 2, ...(body.panel ?? {}) }), JSON.stringify(body.searchEngine ?? {}))
    .run()
  return ok(c)
})

// --- Config Import / Export (supports both Sun-Panel CF & original Sun-Panel formats) ---
panelRoutes.post('/config/export', requireAuth, async (c) => {
  const u = c.get('user')!
  const [groupsRes, itemsRes, cfgRow] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM item_icon_group WHERE user_id = ? ORDER BY sort ASC').bind(u.id).all(),
    c.env.DB.prepare('SELECT * FROM item_icon WHERE user_id = ? ORDER BY sort ASC').bind(u.id).all(),
    c.env.DB.prepare('SELECT panel_json, search_engine_json FROM user_config WHERE user_id = ?')
      .bind(u.id)
      .first<{ panel_json: string; search_engine_json: string }>(),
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
    schemaVersion: 2,
    version: c.env.APP_VERSION || '1.2.0-cf',
    exportedAt: new Date().toISOString(),
    panel: cfgRow ? safeJsonParse(cfgRow.panel_json, {}) : {},
    searchEngine: cfgRow ? safeJsonParse(cfgRow.search_engine_json, {}) : {},
    groups,
    items,
  })
})

function normalizeOriginalSunPanelBackup(raw: Record<string, unknown>): {
  groups: Array<{ title: string; icon?: string; description?: string; sort?: number; publicVisitHide?: boolean }>
  items: Array<Record<string, unknown>>
} {
  // Original hslr-s/sun-panel export format: { icons: [{ title, icon, children: [...] }] }
  if (Array.isArray(raw.icons)) {
    const groups: Array<{ title: string; icon?: string; description?: string; sort?: number; publicVisitHide?: boolean }> = []
    const items: Array<Record<string, unknown>> = []
    raw.icons.forEach((grpRaw, gIdx) => {
      if (!grpRaw || typeof grpRaw !== 'object') return
      const grp = grpRaw as Record<string, unknown>
      const groupTitle = String(grp.title || `分组 ${gIdx + 1}`)
      groups.push({
        title: groupTitle,
        icon: String(grp.icon || 'LayoutGrid'),
        description: String(grp.description || ''),
        sort: Number(grp.sort ?? gIdx + 1),
        publicVisitHide: Boolean(grp.publicVisitHide),
      })
      const children = Array.isArray(grp.children) ? grp.children : []
      children.forEach((childRaw, cIdx) => {
        if (!childRaw || typeof childRaw !== 'object') return
        const ch = childRaw as Record<string, unknown>
        const chIcon = (ch.icon && typeof ch.icon === 'object' ? ch.icon : {}) as Record<string, unknown>
        items.push({
          title: String(ch.title || 'Untitled'),
          url: String(ch.url || ''),
          lanUrl: String(ch.lanUrl || ''),
          description: String(ch.description || ''),
          openMethod: Number(ch.openMethod ?? 2),
          sort: Number(ch.sort ?? cIdx + 1),
          backgroundColor: String(chIcon.backgroundColor || ch.backgroundColor || '#38bdf8'),
          icon: {
            itemType: chIcon.itemType === 2 || chIcon.src ? 2 : 1,
            src: String(chIcon.src || ''),
            text: String(chIcon.text || String(ch.title || 'A').slice(0, 2).toUpperCase()),
            backgroundColor: String(chIcon.backgroundColor || '#38bdf8'),
          },
          groupTitle,
        })
      })
    })
    return { groups, items }
  }

  return {
    groups: Array.isArray(raw.groups)
      ? (raw.groups as Array<{ title: string; icon?: string; description?: string; sort?: number; publicVisitHide?: boolean }>)
      : [],
    items: Array.isArray(raw.items) ? (raw.items as Array<Record<string, unknown>>) : [],
  }
}

panelRoutes.post('/config/import', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<Record<string, unknown>>(c)
  const { groups: parsedGroups, items: parsedItems } = normalizeOriginalSunPanelBackup(body)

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

  for (const [idx, g] of parsedGroups.entries()) {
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

  let fallbackGroupId = groupTitleToId.values().next().value
  if (!fallbackGroupId) {
    const ins = await c.env.DB.prepare(
      'INSERT INTO item_icon_group (icon, title, sort, user_id) VALUES (?, ?, ?, ?)',
    )
      .bind('LayoutGrid', '导入书签', 1, u.id)
      .run()
    fallbackGroupId = Number(ins.meta.last_row_id)
  }

  const itemStmts = parsedItems.map((item, idx) => {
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
    // Batch in chunks of 80 to stay well within D1 statement limits
    for (let i = 0; i < itemStmts.length; i += 80) {
      await c.env.DB.batch(itemStmts.slice(i, i + 80))
    }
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

  return ok(c, { importedGroups: parsedGroups.length, importedItems: itemStmts.length })
})

// --- Global Settings & Custom CSS/JS + Snippets (Admin) ---
async function handleGetSiteSetting(c: Context<HonoEnv>) {
  const row = await c.env.DB.prepare('SELECT config_value FROM system_setting WHERE config_name = ?')
    .bind('global_site_setting')
    .first<{ config_value: string }>()
  const parsed = {
    title: c.env.APP_NAME || 'Sun-Panel CF',
    faviconUrl: '/favicon.ico',
    icp: '',
    footerText: '',
    loginBgUrl: '',
    isEnableLoginCaptcha: false,
    turnstileSiteKey: '',
    ...safeJsonParse<Record<string, unknown>>(row?.config_value, {}),
  }
  return ok(c, parsed)
}

async function handleSaveSiteSetting(c: Context<HonoEnv>) {
  const body = await readJson<Record<string, unknown>>(c)
  await c.env.DB.prepare(
    `INSERT INTO system_setting (config_name, config_value, updated_at)
     VALUES ('global_site_setting', ?, unixepoch())
     ON CONFLICT(config_name) DO UPDATE SET config_value = excluded.config_value, updated_at = unixepoch()`,
  )
    .bind(JSON.stringify(body))
    .run()
  await cacheDelete(c.env, SITE_SETTING_CACHE_KEY)
  return ok(c)
}

panelRoutes.post('/globalSetting/getSiteStting', handleGetSiteSetting)
panelRoutes.post('/globalSetting/getSiteSetting', handleGetSiteSetting)
panelRoutes.post('/globalSetting/saveSiteStting', requireAuth, requireAdmin, handleSaveSiteSetting)
panelRoutes.post('/globalSetting/saveSiteSetting', requireAuth, requireAdmin, handleSaveSiteSetting)

panelRoutes.post('/globalSetting/getCustomJsAndCssCode', requireAuth, requireAdmin, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT config_name, config_value FROM system_setting WHERE config_name IN ('custom:index.css', 'custom:index.js')`,
  ).all<{ config_name: string; config_value: string }>()

  let cssContent = ''
  let jsContent = ''
  for (const row of results || []) {
    if (row.config_name === 'custom:index.css') cssContent = row.config_value
    if (row.config_name === 'custom:index.js') jsContent = row.config_value
  }

  return ok(c, { cssContent, jsContent })
})

panelRoutes.post('/globalSetting/saveCustomJsAndCssCode', requireAuth, requireAdmin, async (c) => {
  const body = await readJson<{ cssContent?: string; jsContent?: string }>(c)
  const css = body.cssContent || ''
  const js = body.jsContent || ''

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO system_setting (config_name, config_value, updated_at)
       VALUES ('custom:index.css', ?, unixepoch())
       ON CONFLICT(config_name) DO UPDATE SET config_value = excluded.config_value, updated_at = unixepoch()`,
    ).bind(css),
    c.env.DB.prepare(
      `INSERT INTO system_setting (config_name, config_value, updated_at)
       VALUES ('custom:index.js', ?, unixepoch())
       ON CONFLICT(config_name) DO UPDATE SET config_value = excluded.config_value, updated_at = unixepoch()`,
    ).bind(js),
  ])

  await Promise.all([
    cacheDelete(c.env, CUSTOM_CSS_CACHE_KEY),
    cacheDelete(c.env, CUSTOM_JS_CACHE_KEY),
  ])
  if (c.env.KV) {
    await Promise.all([
      c.env.KV.delete('custom:index.css').catch(() => null),
      c.env.KV.delete('custom:index.js').catch(() => null),
    ])
  }
  return ok(c)
})

// --- V2 PRO Snippet Manager (Multiple toggleable CSS/JS snippets) ---
panelRoutes.post('/snippets/list', requireAuth, requireAdmin, async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, type, content, enabled, sort, updated_at FROM custom_snippet ORDER BY sort ASC, id DESC',
  ).all<{
    id: number
    name: string
    type: string
    content: string
    enabled: number
    sort: number
    updated_at: number
  }>()

  const list = (results || []).map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type === 'js' ? 'js' : 'css',
    content: r.content,
    enabled: r.enabled === 1,
    sort: r.sort,
    updatedAt: r.updated_at * 1000,
  }))
  return okList(c, list, list.length)
})

panelRoutes.post('/snippets/save', requireAuth, requireAdmin, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{
    id?: number
    name?: string
    type?: 'css' | 'js'
    content?: string
    enabled?: boolean
    sort?: number
  }>(c)

  const name = (body.name || '').trim()
  if (!name) return fail(c, ERR.PARAM_ERROR, '代码片段名称不能为空')
  const type = body.type === 'js' ? 'js' : 'css'
  const content = body.content || ''
  const enabled = body.enabled === false ? 0 : 1
  const sort = Number(body.sort ?? 0)

  if (body.id && body.id > 0) {
    await c.env.DB.prepare(
      'UPDATE custom_snippet SET name = ?, type = ?, content = ?, enabled = ?, sort = ?, updated_at = unixepoch() WHERE id = ?',
    )
      .bind(name, type, content, enabled, sort, body.id)
      .run()
  } else {
    await c.env.DB.prepare(
      'INSERT INTO custom_snippet (name, type, content, enabled, sort, user_id) VALUES (?, ?, ?, ?, ?, ?)',
    )
      .bind(name, type, content, enabled, sort, u.id)
      .run()
  }

  await Promise.all([
    cacheDelete(c.env, CUSTOM_CSS_CACHE_KEY),
    cacheDelete(c.env, CUSTOM_JS_CACHE_KEY),
  ])
  return ok(c)
})

panelRoutes.post('/snippets/delete', requireAuth, requireAdmin, async (c) => {
  const body = await readJson<{ id?: number }>(c)
  if (!body.id) return fail(c, ERR.PARAM_ERROR, 'id is required')
  await c.env.DB.prepare('DELETE FROM custom_snippet WHERE id = ?').bind(body.id).run()
  await Promise.all([
    cacheDelete(c.env, CUSTOM_CSS_CACHE_KEY),
    cacheDelete(c.env, CUSTOM_JS_CACHE_KEY),
  ])
  return ok(c)
})

// --- Multi-Account & Guest User Management (Admin) ---
panelRoutes.post('/users/getList', requireAuth, requireAdmin, async (c) => {
  const body = await readJson<{ keyword?: string }>(c)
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
  const body = await readJson<{ username?: string; password?: string; name?: string; role?: number }>(c)
  const username = (body.username || '').trim()
  if (username.length < 3 || !body.password || body.password.length < 6) {
    return fail(c, ERR.PARAM_ERROR, '用户名至少 3 位，密码至少 6 位')
  }

  const exists = await c.env.DB.prepare('SELECT id FROM user WHERE username = ?').bind(username).first()
  if (exists) {
    return fail(c, ERR.ACCOUNT_EXISTS, '该用户名已存在')
  }

  const hash = await hashPassword(body.password)
  const ins = await c.env.DB.prepare(
    'INSERT INTO user (username, password, name, status, role, mail, token_version) VALUES (?, ?, ?, 1, ?, ?, 1)',
  )
    .bind(username, hash, (body.name || username).trim(), body.role === 1 ? 1 : 2, username)
    .run()

  return ok(c, { userId: Number(ins.meta.last_row_id) })
})

panelRoutes.post('/users/update', requireAuth, requireAdmin, async (c) => {
  const body = await readJson<{
    id?: number
    name?: string
    password?: string
    role?: number
    status?: number
  }>(c)
  if (!body.id) return fail(c, ERR.PARAM_ERROR, 'User id is required')

  const existing = await c.env.DB.prepare(
    'SELECT name, role, status FROM user WHERE id = ?',
  )
    .bind(body.id)
    .first<{ name: string; role: number; status: number }>()
  if (!existing) return fail(c, ERR.NOT_FOUND, '用户不存在')

  const nextName = body.name !== undefined ? body.name.trim() : existing.name
  const nextRole = body.role !== undefined ? (body.role === 1 ? 1 : 2) : existing.role
  const nextStatus = body.status !== undefined ? (body.status === 2 ? 2 : 1) : existing.status

  // Guard against demoting or disabling the last active admin
  if (existing.role === 1 && (nextRole !== 1 || nextStatus !== 1)) {
    const otherAdmins = await c.env.DB.prepare(
      'SELECT COUNT(*) as cnt FROM user WHERE role = 1 AND status = 1 AND id != ?',
    )
      .bind(body.id)
      .first<{ cnt: number }>()
    if ((otherAdmins?.cnt ?? 0) < 1) {
      return fail(c, ERR.KEEP_AT_LEAST_ONE, '至少需要保留一个启用的管理员账号')
    }
  }

  if (body.password && body.password.length >= 6) {
    const hash = await hashPassword(body.password)
    await c.env.DB.prepare(
      'UPDATE user SET name = ?, role = ?, status = ?, password = ?, token_version = COALESCE(token_version, 1) + 1, updated_at = unixepoch() WHERE id = ?',
    )
      .bind(nextName, nextRole, nextStatus, hash, body.id)
      .run()
  } else {
    await c.env.DB.prepare(
      'UPDATE user SET name = ?, role = ?, status = ?, updated_at = unixepoch() WHERE id = ?',
    )
      .bind(nextName, nextRole, nextStatus, body.id)
      .run()
    if (nextStatus === 2 || nextRole !== existing.role) {
      await bumpUserTokenVersion(c.env, body.id)
    }
  }
  return ok(c)
})

panelRoutes.post('/users/deletes', requireAuth, requireAdmin, async (c) => {
  const body = await readJson<{ userIds?: number[] }>(c)
  const ids = Array.isArray(body.userIds) ? body.userIds.filter((n) => Number.isFinite(n)) : []
  if (ids.length === 0) return ok(c)

  const placeholders = ids.map(() => '?').join(',')
  const remainingAdmins = await c.env.DB.prepare(
    `SELECT COUNT(*) as cnt FROM user WHERE role = 1 AND status = 1 AND id NOT IN (${placeholders})`,
  )
    .bind(...ids)
    .first<{ cnt: number }>()
  if ((remainingAdmins?.cnt ?? 0) < 1) {
    return fail(c, ERR.KEEP_AT_LEAST_ONE, '至少需要保留一个管理员账号')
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
  const body = await readJson<{ userId?: number | null }>(c)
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

// Re-export cacheSet helper for global site setting cache warming in worker/index.ts
export { cacheSet }

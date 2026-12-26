import { Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import { ERR, fail, ok } from '../lib/response'
import { BUILTIN_THEMES, fetchThemeStore } from '../lib/themeStore'
import { allowPublicMode, requireAuth } from '../middleware/auth'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

export const themeRoutes = new Hono<HonoEnv>()

// Browse built-in themes + remote CFSM-Theme-Store compatible manifest
themeRoutes.get('/store', allowPublicMode, async (c) => {
  const refresh = c.req.query('refresh') === '1'
  const store = await fetchThemeStore(c.env, refresh)
  return ok(c, store)
})

// Get active theme for current user (falls back to global theme)
themeRoutes.get('/active', allowPublicMode, async (c) => {
  const u = c.get('user')
  const userScope = u ? `user:${u.id}` : 'global'

  const row =
    (await c.env.DB.prepare(
      'SELECT scope, theme_id, theme_source, manifest_url, options_json FROM theme_config WHERE scope = ?',
    )
      .bind(userScope)
      .first<{ scope: string; theme_id: string; theme_source: string; manifest_url: string; options_json: string }>()) ||
    (await c.env.DB.prepare(
      'SELECT scope, theme_id, theme_source, manifest_url, options_json FROM theme_config WHERE scope = ?',
    )
      .bind('global')
      .first<{ scope: string; theme_id: string; theme_source: string; manifest_url: string; options_json: string }>())

  const themeId = row?.theme_id || 'aurora-glass'
  const themeSource = (row?.theme_source as 'builtin' | 'remote') || 'builtin'
  const builtin = BUILTIN_THEMES.find((t) => t.id === themeId) || BUILTIN_THEMES[0]

  let options: Record<string, unknown> = {}
  try {
    options = JSON.parse(row?.options_json || '{}')
  } catch {
    options = {}
  }

  return ok(c, {
    scope: row?.scope || 'global',
    themeId,
    themeSource,
    manifestUrl: row?.manifest_url || '',
    options,
    theme: builtin,
  })
})

// Apply / switch theme (user scope or global scope for admins)
themeRoutes.post('/apply', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await c.req.json<{
    themeId?: string
    themeSource?: 'builtin' | 'remote'
    manifestUrl?: string
    options?: Record<string, unknown>
    applyGlobal?: boolean
  }>()

  const themeId = (body.themeId || '').trim()
  if (!themeId) return fail(c, ERR.PARAM_ERROR, 'themeId is required')

  const scope = body.applyGlobal && u.role === 1 ? 'global' : `user:${u.id}`
  const source = body.themeSource === 'remote' ? 'remote' : 'builtin'

  await c.env.DB.prepare(
    `INSERT INTO theme_config (scope, theme_id, theme_source, manifest_url, options_json, updated_at)
     VALUES (?, ?, ?, ?, ?, unixepoch())
     ON CONFLICT(scope) DO UPDATE SET
       theme_id = excluded.theme_id,
       theme_source = excluded.theme_source,
       manifest_url = excluded.manifest_url,
       options_json = excluded.options_json,
       updated_at = unixepoch()`,
  )
    .bind(scope, themeId, source, body.manifestUrl || '', JSON.stringify(body.options ?? {}))
    .run()

  return ok(c, {
    scope,
    themeId,
    themeSource: source,
    options: body.options ?? {},
  })
})

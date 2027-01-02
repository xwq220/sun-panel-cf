import { Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import { ERR, fail, ok, readJson } from '../lib/response'
import {
  BUILTIN_THEMES,
  normalizeThemeId,
  normalizeThemeOptions,
  resolveActiveTheme,
  type ThemeOptions,
} from '../lib/themeStore'
import { allowPublicMode, requireAuth } from '../middleware/auth'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

export const themeRoutes = new Hono<HonoEnv>()

// 获取内置精选主题目录
themeRoutes.get('/store', allowPublicMode, async (c) => {
  return ok(c, {
    schema: 2,
    builtinThemes: BUILTIN_THEMES,
  })
})

// 获取当前生效主题与外观布局选项
themeRoutes.get('/active', allowPublicMode, async (c) => {
  const u = c.get('user')
  const active = await resolveActiveTheme(c.env, u?.id)
  return ok(c, active)
})

// 应用 / 切换内置主题与外观选项
themeRoutes.post('/apply', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{
    themeId?: string
    options?: ThemeOptions
    applyGlobal?: boolean
  }>(c)

  const themeId = normalizeThemeId(body.themeId)
  const theme = BUILTIN_THEMES.find((t) => t.id === themeId)
  if (!theme) return fail(c, ERR.PARAM_ERROR, '未找到对应的内置主题')

  const normalizedOptions = normalizeThemeOptions(body.options)
  const scope = body.applyGlobal && u.role === 1 ? 'global' : `user:${u.id}`

  await c.env.DB.prepare(
    `INSERT INTO theme_config (scope, theme_id, theme_source, manifest_url, options_json, updated_at)
     VALUES (?, ?, 'builtin', '', ?, unixepoch())
     ON CONFLICT(scope) DO UPDATE SET
       theme_id = excluded.theme_id,
       theme_source = 'builtin',
       manifest_url = '',
       options_json = excluded.options_json,
       updated_at = unixepoch()`,
  )
    .bind(scope, theme.id, JSON.stringify(normalizedOptions))
    .run()

  return ok(c, {
    scope,
    themeId: theme.id,
    themeSource: 'builtin',
    options: normalizedOptions,
    theme,
  })
})

// 一键恢复默认内置主题
themeRoutes.post('/reset', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ applyGlobal?: boolean }>(c)
  const resetGlobal = Boolean(body.applyGlobal && u.role === 1)
  const defaultOpts = JSON.stringify(normalizeThemeOptions({}))
  const defaultId = BUILTIN_THEMES[0].id

  if (resetGlobal) {
    await c.env.DB.prepare(
      `INSERT INTO theme_config (scope, theme_id, theme_source, manifest_url, options_json, updated_at)
       VALUES ('global', ?, 'builtin', '', ?, unixepoch())
       ON CONFLICT(scope) DO UPDATE SET
         theme_id = excluded.theme_id,
         theme_source = 'builtin',
         manifest_url = '',
         options_json = excluded.options_json,
         updated_at = unixepoch()`,
    )
      .bind(defaultId, defaultOpts)
      .run()
  }

  await c.env.DB.prepare(
    `INSERT INTO theme_config (scope, theme_id, theme_source, manifest_url, options_json, updated_at)
     VALUES (?, ?, 'builtin', '', ?, unixepoch())
     ON CONFLICT(scope) DO UPDATE SET
       theme_id = excluded.theme_id,
       theme_source = 'builtin',
       manifest_url = '',
       options_json = excluded.options_json,
       updated_at = unixepoch()`,
  )
    .bind(`user:${u.id}`, defaultId, defaultOpts)
    .run()

  return ok(c, {
    themeId: defaultId,
    themeSource: 'builtin',
    options: normalizeThemeOptions({}),
    theme: BUILTIN_THEMES[0],
  })
})

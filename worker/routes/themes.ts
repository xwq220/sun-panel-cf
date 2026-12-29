import { Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import { ERR, fail, ok, readJson } from '../lib/response'
import {
  buildPreviewAuthCookie,
  getConfiguredExternalThemeUrl,
  invalidateExternalThemeCache,
  normalizeGitHubThemeUrl,
} from '../lib/themeProxy'
import {
  fetchGitHubThemeCommits,
  fetchThemeStore,
  resolveActiveTheme,
  saveThemeStoreSourceUrl,
  type ThemeManifestItem,
  type ThemeOptions,
} from '../lib/themeStore'
import { allowPublicMode, requireAdmin, requireAuth } from '../middleware/auth'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

export const themeRoutes = new Hono<HonoEnv>()

// 浏览内置主题 + 远程主题商店清单
themeRoutes.get('/store', allowPublicMode, async (c) => {
  const refresh = c.req.query('refresh') === '1'
  const [store, activeExternalThemeUrl] = await Promise.all([
    fetchThemeStore(c.env, refresh),
    getConfiguredExternalThemeUrl(c.env),
  ])
  return ok(c, { ...store, activeExternalThemeUrl })
})

// 获取当前生效主题与外观选项（同时支持内置主题与远程 Token 主题）
themeRoutes.get('/active', allowPublicMode, async (c) => {
  const u = c.get('user')
  const active = await resolveActiveTheme(c.env, u?.id)
  return ok(c, active)
})

// 应用 / 切换主题（支持内置主题、远程 Token 主题、以及管理员自定义 GitHub 外部主题反代）
themeRoutes.post('/apply', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{
    themeId?: string
    themeSource?: 'builtin' | 'remote' | 'external'
    manifestUrl?: string
    options?: ThemeOptions
    themeSnapshot?: ThemeManifestItem
    applyGlobal?: boolean
  }>(c)

  const source =
    body.themeSource === 'external' ? 'external' : body.themeSource === 'remote' ? 'remote' : 'builtin'

  if (source === 'external') {
    if (u.role !== 1) {
      return fail(c, ERR.NO_PERMISSION, '只有管理员可以启用第三方 GitHub 前端主题反代')
    }
    const normalizedUrl = normalizeGitHubThemeUrl(body.manifestUrl)
    if (!normalizedUrl) {
      return fail(
        c,
        ERR.PARAM_ERROR,
        '主题 URL 格式无效，需为 https://github.com/作者/仓库/tree/分支或CommitID',
      )
    }

    await c.env.DB.prepare(
      `INSERT INTO theme_config (scope, theme_id, theme_source, manifest_url, options_json, updated_at)
       VALUES ('global', ?, 'external', ?, ?, unixepoch())
       ON CONFLICT(scope) DO UPDATE SET
         theme_id = excluded.theme_id,
         theme_source = excluded.theme_source,
         manifest_url = excluded.manifest_url,
         options_json = excluded.options_json,
         updated_at = unixepoch()`,
    )
      .bind(body.themeId || 'external-github', normalizedUrl, JSON.stringify(body.options ?? {}))
      .run()

    await invalidateExternalThemeCache(c.env)

    return ok(c, {
      scope: 'global',
      themeId: body.themeId || 'external-github',
      themeSource: 'external',
      externalThemeUrl: normalizedUrl,
      options: body.options ?? {},
    })
  }

  const themeId = (body.themeId || '').trim()
  if (!themeId) return fail(c, ERR.PARAM_ERROR, 'themeId is required')

  const scope = body.applyGlobal && u.role === 1 ? 'global' : `user:${u.id}`
  const optionsToStore: ThemeOptions = { ...(body.options ?? {}) }

  // Persist remote Token theme snapshot so reloads never fall back to default even offline
  if (source === 'remote') {
    if (body.themeSnapshot?.tokens) {
      optionsToStore._cachedRemoteTheme = body.themeSnapshot
    } else {
      const store = await fetchThemeStore(c.env, false)
      const matched = store.remoteThemes.find((t) => t.id === themeId && Boolean(t.tokens))
      if (matched) optionsToStore._cachedRemoteTheme = matched
    }
  } else {
    delete optionsToStore._cachedRemoteTheme
  }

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
    .bind(scope, themeId, source, body.manifestUrl || '', JSON.stringify(optionsToStore))
    .run()

  if (scope === 'global') {
    await invalidateExternalThemeCache(c.env)
  }

  return ok(c, {
    scope,
    themeId,
    themeSource: source,
    options: body.options ?? {},
  })
})

// 一键恢复默认内置主题（同时清除外部反代主题）
themeRoutes.post('/reset', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ applyGlobal?: boolean }>(c)
  const resetGlobal = Boolean(body.applyGlobal && u.role === 1)

  if (resetGlobal) {
    await c.env.DB.prepare(
      `INSERT INTO theme_config (scope, theme_id, theme_source, manifest_url, options_json, updated_at)
       VALUES ('global', 'aurora-glass', 'builtin', '', '{"compactCards":false,"sakuraEffect":false,"glassBlur":14}', unixepoch())
       ON CONFLICT(scope) DO UPDATE SET
         theme_id = 'aurora-glass',
         theme_source = 'builtin',
         manifest_url = '',
         options_json = '{"compactCards":false,"sakuraEffect":false,"glassBlur":14}',
         updated_at = unixepoch()`,
    ).run()
    await invalidateExternalThemeCache(c.env)
  }

  await c.env.DB.prepare(
    `INSERT INTO theme_config (scope, theme_id, theme_source, manifest_url, options_json, updated_at)
     VALUES (?, 'aurora-glass', 'builtin', '', '{"compactCards":false,"sakuraEffect":false,"glassBlur":14}', unixepoch())
     ON CONFLICT(scope) DO UPDATE SET
       theme_id = 'aurora-glass',
       theme_source = 'builtin',
       manifest_url = '',
       options_json = '{"compactCards":false,"sakuraEffect":false,"glassBlur":14}',
       updated_at = unixepoch()`,
  )
    .bind(`user:${u.id}`)
    .run()

  return ok(c, { themeId: 'aurora-glass', themeSource: 'builtin', externalThemeUrl: '' })
})

// 管理员修改自定义主题商店源地址（空字符串表示恢复默认）
themeRoutes.post('/source', requireAuth, requireAdmin, async (c) => {
  const body = await readJson<{ sourceUrl?: string }>(c)
  const raw = (body.sourceUrl || '').trim()
  try {
    await saveThemeStoreSourceUrl(c.env, raw)
  } catch (e) {
    return fail(c, ERR.PARAM_ERROR, e instanceof Error ? e.message : '主题商店源 URL 格式无效')
  }
  const store = await fetchThemeStore(c.env, true)
  return ok(c, store)
})

// 管理员创建外部主题预览会话 Cookie（对标 CF-Server-Monitor 安全预览）
themeRoutes.post('/preview-session', requireAuth, requireAdmin, async (c) => {
  const token = c.get('token')
  const body = await readJson<{ themeUrl?: string }>(c)
  const normalized = normalizeGitHubThemeUrl(body.themeUrl)
  if (!normalized) {
    return fail(
      c,
      ERR.PARAM_ERROR,
      '预览 URL 格式无效，需为 https://github.com/作者/仓库/tree/分支或CommitID',
    )
  }
  if (token) {
    c.header('Set-Cookie', buildPreviewAuthCookie(c.req.raw, token))
  }
  return ok(c, {
    previewUrl: `/?theme_url=${encodeURIComponent(normalized)}`,
    themeUrl: normalized,
  })
})

// 按需拉取 GitHub 主题仓库最近 10 个 Commit 版本列表
themeRoutes.get('/versions', allowPublicMode, async (c) => {
  const repoUrl = (c.req.query('repoUrl') || '').trim()
  if (!repoUrl) return fail(c, ERR.PARAM_ERROR, 'repoUrl is required')
  const versions = await fetchGitHubThemeCommits(repoUrl)
  return ok(c, { versions })
})

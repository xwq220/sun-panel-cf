import type { Env } from '../env'
import { cacheDelete, cacheGet, cacheSet } from './cache'
import { isSafeExternalUrl } from './crypto'
import { normalizeGitHubThemeUrl } from './themeProxy'

/**
 * 主题商店服务（参考 huilang-me/CF-Server-Monitor 主题商店架构）：
 * - 内置 8 套精选深/浅色 CSS 变量主题（零依赖离线可用）
 * - 完整兼容 CFSM-Theme-Store 的 themes.json 清单格式（{ schema: 1, themes: [...] }）
 * - 支持多版本 / GitHub Commit 选择、按 Star 排序、自定义主题商店源地址
 * - 统一使用 CacheAdapter（内存 + 可选 KV + Cache API）
 * - 修复远程 Token 主题刷新丢失问题：持久化解析并支持快照兜底
 */

export interface ThemeVersionItem {
  version: string
  commitId: string
  releaseDate?: string
  changelog?: string
  themeUrl: string
}

export interface ThemeManifestItem {
  id: string
  name: string
  description: string
  author: string
  version: string
  source: 'builtin' | 'remote'
  mode: 'light' | 'dark' | 'auto'
  previewColors: [string, string, string]
  previewUrl?: string
  repoUrl?: string
  themeUrl?: string
  manifestUrl?: string
  stars?: number
  versions?: ThemeVersionItem[]
  tokens?: Record<string, string>
  tags?: string[]
  compatibleWith?: 'solis-panel' | 'cfsm-theme-store'
}

export interface ThemeOptions {
  sakuraEffect?: boolean
  compactCards?: boolean
  glassBlur?: number
  /** Snapshot of remote token theme so reloads stay offline-resilient */
  _cachedRemoteTheme?: ThemeManifestItem
}

export interface ThemeStoreResponse {
  schema: number
  sourceUrl: string
  customSourceUrl: string
  cached: boolean
  builtinThemes: ThemeManifestItem[]
  remoteThemes: ThemeManifestItem[]
}

export interface ActiveThemePayload {
  scope: string
  themeId: string
  themeSource: 'builtin' | 'remote' | 'external'
  manifestUrl: string
  externalThemeUrl: string
  options: Omit<ThemeOptions, '_cachedRemoteTheme'>
  theme: ThemeManifestItem
}

export const DEFAULT_THEME_STORE_URL =
  'https://raw.githubusercontent.com/huilang-me/CFSM-Theme-Store/refs/heads/main/themes.json'
const THEME_STORE_CACHE_KEY = 'theme:store:manifest:v3'
const DB_THEME_STORE_URL_KEY = 'theme_store_url'

export const BUILTIN_THEMES: ThemeManifestItem[] = [
  {
    id: 'aurora-glass',
    name: 'Aurora Glass 极光玻璃',
    description: '经典深蓝毛玻璃质感，通透层次与天青高亮，延续 Sun-Panel 默认美学。',
    author: 'Solis-Panel',
    version: '1.2.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#0f172a', '#1e293b', '#38bdf8'],
    tags: ['默认', '毛玻璃', '深色'],
    compatibleWith: 'solis-panel',
    tokens: {
      '--sp-surface': 'radial-gradient(circle at 20% 20%, #1e293b 0%, #0f172a 55%, #020617 100%)',
      '--sp-surface-card': 'rgba(30, 41, 59, 0.72)',
      '--sp-surface-hover': 'rgba(51, 65, 85, 0.85)',
      '--sp-text-main': '#f1f5f9',
      '--sp-text-muted': '#94a3b8',
      '--sp-accent': '#38bdf8',
      '--sp-accent-soft': 'rgba(56, 189, 248, 0.16)',
      '--sp-border': 'rgba(148, 163, 184, 0.18)',
      '--sp-radius-card': '16px',
      '--sp-shadow-card': '0 10px 30px -12px rgba(2, 6, 23, 0.55)',
    },
  },
  {
    id: 'cloud-daylight',
    name: 'Cloud Daylight 晴空极简',
    description: '明亮清爽的日间卡片风格，柔和阴影搭配克制的钴蓝点缀。',
    author: 'Solis-Panel',
    version: '1.2.0',
    source: 'builtin',
    mode: 'light',
    previewColors: ['#f8fafc', '#ffffff', '#2563eb'],
    tags: ['极简', '浅色', '清爽'],
    compatibleWith: 'solis-panel',
    tokens: {
      '--sp-surface': 'linear-gradient(135deg, #f8fafc 0%, #eef2ff 50%, #f1f5f9 100%)',
      '--sp-surface-card': 'rgba(255, 255, 255, 0.88)',
      '--sp-surface-hover': 'rgba(241, 245, 249, 0.96)',
      '--sp-text-main': '#0f172a',
      '--sp-text-muted': '#64748b',
      '--sp-accent': '#2563eb',
      '--sp-accent-soft': 'rgba(37, 99, 235, 0.12)',
      '--sp-border': 'rgba(15, 23, 42, 0.08)',
      '--sp-radius-card': '14px',
      '--sp-shadow-card': '0 6px 20px -8px rgba(15, 23, 42, 0.12)',
    },
  },
  {
    id: 'cf-obsidian',
    name: 'CF Obsidian 黑曜橙',
    description: '高对比碳黑与 Cloudflare 琥珀橙配色，呼应 CF-Server-Monitor 探针终端质感。',
    author: 'Solis-Panel',
    version: '1.2.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#0b0d12', '#151922', '#f97316'],
    tags: ['Cloudflare', '探针风', '深色'],
    compatibleWith: 'solis-panel',
    tokens: {
      '--sp-surface': 'linear-gradient(160deg, #0b0d12 0%, #111520 60%, #181410 100%)',
      '--sp-surface-card': 'rgba(21, 25, 34, 0.86)',
      '--sp-surface-hover': 'rgba(32, 38, 52, 0.94)',
      '--sp-text-main': '#f8fafc',
      '--sp-text-muted': '#9ca3af',
      '--sp-accent': '#f97316',
      '--sp-accent-soft': 'rgba(249, 115, 22, 0.16)',
      '--sp-border': 'rgba(249, 115, 22, 0.18)',
      '--sp-radius-card': '12px',
      '--sp-shadow-card': '0 8px 24px -10px rgba(0, 0, 0, 0.65)',
    },
  },
  {
    id: 'sakura-breeze',
    name: 'Sakura Breeze 樱花微风',
    description: '柔和樱粉与薰衣草浅色渐变，搭配樱花飘落特效即可还原二次元氛围。',
    author: 'Solis-Panel',
    version: '1.2.0',
    source: 'builtin',
    mode: 'light',
    previewColors: ['#fdf2f8', '#ffffff', '#ec4899'],
    tags: ['樱花', '浅色', '二次元'],
    compatibleWith: 'solis-panel',
    tokens: {
      '--sp-surface': 'linear-gradient(135deg, #fdf2f8 0%, #f5f3ff 50%, #fff1f2 100%)',
      '--sp-surface-card': 'rgba(255, 255, 255, 0.82)',
      '--sp-surface-hover': 'rgba(253, 242, 248, 0.96)',
      '--sp-text-main': '#3b0764',
      '--sp-text-muted': '#86628a',
      '--sp-accent': '#ec4899',
      '--sp-accent-soft': 'rgba(236, 72, 153, 0.14)',
      '--sp-border': 'rgba(236, 72, 153, 0.18)',
      '--sp-radius-card': '18px',
      '--sp-shadow-card': '0 8px 24px -10px rgba(190, 24, 93, 0.15)',
    },
  },
  {
    id: 'ocean-deep',
    name: 'Ocean Deep 深海蔚蓝',
    description: '灵感源自 CF-Server-Monitor Ocean 预设，沉静海蓝底色与靛蓝微光。',
    author: 'Solis-Panel',
    version: '1.2.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#08131f', '#0f2033', '#38bdf8'],
    tags: ['深海', 'CFSM配色', '深色'],
    compatibleWith: 'solis-panel',
    tokens: {
      '--sp-surface': 'radial-gradient(circle at 80% 10%, #102a43 0%, #08131f 60%, #040b14 100%)',
      '--sp-surface-card': 'rgba(15, 32, 51, 0.78)',
      '--sp-surface-hover': 'rgba(24, 48, 74, 0.90)',
      '--sp-text-main': '#d9e8f7',
      '--sp-text-muted': '#89a8c5',
      '--sp-accent': '#38bdf8',
      '--sp-accent-soft': 'rgba(56, 189, 248, 0.16)',
      '--sp-border': 'rgba(56, 189, 248, 0.2)',
      '--sp-radius-card': '14px',
      '--sp-shadow-card': '0 10px 28px -10px rgba(2, 12, 24, 0.65)',
    },
  },
  {
    id: 'emerald-forest',
    name: 'Emerald Forest 翡翠极光',
    description: '参考 CF-Server-Monitor Aurora 绿调，护眼深林绿与翠玉高亮。',
    author: 'Solis-Panel',
    version: '1.2.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#08130f', '#0e231a', '#34d399'],
    tags: ['护眼', 'CFSM配色', '深色'],
    compatibleWith: 'solis-panel',
    tokens: {
      '--sp-surface': 'linear-gradient(145deg, #08130f 0%, #0b1d15 55%, #050d0a 100%)',
      '--sp-surface-card': 'rgba(14, 35, 26, 0.80)',
      '--sp-surface-hover': 'rgba(20, 50, 38, 0.92)',
      '--sp-text-main': '#d5f2e4',
      '--sp-text-muted': '#83b59f',
      '--sp-accent': '#34d399',
      '--sp-accent-soft': 'rgba(52, 211, 153, 0.15)',
      '--sp-border': 'rgba(52, 211, 153, 0.2)',
      '--sp-radius-card': '15px',
      '--sp-shadow-card': '0 10px 28px -12px rgba(2, 18, 12, 0.65)',
    },
  },
  {
    id: 'nebula-violet',
    name: 'Nebula Violet 星云紫韵',
    description: '深空紫罗兰与霓虹粉紫渐变，适合赛博与极客风格主页。',
    author: 'Solis-Panel',
    version: '1.2.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#0d0916', '#1a1329', '#c4b5fd'],
    tags: ['星云', 'CFSM配色', '深色'],
    compatibleWith: 'solis-panel',
    tokens: {
      '--sp-surface': 'radial-gradient(circle at 15% 25%, #23153d 0%, #0d0916 60%, #07050c 100%)',
      '--sp-surface-card': 'rgba(26, 19, 41, 0.80)',
      '--sp-surface-hover': 'rgba(40, 29, 64, 0.92)',
      '--sp-text-main': '#e8dff7',
      '--sp-text-muted': '#a796c6',
      '--sp-accent': '#c4b5fd',
      '--sp-accent-soft': 'rgba(196, 181, 253, 0.16)',
      '--sp-border': 'rgba(196, 181, 253, 0.2)',
      '--sp-radius-card': '16px',
      '--sp-shadow-card': '0 10px 28px -10px rgba(9, 4, 20, 0.68)',
    },
  },
  {
    id: 'graphite-pro',
    name: 'Graphite Pro 石墨专业',
    description: '低饱和石墨灰中性色调，专注高效信息检索与长期使用。',
    author: 'Solis-Panel',
    version: '1.2.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#0d1014', '#171c23', '#94a3b8'],
    tags: ['极简', '专业', '深色'],
    compatibleWith: 'solis-panel',
    tokens: {
      '--sp-surface': 'linear-gradient(160deg, #0d1014 0%, #131820 55%, #0a0c10 100%)',
      '--sp-surface-card': 'rgba(23, 28, 35, 0.84)',
      '--sp-surface-hover': 'rgba(34, 41, 52, 0.94)',
      '--sp-text-main': '#dde3ea',
      '--sp-text-muted': '#8f9aa8',
      '--sp-accent': '#60a5fa',
      '--sp-accent-soft': 'rgba(96, 165, 250, 0.14)',
      '--sp-border': 'rgba(148, 163, 184, 0.16)',
      '--sp-radius-card': '12px',
      '--sp-shadow-card': '0 8px 24px -10px rgba(0, 0, 0, 0.6)',
    },
  },
]

function buildGitHubThemeTreeUrl(repoUrl: string, ref: string): string {
  try {
    const u = new URL(repoUrl)
    if (u.protocol !== 'https:' || u.hostname !== 'github.com') return ''
    const parts = u.pathname.split('/').filter(Boolean)
    if (parts.length < 2) return ''
    return normalizeGitHubThemeUrl(`https://github.com/${parts[0]}/${parts[1]}/tree/${ref}`)
  } catch {
    return ''
  }
}

function normalizeRemoteTheme(raw: Record<string, unknown>, idx: number): ThemeManifestItem {
  const id = String(raw.id || raw.slug || `remote-${idx}`)
  const name = String(raw.title || raw.name || id)
  const repoUrl = typeof raw.url === 'string' ? raw.url : typeof raw.repo === 'string' ? raw.repo : undefined
  const cover =
    typeof raw.cover === 'string'
      ? raw.cover
      : typeof raw.preview === 'string'
        ? raw.preview
        : typeof raw.previewUrl === 'string'
          ? raw.previewUrl
          : undefined

  const colors =
    Array.isArray(raw.previewColors) && raw.previewColors.length >= 3
      ? (raw.previewColors.slice(0, 3).map(String) as [string, string, string])
      : (['#18181b', '#27272a', '#22d3ee'] as [string, string, string])

  const rawVersions = Array.isArray(raw.versions) ? raw.versions : []
  const versions: ThemeVersionItem[] = rawVersions
    .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
    .map((v) => {
      const commitId = String(v.commitId || v.commit || v.ref || '')
      const explicitUrl = normalizeGitHubThemeUrl(v.themeUrl || v.url)
      const derivedUrl = repoUrl && commitId ? buildGitHubThemeTreeUrl(repoUrl, commitId) : ''
      return {
        version: String(v.version || (commitId ? commitId.slice(0, 7) : 'latest')),
        commitId,
        releaseDate: typeof v.releaseDate === 'string' ? v.releaseDate : undefined,
        changelog: typeof v.changelog === 'string' ? v.changelog : undefined,
        themeUrl: explicitUrl || derivedUrl,
      }
    })
    .filter((v) => Boolean(v.themeUrl || v.commitId))

  const explicitThemeUrl = normalizeGitHubThemeUrl(raw.themeUrl)
  const defaultThemeUrl =
    explicitThemeUrl ||
    versions[0]?.themeUrl ||
    (repoUrl ? buildGitHubThemeTreeUrl(repoUrl, String(raw.branch || 'main')) : '')

  const starsNum = Number(raw.stars)
  const description =
    typeof raw.description === 'string'
      ? raw.description
      : typeof raw.desc === 'string'
        ? raw.desc
        : raw.description && typeof raw.description === 'object'
          ? String(
              (raw.description as Record<string, unknown>).zh ||
                (raw.description as Record<string, unknown>)['zh-CN'] ||
                (raw.description as Record<string, unknown>).en ||
                '',
            )
          : '来自远程主题商店清单的社区主题。'

  const targetApp = typeof raw.targetApp === 'string' ? raw.targetApp : ''
  const compatibleWith =
    raw.tokens || targetApp === 'solis-panel' || targetApp === 'sun-panel-cf'
      ? 'solis-panel'
      : 'cfsm-theme-store'

  return {
    id,
    name,
    description,
    author: String(raw.author || 'Community'),
    version: String(versions[0]?.version || raw.version || '1.0.0'),
    source: 'remote',
    mode: raw.mode === 'light' || raw.mode === 'dark' ? raw.mode : 'auto',
    previewColors: colors,
    previewUrl: cover,
    repoUrl,
    themeUrl: defaultThemeUrl || undefined,
    manifestUrl: typeof raw.manifestUrl === 'string' ? raw.manifestUrl : defaultThemeUrl || undefined,
    stars: Number.isFinite(starsNum) && starsNum >= 0 ? starsNum : 0,
    versions,
    tokens: raw.tokens && typeof raw.tokens === 'object' ? (raw.tokens as Record<string, string>) : undefined,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : ['社区主题'],
    compatibleWith,
  }
}

export async function getThemeStoreSourceUrl(env: Env): Promise<{ effective: string; custom: string }> {
  const row = await env.DB.prepare('SELECT config_value FROM system_setting WHERE config_name = ?')
    .bind(DB_THEME_STORE_URL_KEY)
    .first<{ config_value: string }>()
    .catch(() => null)

  const custom = (row?.config_value || '').trim()
  const effective = custom || (env.THEME_STORE_URL || DEFAULT_THEME_STORE_URL).trim()
  return { effective, custom }
}

export async function saveThemeStoreSourceUrl(env: Env, url: string): Promise<void> {
  const clean = url.trim()
  if (clean && !isSafeExternalUrl(clean)) {
    throw new Error('主题商店源 URL 格式无效，仅允许公网 http:// 或 https:// 地址')
  }

  await env.DB.prepare(
    `INSERT INTO system_setting (config_name, config_value, updated_at)
     VALUES (?, ?, unixepoch())
     ON CONFLICT(config_name) DO UPDATE SET config_value = excluded.config_value, updated_at = unixepoch()`,
  )
    .bind(DB_THEME_STORE_URL_KEY, clean)
    .run()

  await cacheDelete(env, THEME_STORE_CACHE_KEY)
}

export async function fetchThemeStore(env: Env, forceRefresh = false): Promise<ThemeStoreResponse> {
  const { effective: sourceUrl, custom: customSourceUrl } = await getThemeStoreSourceUrl(env)
  const ttl = Math.max(60, Number(env.THEME_CACHE_TTL_SECONDS || 300))

  if (!forceRefresh) {
    const cached = await cacheGet<{ sourceUrl: string; schema: number; remoteThemes: ThemeManifestItem[] }>(
      env,
      THEME_STORE_CACHE_KEY,
    )
    if (cached && cached.sourceUrl === sourceUrl) {
      return {
        schema: cached.schema || 1,
        sourceUrl,
        customSourceUrl,
        cached: true,
        builtinThemes: BUILTIN_THEMES,
        remoteThemes: Array.isArray(cached.remoteThemes) ? cached.remoteThemes : [],
      }
    }
  }

  let remoteThemes: ThemeManifestItem[] = []
  let schema = 1

  if (isSafeExternalUrl(sourceUrl)) {
    try {
      const res = await fetch(sourceUrl, {
        headers: { 'User-Agent': 'Solis-Panel-Theme-Store/1.2' },
        signal: AbortSignal.timeout(8000),
      })
      if (res.ok) {
        const data = (await res.json()) as { schema?: number; themes?: unknown[] }
        schema = data?.schema || 1
        if (Array.isArray(data?.themes)) {
          remoteThemes = data.themes
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
            .map((item, i) => normalizeRemoteTheme(item, i))
        }
        await cacheSet(env, THEME_STORE_CACHE_KEY, { sourceUrl, schema, remoteThemes }, ttl)
      }
    } catch {
      // Graceful fallback: return built-in themes when remote registry is unreachable
    }
  }

  return {
    schema,
    sourceUrl,
    customSourceUrl,
    cached: false,
    builtinThemes: BUILTIN_THEMES,
    remoteThemes,
  }
}

export async function resolveActiveTheme(env: Env, userId?: number | null): Promise<ActiveThemePayload> {
  const userScope = userId ? `user:${userId}` : 'global'

  const [userRow, globalRow] = await Promise.all([
    userScope !== 'global'
      ? env.DB.prepare(
          'SELECT scope, theme_id, theme_source, manifest_url, options_json FROM theme_config WHERE scope = ?',
        )
          .bind(userScope)
          .first<{ scope: string; theme_id: string; theme_source: string; manifest_url: string; options_json: string }>()
      : Promise.resolve(null),
    env.DB.prepare(
      'SELECT scope, theme_id, theme_source, manifest_url, options_json FROM theme_config WHERE scope = ?',
    )
      .bind('global')
      .first<{ scope: string; theme_id: string; theme_source: string; manifest_url: string; options_json: string }>(),
  ])

  const row = userRow || globalRow
  const themeId = row?.theme_id || 'aurora-glass'
  const themeSource = (row?.theme_source as 'builtin' | 'remote' | 'external') || 'builtin'

  let rawOptions: ThemeOptions = {}
  try {
    rawOptions = JSON.parse(row?.options_json || '{}')
  } catch {
    rawOptions = {}
  }

  let resolvedTheme: ThemeManifestItem | undefined
  if (themeSource === 'remote') {
    if (rawOptions._cachedRemoteTheme && rawOptions._cachedRemoteTheme.tokens) {
      resolvedTheme = rawOptions._cachedRemoteTheme
    } else {
      const store = await fetchThemeStore(env, false)
      resolvedTheme = store.remoteThemes.find((t) => t.id === themeId && Boolean(t.tokens))
    }
  }
  if (!resolvedTheme) {
    resolvedTheme = BUILTIN_THEMES.find((t) => t.id === themeId) || BUILTIN_THEMES[0]
  }

  const { _cachedRemoteTheme: _ignored, ...cleanOptions } = rawOptions
  const externalThemeUrl =
    globalRow?.theme_source === 'external' ? normalizeGitHubThemeUrl(globalRow.manifest_url) : ''

  return {
    scope: row?.scope || 'global',
    themeId,
    themeSource,
    manifestUrl: row?.manifest_url || '',
    externalThemeUrl,
    options: cleanOptions,
    theme: resolvedTheme,
  }
}

export async function fetchGitHubThemeCommits(repoUrl: string): Promise<ThemeVersionItem[]> {
  try {
    const u = new URL(repoUrl.trim())
    if (u.protocol !== 'https:' || u.hostname !== 'github.com') return []
    const parts = u.pathname.split('/').filter(Boolean)
    if (parts.length < 2) return []
    const [owner, repo] = parts
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=10`
    const res = await fetch(apiUrl, {
      headers: {
        'User-Agent': 'Solis-Panel-Theme-Store/1.2',
        Accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return []
    const commits = (await res.json()) as Array<{
      sha?: string
      commit?: { message?: string; committer?: { date?: string } }
    }>
    if (!Array.isArray(commits)) return []
    return commits
      .filter((c) => Boolean(c?.sha))
      .map((c) => {
        const sha = String(c.sha)
        const firstLine = String(c.commit?.message || '').split('\n')[0].trim()
        const dateStr = c.commit?.committer?.date ? String(c.commit.committer.date).slice(0, 10) : undefined
        return {
          version: sha.slice(0, 7),
          commitId: sha,
          releaseDate: dateStr,
          changelog: firstLine || undefined,
          themeUrl: `https://github.com/${owner}/${repo}/tree/${sha}`,
        }
      })
  } catch {
    return []
  }
}

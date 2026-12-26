import type { Env } from '../env'

/**
 * Theme Store service inspired by huilang-me/CF-Server-Monitor's theme architecture:
 * - Built-in themes with structured CSS variables & preview tokens
 * - Remote manifest proxy following CFSM-Theme-Store schema (`{ schema: 1, themes: [...] }`)
 * - Cached in Cloudflare KV for fast edge responses & free-tier friendliness
 */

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
  manifestUrl?: string
  tokens?: Record<string, string>
  tags?: string[]
  compatibleWith?: 'sun-panel-cf' | 'cfsm-theme-store'
}

export interface ThemeStoreResponse {
  schema: number
  sourceUrl: string
  cached: boolean
  builtinThemes: ThemeManifestItem[]
  remoteThemes: ThemeManifestItem[]
}

const DEFAULT_THEME_STORE_URL =
  'https://raw.githubusercontent.com/huilang-me/CFSM-Theme-Store/refs/heads/main/themes.json'
const KV_THEME_STORE_KEY = 'theme:store:manifest:v1'

export const BUILTIN_THEMES: ThemeManifestItem[] = [
  {
    id: 'aurora-glass',
    name: 'Aurora Glass',
    description: 'Clean translucent dark-slate glassmorphism inspired by Sun-Panel classic.',
    author: 'Sun-Panel CF',
    version: '1.0.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#0f172a', '#1e293b', '#38bdf8'],
    tags: ['glass', 'dark', 'default'],
    compatibleWith: 'sun-panel-cf',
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
    name: 'Cloud Daylight',
    description: 'Crisp minimalist daylight theme with soft shadows and crisp blue accents.',
    author: 'Sun-Panel CF',
    version: '1.0.0',
    source: 'builtin',
    mode: 'light',
    previewColors: ['#f8fafc', '#ffffff', '#2563eb'],
    tags: ['minimal', 'light', 'clean'],
    compatibleWith: 'sun-panel-cf',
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
    name: 'CF Obsidian',
    description: 'High-contrast Cloudflare orange & carbon theme echoing CF-Server-Monitor.',
    author: 'Sun-Panel CF',
    version: '1.0.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#0b0d12', '#151922', '#f97316'],
    tags: ['cloudflare', 'dark', 'probe'],
    compatibleWith: 'sun-panel-cf',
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
    name: 'Sakura Breeze',
    description: 'Warm pastel theme with soft blush cards and subtle lavender backdrop.',
    author: 'Sun-Panel CF',
    version: '1.0.0',
    source: 'builtin',
    mode: 'light',
    previewColors: ['#fdf2f8', '#ffffff', '#ec4899'],
    tags: ['pastel', 'light', 'warm'],
    compatibleWith: 'sun-panel-cf',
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
]

function normalizeRemoteTheme(raw: Record<string, unknown>, idx: number): ThemeManifestItem {
  const id = String(raw.id || raw.slug || `remote-${idx}`)
  const name = String(raw.name || raw.title || id)
  const colors = Array.isArray(raw.previewColors) && raw.previewColors.length >= 3
    ? (raw.previewColors.slice(0, 3).map(String) as [string, string, string])
    : (['#18181b', '#27272a', '#22d3ee'] as [string, string, string])

  return {
    id,
    name,
    description: String(raw.description || raw.desc || 'Remote theme manifest from CFSM-Theme-Store compatible registry.'),
    author: String(raw.author || 'Community'),
    version: String(raw.version || '1.0.0'),
    source: 'remote',
    mode: raw.mode === 'light' || raw.mode === 'dark' ? raw.mode : 'auto',
    previewColors: colors,
    previewUrl: typeof raw.preview === 'string' ? raw.preview : typeof raw.previewUrl === 'string' ? raw.previewUrl : undefined,
    repoUrl: typeof raw.repo === 'string' ? raw.repo : typeof raw.url === 'string' ? raw.url : undefined,
    manifestUrl: typeof raw.manifestUrl === 'string' ? raw.manifestUrl : undefined,
    tokens: raw.tokens && typeof raw.tokens === 'object' ? (raw.tokens as Record<string, string>) : undefined,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : ['community'],
    compatibleWith: raw.tokens ? 'sun-panel-cf' : 'cfsm-theme-store',
  }
}

export async function fetchThemeStore(env: Env, forceRefresh = false): Promise<ThemeStoreResponse> {
  const sourceUrl = (env.THEME_STORE_URL || DEFAULT_THEME_STORE_URL).trim()
  const ttl = Math.max(60, Number(env.THEME_CACHE_TTL_SECONDS || 300))

  if (!forceRefresh) {
    const cached = await env.KV.get<{ schema: number; remoteThemes: ThemeManifestItem[] }>(
      KV_THEME_STORE_KEY,
      'json',
    )
    if (cached) {
      return {
        schema: cached.schema || 1,
        sourceUrl,
        cached: true,
        builtinThemes: BUILTIN_THEMES,
        remoteThemes: Array.isArray(cached.remoteThemes) ? cached.remoteThemes : [],
      }
    }
  }

  let remoteThemes: ThemeManifestItem[] = []
  let schema = 1

  try {
    const res = await fetch(sourceUrl, {
      headers: { 'User-Agent': 'Sun-Panel-CF-Theme-Store/1.0' },
      signal: AbortSignal.timeout(6000),
    })
    if (res.ok) {
      const data = (await res.json()) as { schema?: number; themes?: unknown[] }
      schema = data?.schema || 1
      if (Array.isArray(data?.themes)) {
        remoteThemes = data.themes
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item, i) => normalizeRemoteTheme(item, i))
      }
      await env.KV.put(
        KV_THEME_STORE_KEY,
        JSON.stringify({ schema, remoteThemes }),
        { expirationTtl: ttl },
      )
    }
  } catch {
    // Graceful fallback: return built-in themes when remote registry is unreachable
  }

  return {
    schema,
    sourceUrl,
    cached: false,
    builtinThemes: BUILTIN_THEMES,
    remoteThemes,
  }
}

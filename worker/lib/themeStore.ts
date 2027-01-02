import type { Env } from '../env'

/**
 * Solis-Panel 内置主题引擎
 * 专注打磨 8 套风格鲜明、离线零依赖、深浅色与高对比度兼顾的内置主题。
 */

export type AmbientEffect = 'none' | 'aurora' | 'sakura' | 'stars'
export type CardStyleMode = 'detailed' | 'minimal' | 'compact'

export interface ThemeManifestItem {
  id: string
  name: string
  subtitle: string
  description: string
  author: string
  version: string
  source: 'builtin'
  mode: 'light' | 'dark'
  previewColors: [string, string, string]
  tokens: Record<string, string>
  tags: string[]
}

export interface ThemeOptions {
  cardStyle?: CardStyleMode
  gridCols?: 'auto' | 4 | 5 | 6
  cardRadius?: number
  glassBlur?: number
  ambientEffect?: AmbientEffect
  wallpaperPreset?: string
  wallpaperDim?: number
  // Backward-compatible legacy flags
  sakuraEffect?: boolean
  compactCards?: boolean
}

export interface ActiveThemePayload {
  scope: string
  themeId: string
  themeSource: 'builtin'
  options: ThemeOptions
  theme: ThemeManifestItem
}

export const BUILTIN_THEMES: ThemeManifestItem[] = [
  {
    id: 'solis-dawn',
    name: 'Solis Dawn',
    subtitle: '晨曦曜金 · 默认推荐',
    description: '深曜石夜空搭配日出暖金高亮与细腻微边框，诠释 Solis 品牌质感。',
    author: 'Solis-Panel',
    version: '2.0.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#0b0f1a', '#1a2033', '#f59e0b'],
    tags: ['招牌默认', '深色', '暖金'],
    tokens: {
      '--sp-surface': 'radial-gradient(ellipse at 18% 0%, #231d33 0%, #0d121d 48%, #07090f 100%)',
      '--sp-surface-card': 'rgba(20, 26, 40, 0.72)',
      '--sp-surface-hover': 'rgba(32, 41, 61, 0.88)',
      '--sp-surface-elevated': 'rgba(15, 20, 31, 0.95)',
      '--sp-surface-subtle': 'rgba(255, 255, 255, 0.045)',
      '--sp-text-main': '#f3f5f9',
      '--sp-text-muted': '#94a3b8',
      '--sp-accent': '#f59e0b',
      '--sp-accent-soft': 'rgba(245, 158, 11, 0.16)',
      '--sp-accent-fg': '#0b0f19',
      '--sp-border': 'rgba(255, 255, 255, 0.09)',
      '--sp-border-strong': 'rgba(255, 255, 255, 0.17)',
      '--sp-radius-card': '16px',
      '--sp-shadow-card': '0 10px 30px -14px rgba(2, 6, 23, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.07)',
    },
  },
  {
    id: 'aurora-glass',
    name: 'Aurora Glass',
    subtitle: '极光玻璃 · 经典蓝调',
    description: '深海蓝紫渐变与天青通透毛玻璃，经典耐看的现代云端面板美学。',
    author: 'Solis-Panel',
    version: '2.0.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#0b1326', '#1b2b4a', '#38bdf8'],
    tags: ['毛玻璃', '深色', '经典'],
    tokens: {
      '--sp-surface': 'radial-gradient(circle at 20% 10%, #1c3154 0%, #0d172a 52%, #040813 100%)',
      '--sp-surface-card': 'rgba(23, 36, 58, 0.72)',
      '--sp-surface-hover': 'rgba(35, 53, 84, 0.88)',
      '--sp-surface-elevated': 'rgba(13, 22, 38, 0.95)',
      '--sp-surface-subtle': 'rgba(148, 163, 184, 0.08)',
      '--sp-text-main': '#f1f5f9',
      '--sp-text-muted': '#94a3b8',
      '--sp-accent': '#38bdf8',
      '--sp-accent-soft': 'rgba(56, 189, 248, 0.16)',
      '--sp-accent-fg': '#04121f',
      '--sp-border': 'rgba(148, 163, 184, 0.16)',
      '--sp-border-strong': 'rgba(148, 163, 184, 0.28)',
      '--sp-radius-card': '16px',
      '--sp-shadow-card': '0 10px 30px -12px rgba(2, 6, 23, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
    },
  },
  {
    id: 'nordic-frost',
    name: 'Nordic Frost',
    subtitle: '北欧霜白 · 清爽日间',
    description: '高质感磨砂雪白卡片配冰川钴蓝点缀，层次清晰，适合白天高效办公。',
    author: 'Solis-Panel',
    version: '2.0.0',
    source: 'builtin',
    mode: 'light',
    previewColors: ['#eef2f8', '#ffffff', '#2563eb'],
    tags: ['浅色', '极简', '日间'],
    tokens: {
      '--sp-surface': 'linear-gradient(135deg, #f5f7fb 0%, #e9effa 50%, #f1f5f9 100%)',
      '--sp-surface-card': 'rgba(255, 255, 255, 0.84)',
      '--sp-surface-hover': 'rgba(255, 255, 255, 0.98)',
      '--sp-surface-elevated': 'rgba(255, 255, 255, 0.96)',
      '--sp-surface-subtle': 'rgba(15, 23, 42, 0.045)',
      '--sp-text-main': '#0f172a',
      '--sp-text-muted': '#5b6b82',
      '--sp-accent': '#2563eb',
      '--sp-accent-soft': 'rgba(37, 99, 235, 0.11)',
      '--sp-accent-fg': '#ffffff',
      '--sp-border': 'rgba(15, 23, 42, 0.08)',
      '--sp-border-strong': 'rgba(15, 23, 42, 0.16)',
      '--sp-radius-card': '15px',
      '--sp-shadow-card': '0 6px 22px -8px rgba(15, 23, 42, 0.10), 0 1px 2px rgba(15, 23, 42, 0.04)',
    },
  },
  {
    id: 'warm-paper',
    name: 'Warm Paper',
    subtitle: '暖纸书房 · 温润护眼',
    description: '米白羊皮纸质感底色与陶土焦糖点缀，温柔低刺眼，适合长时间浏览。',
    author: 'Solis-Panel',
    version: '2.0.0',
    source: 'builtin',
    mode: 'light',
    previewColors: ['#f5f0e6', '#fffdf8', '#c2410c'],
    tags: ['浅色', '护眼', '复古'],
    tokens: {
      '--sp-surface': 'linear-gradient(145deg, #f7f2e8 0%, #efe7d8 55%, #f5efe3 100%)',
      '--sp-surface-card': 'rgba(255, 252, 246, 0.86)',
      '--sp-surface-hover': 'rgba(255, 254, 250, 0.98)',
      '--sp-surface-elevated': 'rgba(255, 252, 246, 0.97)',
      '--sp-surface-subtle': 'rgba(68, 48, 28, 0.05)',
      '--sp-text-main': '#292017',
      '--sp-text-muted': '#766553',
      '--sp-accent': '#c2410c',
      '--sp-accent-soft': 'rgba(194, 65, 12, 0.12)',
      '--sp-accent-fg': '#fffaf5',
      '--sp-border': 'rgba(84, 60, 34, 0.11)',
      '--sp-border-strong': 'rgba(84, 60, 34, 0.22)',
      '--sp-radius-card': '14px',
      '--sp-shadow-card': '0 6px 20px -10px rgba(68, 48, 28, 0.14), 0 1px 2px rgba(68, 48, 28, 0.05)',
    },
  },
  {
    id: 'obsidian-carbon',
    name: 'Obsidian Carbon',
    subtitle: '黑曜极客 · OLED 暗黑',
    description: '高对比纯黑碳纤基底与锐利微边框，呼应专业服务器控制台质感。',
    author: 'Solis-Panel',
    version: '2.0.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#09090b', '#18181b', '#f97316'],
    tags: ['OLED', '极客', '高对比'],
    tokens: {
      '--sp-surface': 'linear-gradient(160deg, #070709 0%, #0d0e12 60%, #13110e 100%)',
      '--sp-surface-card': 'rgba(20, 21, 26, 0.88)',
      '--sp-surface-hover': 'rgba(30, 32, 39, 0.96)',
      '--sp-surface-elevated': 'rgba(16, 17, 21, 0.97)',
      '--sp-surface-subtle': 'rgba(255, 255, 255, 0.045)',
      '--sp-text-main': '#fafafa',
      '--sp-text-muted': '#9ca3af',
      '--sp-accent': '#f97316',
      '--sp-accent-soft': 'rgba(249, 115, 22, 0.16)',
      '--sp-accent-fg': '#09090b',
      '--sp-border': 'rgba(255, 255, 255, 0.085)',
      '--sp-border-strong': 'rgba(249, 115, 22, 0.3)',
      '--sp-radius-card': '12px',
      '--sp-shadow-card': '0 10px 26px -12px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
    },
  },
  {
    id: 'sakura-mist',
    name: 'Sakura Mist',
    subtitle: '樱雾物语 · 柔粉浪漫',
    description: '淡雅樱粉与薰衣草薄雾渐变，圆润通透，推荐搭配「樱花飘落」氛围特效。',
    author: 'Solis-Panel',
    version: '2.0.0',
    source: 'builtin',
    mode: 'light',
    previewColors: ['#fdf2f8', '#ffffff', '#e11d74'],
    tags: ['浅色', '樱花', '柔和'],
    tokens: {
      '--sp-surface': 'linear-gradient(135deg, #fdf2f8 0%, #f5f0ff 50%, #fff1f5 100%)',
      '--sp-surface-card': 'rgba(255, 255, 255, 0.82)',
      '--sp-surface-hover': 'rgba(255, 248, 252, 0.98)',
      '--sp-surface-elevated': 'rgba(255, 252, 254, 0.96)',
      '--sp-surface-subtle': 'rgba(190, 24, 93, 0.05)',
      '--sp-text-main': '#3b0b2e',
      '--sp-text-muted': '#8a5d7c',
      '--sp-accent': '#e11d74',
      '--sp-accent-soft': 'rgba(225, 29, 116, 0.12)',
      '--sp-accent-fg': '#ffffff',
      '--sp-border': 'rgba(225, 29, 116, 0.14)',
      '--sp-border-strong': 'rgba(225, 29, 116, 0.28)',
      '--sp-radius-card': '18px',
      '--sp-shadow-card': '0 8px 24px -10px rgba(190, 24, 93, 0.14), 0 1px 2px rgba(190, 24, 93, 0.04)',
    },
  },
  {
    id: 'emerald-zen',
    name: 'Emerald Zen',
    subtitle: '翡翠秘境 · 森系护眼',
    description: '深邃松林绿基底与翠玉薄荷高亮，低眩光、高舒适度的夜间护眼之选。',
    author: 'Solis-Panel',
    version: '2.0.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#07130f', '#10261e', '#10b981'],
    tags: ['深色', '护眼', '森系'],
    tokens: {
      '--sp-surface': 'radial-gradient(circle at 80% 10%, #113025 0%, #081510 55%, #040b08 100%)',
      '--sp-surface-card': 'rgba(14, 34, 26, 0.78)',
      '--sp-surface-hover': 'rgba(20, 49, 38, 0.92)',
      '--sp-surface-elevated': 'rgba(10, 24, 19, 0.96)',
      '--sp-surface-subtle': 'rgba(52, 211, 153, 0.06)',
      '--sp-text-main': '#dcf7ea',
      '--sp-text-muted': '#81b29d',
      '--sp-accent': '#10b981',
      '--sp-accent-soft': 'rgba(16, 185, 129, 0.16)',
      '--sp-accent-fg': '#04140e',
      '--sp-border': 'rgba(52, 211, 153, 0.16)',
      '--sp-border-strong': 'rgba(52, 211, 153, 0.30)',
      '--sp-radius-card': '15px',
      '--sp-shadow-card': '0 10px 28px -12px rgba(2, 18, 12, 0.7), inset 0 1px 0 rgba(167, 243, 208, 0.07)',
    },
  },
  {
    id: 'cyber-nebula',
    name: 'Cyber Nebula',
    subtitle: '赛博星云 · 霓虹深空',
    description: '深空紫罗兰与电光兰紫霓虹点缀，适合极客桌面与炫酷个人主页。',
    author: 'Solis-Panel',
    version: '2.0.0',
    source: 'builtin',
    mode: 'dark',
    previewColors: ['#0c0818', '#1b1331', '#a855f7'],
    tags: ['深色', '星云', '赛博'],
    tokens: {
      '--sp-surface': 'radial-gradient(circle at 15% 20%, #2a1752 0%, #0e091b 52%, #06040d 100%)',
      '--sp-surface-card': 'rgba(26, 19, 44, 0.76)',
      '--sp-surface-hover': 'rgba(39, 28, 66, 0.90)',
      '--sp-surface-elevated': 'rgba(17, 12, 30, 0.96)',
      '--sp-surface-subtle': 'rgba(192, 132, 252, 0.07)',
      '--sp-text-main': '#f1e9fe',
      '--sp-text-muted': '#a796c6',
      '--sp-accent': '#c084fc',
      '--sp-accent-soft': 'rgba(192, 132, 252, 0.18)',
      '--sp-accent-fg': '#120821',
      '--sp-border': 'rgba(192, 132, 252, 0.18)',
      '--sp-border-strong': 'rgba(192, 132, 252, 0.34)',
      '--sp-radius-card': '16px',
      '--sp-shadow-card': '0 10px 30px -12px rgba(9, 4, 24, 0.75), inset 0 1px 0 rgba(216, 180, 254, 0.09)',
    },
  },
]

const LEGACY_THEME_ID_MAP: Record<string, string> = {
  'cloud-daylight': 'nordic-frost',
  'cf-obsidian': 'obsidian-carbon',
  'sakura-breeze': 'sakura-mist',
  'ocean-deep': 'aurora-glass',
  'emerald-forest': 'emerald-zen',
  'nebula-violet': 'cyber-nebula',
  'graphite-pro': 'obsidian-carbon',
}

export function normalizeThemeId(id?: string): string {
  if (!id) return BUILTIN_THEMES[0].id
  const mapped = LEGACY_THEME_ID_MAP[id] || id
  return BUILTIN_THEMES.some((t) => t.id === mapped) ? mapped : BUILTIN_THEMES[0].id
}

export function normalizeThemeOptions(raw: Partial<ThemeOptions> | null | undefined): ThemeOptions {
  const opts = raw || {}
  const ambientEffect: AmbientEffect =
    opts.ambientEffect === 'aurora' ||
    opts.ambientEffect === 'sakura' ||
    opts.ambientEffect === 'stars' ||
    opts.ambientEffect === 'none'
      ? opts.ambientEffect
      : opts.sakuraEffect
        ? 'sakura'
        : 'aurora'

  const cardStyle: CardStyleMode =
    opts.cardStyle === 'minimal' || opts.cardStyle === 'compact' || opts.cardStyle === 'detailed'
      ? opts.cardStyle
      : opts.compactCards
        ? 'compact'
        : 'detailed'

  const gridCols: 'auto' | 4 | 5 | 6 =
    opts.gridCols === 4 || opts.gridCols === 5 || opts.gridCols === 6 ? opts.gridCols : 'auto'

  return {
    cardStyle,
    gridCols,
    cardRadius: typeof opts.cardRadius === 'number' && Number.isFinite(opts.cardRadius) ? opts.cardRadius : undefined,
    glassBlur: typeof opts.glassBlur === 'number' && Number.isFinite(opts.glassBlur) ? opts.glassBlur : 16,
    ambientEffect,
    wallpaperPreset: typeof opts.wallpaperPreset === 'string' ? opts.wallpaperPreset : '',
    wallpaperDim:
      typeof opts.wallpaperDim === 'number' && Number.isFinite(opts.wallpaperDim) ? opts.wallpaperDim : 35,
    sakuraEffect: ambientEffect === 'sakura',
    compactCards: cardStyle === 'compact',
  }
}

export async function resolveActiveTheme(env: Env, userId?: number | null): Promise<ActiveThemePayload> {
  const userScope = userId ? `user:${userId}` : 'global'

  const [userRow, globalRow] = await Promise.all([
    userScope !== 'global'
      ? env.DB.prepare('SELECT scope, theme_id, options_json FROM theme_config WHERE scope = ?')
          .bind(userScope)
          .first<{ scope: string; theme_id: string; options_json: string }>()
      : Promise.resolve(null),
    env.DB.prepare('SELECT scope, theme_id, options_json FROM theme_config WHERE scope = ?')
      .bind('global')
      .first<{ scope: string; theme_id: string; options_json: string }>(),
  ])

  const row = userRow || globalRow
  const themeId = normalizeThemeId(row?.theme_id)
  const resolvedTheme = BUILTIN_THEMES.find((t) => t.id === themeId) || BUILTIN_THEMES[0]

  let parsedOptions: Partial<ThemeOptions> = {}
  try {
    parsedOptions = JSON.parse(row?.options_json || '{}')
  } catch {
    parsedOptions = {}
  }

  return {
    scope: row?.scope || 'global',
    themeId: resolvedTheme.id,
    themeSource: 'builtin',
    options: normalizeThemeOptions(parsedOptions),
    theme: resolvedTheme,
  }
}

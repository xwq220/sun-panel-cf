import type { AmbientEffect, ThemeManifestItem, ThemeOptions } from '@/types'

const SAKURA_LAYER_ID = 'sp-global-sakura-layer'
const AURORA_LAYER_ID = 'sp-global-aurora-layer'
const STARS_LAYER_ID = 'sp-global-stars-layer'

export interface WallpaperPreset {
  id: string
  name: string
  tag: string
  css: string
}

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  {
    id: '',
    name: '跟随主题默认',
    tag: '推荐',
    css: '',
  },
  {
    id: 'solis-horizon',
    name: '日出地平线',
    tag: '暖金',
    css: 'radial-gradient(ellipse at 50% 105%, rgba(245, 158, 11, 0.36) 0%, rgba(234, 88, 12, 0.16) 28%, transparent 60%), radial-gradient(circle at 15% 15%, rgba(56, 189, 248, 0.16) 0%, transparent 45%), linear-gradient(180deg, #070a12 0%, #111827 55%, #1c1512 100%)',
  },
  {
    id: 'arctic-aurora',
    name: '极北极光幕',
    tag: '深邃',
    css: 'radial-gradient(ellipse at 20% 0%, rgba(16, 185, 129, 0.28) 0%, transparent 50%), radial-gradient(ellipse at 85% 15%, rgba(56, 189, 248, 0.28) 0%, transparent 55%), radial-gradient(ellipse at 50% 100%, rgba(99, 102, 241, 0.22) 0%, transparent 55%), linear-gradient(180deg, #050b14 0%, #091526 100%)',
  },
  {
    id: 'midnight-violet',
    name: '星云幻境',
    tag: '赛博',
    css: 'radial-gradient(circle at 15% 20%, rgba(168, 85, 247, 0.32) 0%, transparent 46%), radial-gradient(circle at 85% 80%, rgba(236, 72, 153, 0.24) 0%, transparent 48%), radial-gradient(circle at 55% 45%, rgba(59, 130, 246, 0.18) 0%, transparent 50%), #070510',
  },
  {
    id: 'alpine-mist',
    name: '雪山晨雾',
    tag: '浅色',
    css: 'radial-gradient(circle at 18% 15%, rgba(147, 197, 253, 0.35) 0%, transparent 45%), radial-gradient(circle at 85% 25%, rgba(196, 181, 253, 0.28) 0%, transparent 45%), linear-gradient(160deg, #f8fafc 0%, #e2e8f0 100%)',
  },
  {
    id: 'peach-cloud',
    name: '桃雾晚霞',
    tag: '柔和',
    css: 'radial-gradient(circle at 20% 15%, rgba(251, 146, 60, 0.26) 0%, transparent 48%), radial-gradient(circle at 80% 75%, rgba(244, 114, 182, 0.28) 0%, transparent 50%), linear-gradient(145deg, #fff5f5 0%, #fdf2f8 50%, #f5f3ff 100%)',
  },
]

let lastAppliedThemeSurface = ''

export function applyThemeTokens(theme: ThemeManifestItem | null) {
  if (!theme?.tokens) return
  const root = document.documentElement
  for (const [key, value] of Object.entries(theme.tokens)) {
    if (key.startsWith('--')) {
      root.style.setProperty(key, value)
    }
  }
  lastAppliedThemeSurface = theme.tokens['--sp-surface'] || ''
  if (theme.mode === 'light') {
    root.classList.remove('dark')
  } else {
    root.classList.add('dark')
  }
}

function clearAmbientLayers() {
  document.getElementById(SAKURA_LAYER_ID)?.remove()
  document.getElementById(AURORA_LAYER_ID)?.remove()
  document.getElementById(STARS_LAYER_ID)?.remove()
}

function mountAmbientEffect(effect: AmbientEffect) {
  if (typeof document === 'undefined' || !document.body) return
  clearAmbientLayers()
  if (effect === 'none') return

  if (effect === 'aurora') {
    const layer = document.createElement('div')
    layer.id = AURORA_LAYER_ID
    layer.className = 'sp-aurora-layer'
    layer.setAttribute('aria-hidden', 'true')

    const orbs = [
      { top: '-12%', left: '8%', size: '44vw', color: 'var(--sp-accent)', delay: '0s' },
      { bottom: '-15%', right: '5%', size: '38vw', color: '#38bdf8', delay: '-6s' },
    ]
    for (const cfg of orbs) {
      const orb = document.createElement('div')
      orb.className = 'sp-aurora-orb'
      orb.style.width = cfg.size
      orb.style.height = cfg.size
      orb.style.background = cfg.color
      orb.style.animationDelay = cfg.delay
      if (cfg.top) orb.style.top = cfg.top
      if (cfg.left) orb.style.left = cfg.left
      if (cfg.bottom) orb.style.bottom = cfg.bottom
      if (cfg.right) orb.style.right = cfg.right
      layer.appendChild(orb)
    }
    document.body.insertBefore(layer, document.body.firstChild)
    return
  }

  if (effect === 'sakura') {
    const layer = document.createElement('div')
    layer.id = SAKURA_LAYER_ID
    layer.className = 'sp-sakura-layer'
    layer.setAttribute('aria-hidden', 'true')

    const count = window.innerWidth <= 768 ? 10 : 18
    for (let i = 0; i < count; i += 1) {
      const petal = document.createElement('span')
      petal.className = 'sp-sakura-petal'
      petal.style.left = `${(i * 100) / count + ((i * 17) % 7)}%`
      petal.style.animationDelay = `${-((i * 1.35) % 10)}s`
      petal.style.animationDuration = `${8 + (i % 5) * 1.8}s`
      const size = 9 + (i % 4) * 3
      petal.style.width = `${size}px`
      petal.style.height = `${Math.round(size * 0.72)}px`
      layer.appendChild(petal)
    }
    document.body.insertBefore(layer, document.body.firstChild)
    return
  }

  if (effect === 'stars') {
    const layer = document.createElement('div')
    layer.id = STARS_LAYER_ID
    layer.className = 'sp-stars-layer'
    layer.setAttribute('aria-hidden', 'true')

    const count = window.innerWidth <= 768 ? 24 : 44
    for (let i = 0; i < count; i += 1) {
      const dot = document.createElement('span')
      dot.className = 'sp-star-dot'
      const sz = 1.5 + (i % 3) * 0.9
      dot.style.width = `${sz}px`
      dot.style.height = `${sz}px`
      dot.style.left = `${(i * 37.3) % 100}%`
      dot.style.top = `${(i * 23.7) % 92}%`
      dot.style.animationDelay = `${-((i * 0.9) % 5)}s`
      dot.style.animationDuration = `${3 + (i % 4) * 1.2}s`
      layer.appendChild(dot)
    }
    document.body.insertBefore(layer, document.body.firstChild)
  }
}

export function applyThemeOptions(options: ThemeOptions | null | undefined) {
  if (typeof document === 'undefined') return
  const opts = options || {}
  const root = document.documentElement

  const blur =
    typeof opts.glassBlur === 'number' && Number.isFinite(opts.glassBlur)
      ? Math.max(0, Math.min(32, opts.glassBlur))
      : 16
  root.style.setProperty('--sp-glass-blur', `${blur}px`)

  if (typeof opts.cardRadius === 'number' && Number.isFinite(opts.cardRadius)) {
    const radius = Math.max(8, Math.min(24, opts.cardRadius))
    root.style.setProperty('--sp-radius-card', `${radius}px`)
  }

  const dim =
    typeof opts.wallpaperDim === 'number' && Number.isFinite(opts.wallpaperDim)
      ? Math.max(0, Math.min(80, opts.wallpaperDim)) / 100
      : 0.35
  root.style.setProperty('--sp-wallpaper-dim', String(dim))

  // Built-in wallpaper preset override (empty string restores theme default surface)
  const preset = WALLPAPER_PRESETS.find((w) => w.id === (opts.wallpaperPreset || ''))
  if (preset && preset.css) {
    root.style.setProperty('--sp-surface', preset.css)
  } else if (lastAppliedThemeSurface) {
    root.style.setProperty('--sp-surface', lastAppliedThemeSurface)
  }

  const effect: AmbientEffect =
    opts.ambientEffect || (opts.sakuraEffect ? 'sakura' : 'none')
  mountAmbientEffect(effect)
}

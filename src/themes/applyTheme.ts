import type { ThemeManifestItem, ThemeOptions } from '@/types'

const SAKURA_LAYER_ID = 'sp-global-sakura-layer'

export function applyThemeTokens(theme: ThemeManifestItem | null) {
  if (!theme?.tokens) return
  const root = document.documentElement
  for (const [key, value] of Object.entries(theme.tokens)) {
    if (key.startsWith('--')) {
      root.style.setProperty(key, value)
    }
  }
  if (theme.mode === 'light') {
    root.classList.remove('dark')
  } else {
    root.classList.add('dark')
  }
}

function setSakuraEffect(enabled: boolean) {
  if (typeof document === 'undefined' || !document.body) return
  const existing = document.getElementById(SAKURA_LAYER_ID)
  if (!enabled) {
    existing?.remove()
    return
  }
  if (existing) return

  const layer = document.createElement('div')
  layer.id = SAKURA_LAYER_ID
  layer.className = 'sp-sakura-layer'
  layer.setAttribute('aria-hidden', 'true')

  const count = window.innerWidth <= 768 ? 10 : 16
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
}

export function applyThemeOptions(options: ThemeOptions | null | undefined) {
  if (typeof document === 'undefined') return
  const opts = options || {}
  const root = document.documentElement

  // 毛玻璃强度
  const blur = typeof opts.glassBlur === 'number' && Number.isFinite(opts.glassBlur)
    ? Math.max(0, Math.min(32, opts.glassBlur))
    : 14
  root.style.setProperty('--sp-glass-blur', `${blur}px`)

  // 紧凑卡片模式
  document.body.classList.toggle('sp-compact-cards', Boolean(opts.compactCards))

  // 樱花飘落动态背景（参考 CF-Server-Monitor Mikus 模式）
  setSakuraEffect(Boolean(opts.sakuraEffect))
}

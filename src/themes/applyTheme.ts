import type { ThemeManifestItem } from '@/types'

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

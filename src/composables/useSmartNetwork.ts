import { ref } from 'vue'

/**
 * Pure client-side Smart Network Detection (Sun-Panel V2 PRO feature).
 * Probes configured LAN URLs (or card LAN URLs) directly from the user's browser
 * using short-timeout no-cors requests. If any local endpoint responds within 1.5s,
 * automatically selects LAN mode; otherwise selects WAN mode.
 */

async function probeSingleUrl(rawUrl: string, timeoutMs = 1500): Promise<boolean> {
  const trimmed = rawUrl.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), timeoutMs)
    try {
      await fetch(parsed.origin, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal,
      })
      return true
    } finally {
      window.clearTimeout(timer)
    }
  } catch {
    return false
  }
}

export function useSmartNetwork() {
  const detecting = ref(false)
  const detectedMode = ref<'lan' | 'wan' | null>(null)

  async function detectNetworkMode(candidateUrls: string[]): Promise<'lan' | 'wan'> {
    const unique = Array.from(
      new Set(candidateUrls.map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u))),
    ).slice(0, 4)

    if (unique.length === 0) {
      detectedMode.value = 'wan'
      return 'wan'
    }

    detecting.value = true
    try {
      const checks = await Promise.all(unique.map((u) => probeSingleUrl(u, 1500)))
      const mode: 'lan' | 'wan' = checks.some(Boolean) ? 'lan' : 'wan'
      detectedMode.value = mode
      return mode
    } finally {
      detecting.value = false
    }
  }

  return {
    detecting,
    detectedMode,
    detectNetworkMode,
  }
}

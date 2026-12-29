import type { Env } from '../env'

/**
 * Unified multi-tier cache adapter for Cloudflare Workers Free Tier.
 * Tier 1: Isolate in-memory LRU-bounded Map
 * Tier 2: Optional Cloudflare KV (env.KV)
 * Tier 3: Cloudflare Cache API (caches.default) - free & persists across isolates in the same colo
 */

interface MemEntry {
  expiresAt: number
  value: unknown
}

const MAX_MEM_ENTRIES = 200
const memCache = new Map<string, MemEntry>()

function setMem(key: string, value: unknown, ttlSeconds: number) {
  if (memCache.size >= MAX_MEM_ENTRIES) {
    const firstKey = memCache.keys().next().value
    if (firstKey !== undefined) memCache.delete(firstKey)
  }
  memCache.set(key, {
    value,
    expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000,
  })
}

function getMem<T>(key: string): T | null {
  const entry = memCache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    memCache.delete(key)
    return null
  }
  return entry.value as T
}

function buildCacheApiRequest(key: string): Request {
  return new Request(`https://solis-panel-cache.internal/${encodeURIComponent(key)}`, { method: 'GET' })
}

export async function cacheGet<T>(env: Env, key: string): Promise<T | null> {
  const mem = getMem<T>(key)
  if (mem !== null) return mem

  if (env.KV) {
    try {
      const kvVal = await env.KV.get<T>(key, 'json')
      if (kvVal !== null) {
        setMem(key, kvVal, 30)
        return kvVal
      }
    } catch {
      // fall through
    }
  }

  const cache = typeof caches !== 'undefined' ? caches.default : null
  if (cache) {
    try {
      const matched = await cache.match(buildCacheApiRequest(key))
      if (matched) {
        const data = (await matched.json()) as T
        setMem(key, data, 30)
        return data
      }
    } catch {
      // fall through
    }
  }

  return null
}

export async function cacheSet(
  env: Env,
  key: string,
  value: unknown,
  ttlSeconds: number,
): Promise<void> {
  const safeTtl = Math.max(10, Math.floor(ttlSeconds))
  setMem(key, value, Math.min(safeTtl, 120))

  if (env.KV) {
    // Cloudflare KV requires expirationTtl >= 60
    await env.KV.put(key, JSON.stringify(value), {
      expirationTtl: Math.max(60, safeTtl),
    }).catch(() => null)
  }

  const cache = typeof caches !== 'undefined' ? caches.default : null
  if (cache) {
    const res = new Response(JSON.stringify(value), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': `public, max-age=${safeTtl}`,
      },
    })
    await cache.put(buildCacheApiRequest(key), res).catch(() => null)
  }
}

export async function cacheDelete(env: Env, key: string): Promise<void> {
  memCache.delete(key)

  if (env.KV) {
    await env.KV.delete(key).catch(() => null)
  }

  const cache = typeof caches !== 'undefined' ? caches.default : null
  if (cache) {
    await cache.delete(buildCacheApiRequest(key)).catch(() => null)
  }
}

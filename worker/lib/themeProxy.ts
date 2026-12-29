import type { Env } from '../env'
import { cacheDelete, cacheGet, cacheSet } from './cache'
import { resolveJwtSecret, verifyJwt } from './crypto'

/**
 * Third-party GitHub theme reverse proxy modeled after huilang-me/CF-Server-Monitor (`src/handlers/frontend.js`).
 * Optimized for Cloudflare Free Tier:
 * - Caches configured external theme URL in CacheAdapter (zero D1 reads on static asset requests!)
 * - Strict GitHub `https://github.com/<owner>/<repo>/tree/<ref>[/subpath]` validation
 * - Cloudflare Cache API caching (immutable for 40-char commit SHA, TTL for branch refs)
 * - Authenticated admin preview via `?theme_url=...` and preview cookie
 * - Emergency built-in fallback via `?builtin=1` and `?clear_preview=1`
 */

export const PREVIEW_COOKIE = 'sp_theme_preview'
export const PREVIEW_AUTH_COOKIE = 'sp_theme_preview_auth'
const EXTERNAL_THEME_URL_CACHE_KEY = 'theme:external:global_url:v1'
const THEME_ASSET_CACHE_TTL_SECONDS = 300
const THEME_COMMIT_CACHE_TTL_SECONDS = 86400 * 7
const IMMUTABLE_ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable'

const RESERVED_STATIC_FILES = new Set([
  '/favicon.ico',
  '/favicon.svg',
  '/favicon-black.svg',
  '/logo.png',
  '/robots.txt',
])

export interface ParsedGitHubTheme {
  themeUrl: string
  owner: string
  repo: string
  ref: string
  rawBase: string
  cacheBase: string
}

export function normalizeGitHubThemeUrl(value: unknown): string {
  const raw = String(value || '').trim()
  if (!raw) return ''

  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.hostname !== 'github.com') return ''
    if (url.username || url.password || url.search || url.hash) return ''

    const parts = url.pathname.split('/').filter(Boolean)
    const ref = parts[3]
    if (
      parts.length < 4 ||
      parts[2] !== 'tree' ||
      !/^[A-Za-z0-9._-]+$/.test(parts[0]) ||
      !/^[A-Za-z0-9._-]+$/.test(parts[1]) ||
      !/^[A-Za-z0-9._-]+$/.test(ref) ||
      parts.some((part) => part === '.' || part === '..' || /[%\\]/.test(part))
    ) {
      return ''
    }

    return `https://github.com/${parts.join('/')}`
  } catch {
    return ''
  }
}

export function parseGitHubThemeUrl(themeUrl: string): ParsedGitHubTheme | null {
  const normalized = normalizeGitHubThemeUrl(themeUrl)
  if (!normalized) return null

  const url = new URL(normalized)
  const parts = url.pathname.split('/').filter(Boolean)
  const owner = parts[0]
  const repo = parts[1]
  const ref = parts[3]
  const subParts = parts.slice(4)
  const encodedPath = [owner, repo, ref, ...subParts]
    .map((p) => encodeURIComponent(p))
    .join('/')

  return {
    themeUrl: normalized,
    owner,
    repo,
    ref,
    rawBase: `https://raw.githubusercontent.com/${encodedPath}`,
    cacheBase: `https://solis-panel-theme-cache.local/${encodedPath}`,
  }
}

function isCommitRef(ref: string): boolean {
  return /^[a-f0-9]{40}$/i.test(ref)
}

function getContentType(path: string): string {
  const clean = String(path || '').split('?')[0].toLowerCase()
  if (clean.endsWith('.html')) return 'text/html; charset=utf-8'
  if (clean.endsWith('.js') || clean.endsWith('.mjs')) return 'application/javascript; charset=utf-8'
  if (clean.endsWith('.css')) return 'text/css; charset=utf-8'
  if (clean.endsWith('.json')) return 'application/json; charset=utf-8'
  if (clean.endsWith('.svg')) return 'image/svg+xml'
  if (clean.endsWith('.png')) return 'image/png'
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg'
  if (clean.endsWith('.webp')) return 'image/webp'
  if (clean.endsWith('.gif')) return 'image/gif'
  if (clean.endsWith('.ico')) return 'image/x-icon'
  if (clean.endsWith('.woff')) return 'font/woff'
  if (clean.endsWith('.woff2')) return 'font/woff2'
  if (clean.endsWith('.ttf')) return 'font/ttf'
  return 'application/octet-stream'
}

export function getCookie(request: Request, name: string): string {
  const cookie = request.headers.get('Cookie') || ''
  for (const part of cookie.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return ''
}

export function buildPreviewCookie(request: Request, themeUrl: string): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${PREVIEW_COOKIE}=${encodeURIComponent(themeUrl)}; Max-Age=${THEME_ASSET_CACHE_TTL_SECONDS}; Path=/; SameSite=Lax${secure}`
}

export function buildClearPreviewCookie(request: Request): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${PREVIEW_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax${secure}`
}

export function buildPreviewAuthCookie(request: Request, token: string): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${PREVIEW_AUTH_COOKIE}=${encodeURIComponent(token)}; Max-Age=600; Path=/; HttpOnly; SameSite=Lax${secure}`
}

export async function isPreviewAdminAuthenticated(request: Request, env: Env): Promise<boolean> {
  const rawToken = getCookie(request, PREVIEW_AUTH_COOKIE)
  if (!rawToken) return false
  try {
    const token = decodeURIComponent(rawToken)
    const secret = await resolveJwtSecret(env)
    const jwt = await verifyJwt(token, secret)
    return Boolean(jwt && jwt.role === 1)
  } catch {
    return false
  }
}

function normalizeAssetPath(pathname: string): string {
  const raw = pathname.slice('/assets/'.length)
  if (!raw) return ''
  try {
    const decoded = decodeURIComponent(raw)
    if (decoded.includes('\\')) return ''
    const parts = decoded.split('/').filter(Boolean)
    if (parts.length === 0 || parts.some((p) => p === '.' || p === '..')) return ''
    return parts.map((p) => encodeURIComponent(p)).join('/')
  } catch {
    return ''
  }
}

async function fetchWithEdgeCache(
  rawUrl: string,
  contentType: string,
  cacheUrl: string,
  ttlSeconds: number,
): Promise<Response> {
  const cacheKey = new Request(cacheUrl, { method: 'GET' })
  const cache = typeof caches !== 'undefined' ? caches.default : null

  if (cache) {
    const cached = await cache.match(cacheKey)
    if (cached) return cached
  }

  const upstream = await fetch(rawUrl, {
    headers: { 'User-Agent': 'Solis-Panel-Theme-Proxy/1.2' },
  })
  if (!upstream.ok) {
    return new Response('Theme file not found', {
      status: upstream.status,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }

  const headers = new Headers({
    'content-type': contentType,
    'cache-control': `public, max-age=${ttlSeconds}`,
    'x-content-type-options': 'nosniff',
  })
  const etag = upstream.headers.get('etag')
  if (etag) headers.set('etag', etag)

  const response = new Response(upstream.body, { status: 200, headers })
  if (cache) {
    await cache.put(cacheKey, response.clone()).catch(() => null)
  }
  return response
}

export async function invalidateExternalThemeCache(env: Env): Promise<void> {
  await cacheDelete(env, EXTERNAL_THEME_URL_CACHE_KEY)
}

export async function getConfiguredExternalThemeUrl(env: Env): Promise<string> {
  const cached = await cacheGet<{ url: string }>(env, EXTERNAL_THEME_URL_CACHE_KEY)
  if (cached !== null) {
    return cached.url
  }

  if (!env.DB) return ''
  const row = await env.DB.prepare(
    `SELECT manifest_url FROM theme_config WHERE scope = 'global' AND theme_source = 'external'`,
  )
    .first<{ manifest_url: string }>()
    .catch(() => null)
  const url = normalizeGitHubThemeUrl(row?.manifest_url)
  await cacheSet(env, EXTERNAL_THEME_URL_CACHE_KEY, { url }, 300)
  return url
}

export async function tryServeExternalTheme(
  request: Request,
  env: Env,
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname

  // Emergency built-in fallback or reserved routes never use external theme proxy
  if (
    url.searchParams.get('builtin') === '1' ||
    RESERVED_STATIC_FILES.has(path) ||
    path.startsWith('/api/') ||
    path.startsWith('/openapi/') ||
    path.startsWith('/mcp') ||
    path.startsWith('/uploads/') ||
    path.startsWith('/custom/') ||
    path === '/login' ||
    path.startsWith('/admin')
  ) {
    return null
  }

  // Explicit preview exit via ?clear_preview=1
  if (url.searchParams.get('clear_preview') === '1') {
    const cleanUrl = new URL(request.url)
    cleanUrl.searchParams.delete('clear_preview')
    cleanUrl.searchParams.delete('theme_url')
    return new Response(null, {
      status: 302,
      headers: {
        location: cleanUrl.pathname + cleanUrl.search,
        'set-cookie': buildClearPreviewCookie(request),
      },
    })
  }

  const queryThemeUrl = normalizeGitHubThemeUrl(url.searchParams.get('theme_url'))
  const cookieRaw = getCookie(request, PREVIEW_COOKIE)
  let cookieThemeUrl = ''
  if (cookieRaw) {
    try {
      cookieThemeUrl = normalizeGitHubThemeUrl(decodeURIComponent(cookieRaw))
    } catch {
      cookieThemeUrl = ''
    }
  }

  const isPreview = Boolean(queryThemeUrl || cookieThemeUrl)
  const configuredThemeUrl = await getConfiguredExternalThemeUrl(env)
  const effectiveThemeUrl = queryThemeUrl || cookieThemeUrl || configuredThemeUrl

  if (!effectiveThemeUrl) return null

  if (isPreview) {
    const allowed = await isPreviewAdminAuthenticated(request, env)
    if (!allowed) {
      return new Response('主题预览需要管理员登录权限，请先登录面板后在主题商店中点击预览。', {
        status: 401,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'set-cookie': buildClearPreviewCookie(request),
        },
      })
    }
  }

  const parsed = parseGitHubThemeUrl(effectiveThemeUrl)
  if (!parsed) return null

  const ttl = isCommitRef(parsed.ref) ? THEME_COMMIT_CACHE_TTL_SECONDS : THEME_ASSET_CACHE_TTL_SECONDS

  // Proxy `/assets/*` belonging to the external theme
  if (request.method === 'GET' && path.startsWith('/assets/')) {
    const assetPath = normalizeAssetPath(path)
    if (!assetPath) return null
    const res = await fetchWithEdgeCache(
      `${parsed.rawBase}/assets/${assetPath}`,
      getContentType(assetPath),
      `${parsed.cacheBase}/assets/${assetPath}`,
      ttl,
    )
    if (!res.ok) return null
    const headers = new Headers(res.headers)
    headers.set('x-sp-theme-proxy', '1')
    headers.set(
      'cache-control',
      isCommitRef(parsed.ref)
        ? IMMUTABLE_ASSET_CACHE_CONTROL
        : `public, max-age=${THEME_ASSET_CACHE_TTL_SECONDS}`,
    )
    return new Response(res.body, { status: res.status, headers })
  }

  // Proxy root/SPA HTML entry
  if (request.method === 'GET' && (path === '/' || !path.includes('.'))) {
    const res = await fetchWithEdgeCache(
      `${parsed.rawBase}/index.html`,
      'text/html; charset=utf-8',
      `${parsed.cacheBase}/index.html`,
      ttl,
    )
    if (!res.ok) return null
    let html = await res.text()
    html = html.replace(/\b(src|href)=(["'])\.?\/?assets\//gi, '$1=$2/assets/')

    const headers = new Headers({
      'content-type': 'text/html; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'x-sp-theme-proxy': '1',
    })
    if (queryThemeUrl) {
      headers.append('set-cookie', buildPreviewCookie(request, queryThemeUrl))
    }
    return new Response(html, { status: 200, headers })
  }

  return null
}

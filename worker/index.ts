import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { AppVariables, Env } from './env'
import { cacheGet, cacheSet } from './lib/cache'
import { ensureDatabaseInitialized } from './lib/dbInit'
import { fetchProbeSnapshot, getEffectiveProbeConfig } from './lib/probeAdapter'
import { ERR, fail, ok } from './lib/response'
import { tryServeExternalTheme } from './lib/themeProxy'
import { mcpRoutes } from './routes/mcp'
import { openApiRoutes } from './routes/openapi'
import {
  CUSTOM_CSS_CACHE_KEY,
  CUSTOM_JS_CACHE_KEY,
  panelRoutes,
  SITE_SETTING_CACHE_KEY,
} from './routes/panel'
import { probeRoutes } from './routes/probe'
import { systemRoutes } from './routes/system'
import { themeRoutes } from './routes/themes'
import { widgetRoutes } from './routes/widgets'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

const app = new Hono<HonoEnv>()

// Global error boundary: never leak stack traces or return naked 500 on malformed requests
app.onError((err, c) => {
  console.error('[Sun-Panel CF Error]', err)
  if (c.req.path.startsWith('/api/') || c.req.path.startsWith('/openapi/')) {
    return fail(c, ERR.INTERNAL_ERROR, '服务器内部错误，请稍后重试')
  }
  return c.text('Internal Server Error', 500)
})

// Tightened CORS: /api/* only allows same-origin or explicitly configured origins; /openapi/* & /mcp allow cross-origin clients
app.use('/api/*', async (c, next) => {
  const origin = c.req.header('Origin')
  if (origin) {
    const reqOrigin = new URL(c.req.url).origin
    const allowedList = (c.env.CORS_ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (origin === reqOrigin || allowedList.includes(origin)) {
      c.header('Access-Control-Allow-Origin', origin)
      c.header('Vary', 'Origin')
      c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, token')
    }
    if (c.req.method === 'OPTIONS') {
      return c.body(null, 204)
    }
  }
  await next()
})
app.use('/openapi/*', cors())
app.use('/mcp', cors())
app.use('/mcp/*', cors())

// Baseline security headers
app.use('*', async (c, next) => {
  await next()
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
})

function isStaticAssetPath(pathname: string): boolean {
  return (
    pathname.startsWith('/assets/') ||
    pathname === '/favicon.ico' ||
    pathname === '/favicon.svg' ||
    pathname === '/favicon-black.svg' ||
    pathname === '/logo.png' ||
    pathname === '/robots.txt'
  )
}

// Versioned zero-CLI D1 auto-migration (skip for static assets to save Worker CPU & D1 reads)
app.use('*', async (c, next) => {
  if (c.env.DB && !isStaticAssetPath(c.req.path)) {
    await ensureDatabaseInitialized(c.env)
  }
  await next()
})

// Health check
app.get('/api/health', (c) =>
  ok(c, {
    status: 'healthy',
    app: c.env.APP_NAME || 'Sun-Panel CF',
    version: c.env.APP_VERSION || '1.2.0-cf',
    runtime: 'cloudflare-workers',
    bindings: {
      d1: Boolean(c.env.DB),
      r2: Boolean(c.env.BUCKET),
      kv: Boolean(c.env.KV),
    },
  }),
)

// Core Sun-Panel API routes
app.route('/api', systemRoutes)
app.route('/api/panel', panelRoutes)
app.route('/api/probe', probeRoutes)
app.route('/api/themes', themeRoutes)
app.route('/api/widgets', widgetRoutes)
app.route('/openapi/v1', openApiRoutes)
app.route('/mcp', mcpRoutes)

// Docker socket compatibility stub
app.post('/api/docker/*', (c) =>
  c.json({
    code: 0,
    msg: 'Cloudflare Workers 边缘环境不支持本地 Docker Socket，请改用 CF-Server-Monitor 探针集成或远程 Agent 代理。',
    data: { list: [], count: 0, supported: false },
  }),
)

// Serve uploaded images/assets from optional Cloudflare R2 bucket with sandbox CSP (prevents SVG XSS)
app.get('/uploads/*', async (c) => {
  if (!c.env.BUCKET) {
    return c.text('R2 storage bucket (BUCKET) is not configured.', 404)
  }
  const key = c.req.path.replace(/^\/+/, '')
  const obj = await c.env.BUCKET.get(key)
  if (!obj) {
    return c.text('Not Found', 404)
  }
  const headers = new Headers()
  obj.writeHttpMetadata(headers)
  headers.set('etag', obj.httpEtag)
  headers.set('cache-control', 'public, max-age=31536000, immutable')
  headers.set('x-content-type-options', 'nosniff')
  headers.set('content-security-policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox")
  return new Response(obj.body, { headers })
})

async function buildCustomAssetBundle(env: Env, type: 'css' | 'js'): Promise<string> {
  const cacheKey = type === 'css' ? CUSTOM_CSS_CACHE_KEY : CUSTOM_JS_CACHE_KEY
  const cached = await cacheGet<{ code: string }>(env, cacheKey)
  if (cached !== null) return cached.code

  const parts: string[] = []
  if (env.DB) {
    const [legacyRow, snippetsRes] = await Promise.all([
      env.DB.prepare('SELECT config_value FROM system_setting WHERE config_name = ?')
        .bind(cacheKey)
        .first<{ config_value: string }>()
        .catch(() => null),
      env.DB.prepare(
        'SELECT name, content FROM custom_snippet WHERE type = ? AND enabled = 1 ORDER BY sort ASC, id ASC',
      )
        .bind(type)
        .all<{ name: string; content: string }>()
        .catch(() => ({ results: [] as Array<{ name: string; content: string }> })),
    ])

    if (legacyRow?.config_value?.trim()) {
      parts.push(legacyRow.config_value)
    }
    for (const snip of snippetsRes.results || []) {
      if (snip.content?.trim()) {
        parts.push(`/* Snippet: ${snip.name.replace(/\*\//g, '')} */\n${snip.content}`)
      }
    }
  }

  const combined = parts.join('\n\n')
  await cacheSet(env, cacheKey, { code: combined }, 120)
  return combined
}

// Serve custom CSS / JS (merged legacy custom code + enabled V2 snippets)
app.get('/custom/index.css', async (c) => {
  const css = await buildCustomAssetBundle(c.env, 'css')
  return new Response(css, {
    headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-cache' },
  })
})

app.get('/custom/index.js', async (c) => {
  const js = await buildCustomAssetBundle(c.env, 'js')
  return new Response(js, {
    headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-cache' },
  })
})

async function getCachedSiteMeta(env: Env): Promise<{ title: string; faviconUrl: string }> {
  const cached = await cacheGet<{ title: string; faviconUrl: string }>(env, SITE_SETTING_CACHE_KEY)
  if (cached) return cached

  let title = env.APP_NAME || 'Sun-Panel CF'
  let faviconUrl = '/favicon.ico'
  if (env.DB) {
    const row = await env.DB.prepare('SELECT config_value FROM system_setting WHERE config_name = ?')
      .bind('global_site_setting')
      .first<{ config_value: string }>()
      .catch(() => null)
    if (row?.config_value) {
      try {
        const parsed = JSON.parse(row.config_value) as { title?: string; faviconUrl?: string }
        if (parsed.title?.trim()) title = parsed.title.trim()
        if (parsed.faviconUrl?.trim()) faviconUrl = parsed.faviconUrl.trim()
      } catch {
        // ignore malformed json
      }
    }
  }

  const meta = { title, faviconUrl }
  await cacheSet(env, SITE_SETTING_CACHE_KEY, meta, 300)
  return meta
}

// External GitHub Theme Reverse Proxy -> Fallback to Built-in Vue SPA (with dynamic HTMLRewriter title/favicon)
app.all('*', async (c) => {
  const proxied = await tryServeExternalTheme(c.req.raw, c.env)
  if (proxied) return proxied

  const assetRes = await c.env.ASSETS.fetch(c.req.raw)
  const contentType = assetRes.headers.get('content-type') || ''
  if (assetRes.ok && contentType.includes('text/html') && typeof HTMLRewriter !== 'undefined') {
    const meta = await getCachedSiteMeta(c.env)
    return new HTMLRewriter()
      .on('title', {
        element(el) {
          el.setInnerContent(meta.title)
        },
      })
      .on('link[rel="icon"]', {
        element(el) {
          el.setAttribute('href', meta.faviconUrl)
        },
      })
      .transform(assetRes)
  }
  return assetRes
})

export default {
  fetch: app.fetch,
  // Optional Cron Trigger (every 5 minutes) to keep CF-Server-Monitor probe cache warm when configured
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        if (!env.DB) return
        await ensureDatabaseInitialized(env)
        const cfg = await getEffectiveProbeConfig(env)
        if (!cfg.enabled || !cfg.baseUrl) return
        await fetchProbeSnapshot(env, true)
      })(),
    )
  },
}

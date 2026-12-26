import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { AppVariables, Env } from './env'
import { fetchProbeSnapshot } from './lib/probeAdapter'
import { ok } from './lib/response'
import { openApiRoutes } from './routes/openapi'
import { panelRoutes } from './routes/panel'
import { probeRoutes } from './routes/probe'
import { systemRoutes } from './routes/system'
import { themeRoutes } from './routes/themes'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

const app = new Hono<HonoEnv>()

app.use('/api/*', cors())
app.use('/openapi/*', cors())

// Health check
app.get('/api/health', (c) =>
  ok(c, {
    status: 'healthy',
    app: c.env.APP_NAME || 'Sun-Panel CF',
    version: c.env.APP_VERSION || '1.0.0-cf',
    runtime: 'cloudflare-workers',
  }),
)

// Core Sun-Panel API routes
app.route('/api', systemRoutes)
app.route('/api/panel', panelRoutes)
app.route('/api/probe', probeRoutes)
app.route('/api/themes', themeRoutes)
app.route('/openapi/v1', openApiRoutes)

// Docker socket compatibility stub (intentionally dropped on Cloudflare Workers)
app.post('/api/docker/*', (c) =>
  c.json({
    code: 0,
    msg: 'Local Docker socket control is unavailable on Cloudflare Workers. Use CF-Server-Monitor probe integration instead.',
    data: { list: [], count: 0, supported: false },
  }),
)

// Serve uploaded images/assets from Cloudflare R2
app.get('/uploads/*', async (c) => {
  const key = c.req.path.replace(/^\/+/, '')
  const obj = await c.env.BUCKET.get(key)
  if (!obj) {
    return c.text('Not Found', 404)
  }
  const headers = new Headers()
  obj.writeHttpMetadata(headers)
  headers.set('etag', obj.httpEtag)
  headers.set('cache-control', 'public, max-age=31536000, immutable')
  return new Response(obj.body, { headers })
})

// Serve custom CSS / JS from Cloudflare KV
app.get('/custom/index.css', async (c) => {
  const css = (await c.env.KV.get('custom:index.css')) || ''
  return new Response(css, {
    headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-cache' },
  })
})

app.get('/custom/index.js', async (c) => {
  const js = (await c.env.KV.get('custom:index.js')) || ''
  return new Response(js, {
    headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-cache' },
  })
})

// Fallback to Cloudflare Workers Static Assets (Vue SPA)
app.all('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw)
})

export default {
  fetch: app.fetch,
  // Optional Cron Trigger (every 5 minutes) to keep CF-Server-Monitor probe cache warm
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(fetchProbeSnapshot(env, true))
  },
}

import { Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import { cacheGet, cacheSet } from '../lib/cache'
import { isSafeExternalUrl } from '../lib/crypto'
import { ERR, fail, ok, readJson } from '../lib/response'
import { allowPublicMode, requireAuth } from '../middleware/auth'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

export const widgetRoutes = new Hono<HonoEnv>()

const WMO_LABELS: Record<number, { label: string; icon: string }> = {
  0: { label: '晴朗', icon: 'sun' },
  1: { label: '大部晴朗', icon: 'sun' },
  2: { label: '局部多云', icon: 'cloud-sun' },
  3: { label: '阴天', icon: 'cloud' },
  45: { label: '有雾', icon: 'cloud-fog' },
  48: { label: '雾凇', icon: 'cloud-fog' },
  51: { label: '毛毛雨', icon: 'cloud-drizzle' },
  53: { label: '小雨', icon: 'cloud-drizzle' },
  55: { label: '中雨', icon: 'cloud-rain' },
  61: { label: '小雨', icon: 'cloud-rain' },
  63: { label: '中雨', icon: 'cloud-rain' },
  65: { label: '大雨', icon: 'cloud-rain' },
  71: { label: '小雪', icon: 'snowflake' },
  73: { label: '中雪', icon: 'snowflake' },
  75: { label: '大雪', icon: 'snowflake' },
  80: { label: '阵雨', icon: 'cloud-rain' },
  95: { label: '雷阵雨', icon: 'cloud-lightning' },
}

// --- Free Keyless Weather Widget (Open-Meteo + 15-min edge cache) ---
widgetRoutes.get('/weather', allowPublicMode, async (c) => {
  const city = (c.req.query('city') || 'Shanghai').trim().slice(0, 60)
  const cacheKey = `widget:weather:v1:${city.toLowerCase()}`
  const cached = await cacheGet<Record<string, unknown>>(c.env, cacheKey)
  if (cached) return ok(c, { ...cached, cached: true })

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=zh&format=json`,
      { signal: AbortSignal.timeout(5000) },
    )
    if (!geoRes.ok) return fail(c, ERR.INTERNAL_ERROR, '地理编码服务暂不可用')
    const geoJson = (await geoRes.json()) as {
      results?: Array<{ name: string; country?: string; latitude: number; longitude: number }>
    }
    const loc = geoJson.results?.[0]
    if (!loc) return fail(c, ERR.NOT_FOUND, `未找到城市：${city}`)

    const weatherRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=auto`,
      { signal: AbortSignal.timeout(5000) },
    )
    if (!weatherRes.ok) return fail(c, ERR.INTERNAL_ERROR, '天气服务暂不可用')
    const wJson = (await weatherRes.json()) as {
      current?: {
        temperature_2m?: number
        relative_humidity_2m?: number
        apparent_temperature?: number
        weather_code?: number
        wind_speed_10m?: number
      }
    }
    const cur = wJson.current || {}
    const code = Number(cur.weather_code ?? 0)
    const meta = WMO_LABELS[code] || { label: '多云', icon: 'cloud' }

    const payload = {
      city: loc.name,
      country: loc.country || '',
      temperature: Math.round(Number(cur.temperature_2m ?? 0)),
      apparentTemperature: Math.round(Number(cur.apparent_temperature ?? 0)),
      humidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
      windSpeed: Math.round(Number(cur.wind_speed_10m ?? 0)),
      weatherCode: code,
      condition: meta.label,
      icon: meta.icon,
      updatedAt: Date.now(),
      cached: false,
    }

    await cacheSet(c.env, cacheKey, payload, 900)
    return ok(c, payload)
  } catch {
    return fail(c, ERR.INTERNAL_ERROR, '获取天气数据失败')
  }
})

// --- Sticky Notes Widget (persisted per user in module_config) ---
widgetRoutes.get('/notes', allowPublicMode, async (c) => {
  const u = c.get('user')!
  const row = await c.env.DB.prepare(
    'SELECT value_json FROM module_config WHERE user_id = ? AND name = ?',
  )
    .bind(u.id, 'widget_notes')
    .first<{ value_json: string }>()

  if (!row) return ok(c, { content: '', updatedAt: 0 })
  try {
    return ok(c, JSON.parse(row.value_json))
  } catch {
    return ok(c, { content: '', updatedAt: 0 })
  }
})

widgetRoutes.post('/notes', requireAuth, async (c) => {
  const u = c.get('user')!
  const body = await readJson<{ content?: string }>(c)
  const payload = { content: String(body.content || '').slice(0, 8000), updatedAt: Date.now() }

  await c.env.DB.prepare(
    `INSERT INTO module_config (user_id, name, value_json, updated_at)
     VALUES (?, 'widget_notes', ?, unixepoch())
     ON CONFLICT(user_id, name) DO UPDATE SET value_json = excluded.value_json, updated_at = unixepoch()`,
  )
    .bind(u.id, JSON.stringify(payload))
    .run()

  return ok(c, payload)
})

// --- Public Card Reachability / Link Health Check (Free-tier bounded <= 15 URLs/call) ---
widgetRoutes.post('/checkUrls', requireAuth, async (c) => {
  const body = await readJson<{ urls?: string[] }>(c)
  const rawUrls = Array.isArray(body.urls) ? body.urls : []
  const safeUrls = rawUrls
    .map((u) => String(u || '').trim())
    .filter((u) => isSafeExternalUrl(u))
    .slice(0, 15)

  const results = await Promise.all(
    safeUrls.map(async (url) => {
      const start = Date.now()
      try {
        const res = await fetch(url, {
          method: 'HEAD',
          redirect: 'follow',
          signal: AbortSignal.timeout(4000),
          headers: { 'User-Agent': 'Sun-Panel-CF-HealthCheck/1.2' },
        })
        return {
          url,
          ok: res.status >= 200 && res.status < 405,
          status: res.status,
          latencyMs: Date.now() - start,
        }
      } catch {
        return { url, ok: false, status: 0, latencyMs: Date.now() - start }
      }
    }),
  )

  return ok(c, { results })
})

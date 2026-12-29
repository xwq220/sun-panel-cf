import type { Env } from '../env'
import { cacheDelete, cacheGet, cacheSet } from './cache'
import { isSafeExternalUrl } from './crypto'

/**
 * Adapter for huilang-me/CF-Server-Monitor.
 * Matches its actual REST API documented in API.md:
 *   - GET /api/config
 *   - GET /api/servers
 *   - GET /api/server?id=<uuid>
 *   - GET /api/history/all?id=<uuid>&hours=<0.167|0.5|1|6|12|24|48|96|168>
 * Uses unified CacheAdapter (Memory + optional KV + Cloudflare Cache API)
 * so Cron pre-warming works reliably even without KV bound.
 */

export interface ProbeConfig {
  enabled: boolean
  baseUrl: string
  hasAppPassword: boolean
  hasBearerToken: boolean
  cacheTtlSeconds: number
}

export interface CfsmServer {
  id: string
  name: string
  region?: string
  group?: string
  cpu?: number
  ram_total?: number
  ram_used?: number
  swap_total?: number
  swap_used?: number
  disk_total?: number
  disk_used?: number
  load_avg?: string
  net_in_speed?: number
  net_out_speed?: number
  net_rx?: number
  net_tx?: number
  net_rx_monthly?: number
  net_tx_monthly?: number
  os?: string
  arch?: string
  kernel_version?: string
  cpu_info?: string
  cpu_cores?: number
  tcp_conn?: number
  udp_conn?: number
  processes?: number
  ping_ct?: number | false | null
  ping_cu?: number | false | null
  ping_cm?: number | false | null
  ping_bd?: number | false | null
  loss_ct?: number | false | null
  loss_cu?: number | false | null
  loss_cm?: number | false | null
  loss_bd?: number | false | null
  boot_time?: string | number
  last_updated?: number
  online?: boolean
  [key: string]: unknown
}

export interface ProbeSnapshot {
  configured: boolean
  reachable: boolean
  source: 'cf-server-monitor'
  baseUrl: string
  cached: boolean
  fetchedAt: number
  error?: string
  summary: {
    total: number
    online: number
    offline: number
    avgCpu: number
    avgRamPercent: number
  }
  servers: CfsmServer[]
}

const PROBE_CACHE_KEY = 'probe:cfsm:snapshot:v2'
const DB_SETTING_KEY = 'cfsm_probe_config'

interface StoredProbeSetting {
  enabled?: boolean
  baseUrl?: string
  appPassword?: string
  bearerToken?: string
}

export async function getEffectiveProbeConfig(
  env: Env,
): Promise<ProbeConfig & { appPassword: string; bearerToken: string }> {
  let dbCfg: StoredProbeSetting = {}
  try {
    const row = await env.DB.prepare('SELECT config_value FROM system_setting WHERE config_name = ?')
      .bind(DB_SETTING_KEY)
      .first<{ config_value: string }>()
    if (row?.config_value) {
      dbCfg = JSON.parse(row.config_value) as StoredProbeSetting
    }
  } catch {
    // ignore missing or malformed setting
  }

  const baseUrl = (dbCfg.baseUrl || env.CFSM_BASE_URL || '').trim().replace(/\/+$/, '')
  const appPassword = (dbCfg.appPassword || env.CFSM_APP_PASSWORD || '').trim()
  const bearerToken = (dbCfg.bearerToken || env.CFSM_BEARER_TOKEN || '').trim()
  const enabled = dbCfg.enabled ?? baseUrl.length > 0
  const cacheTtlSeconds = Math.max(15, Number(env.PROBE_CACHE_TTL_SECONDS || 60))

  return {
    enabled: Boolean(enabled && baseUrl),
    baseUrl,
    appPassword,
    bearerToken,
    hasAppPassword: appPassword.length > 0,
    hasBearerToken: bearerToken.length > 0,
    cacheTtlSeconds,
  }
}

export async function saveProbeConfig(env: Env, patch: StoredProbeSetting): Promise<void> {
  const current = await getEffectiveProbeConfig(env)
  const nextUrl = (patch.baseUrl ?? current.baseUrl).trim().replace(/\/+$/, '')
  if (nextUrl && !isSafeExternalUrl(nextUrl)) {
    throw new Error('探针地址格式无效，仅允许公网 http:// 或 https:// 地址')
  }

  const merged: StoredProbeSetting = {
    enabled: patch.enabled ?? current.enabled,
    baseUrl: nextUrl,
    appPassword: patch.appPassword === undefined ? current.appPassword : patch.appPassword.trim(),
    bearerToken: patch.bearerToken === undefined ? current.bearerToken : patch.bearerToken.trim(),
  }

  await env.DB.prepare(
    `INSERT INTO system_setting (config_name, config_value, updated_at)
     VALUES (?, ?, unixepoch())
     ON CONFLICT(config_name) DO UPDATE SET config_value = excluded.config_value, updated_at = unixepoch()`,
  )
    .bind(DB_SETTING_KEY, JSON.stringify(merged))
    .run()

  await cacheDelete(env, PROBE_CACHE_KEY)
}

function buildHeaders(cfg: { appPassword: string; bearerToken: string }): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'Sun-Panel-CF-Probe-Adapter/1.2',
  }
  if (cfg.appPassword) {
    headers['X-App-Password'] = cfg.appPassword
  }
  if (cfg.bearerToken) {
    headers['Authorization'] = `Bearer ${cfg.bearerToken}`
  }
  return headers
}

function normalizeServer(raw: Record<string, unknown>): CfsmServer {
  const lastUpdated = Number(raw.last_updated || raw.timestamp || 0)
  const isOnline =
    typeof raw.online === 'boolean'
      ? raw.online
      : lastUpdated > 0 && Date.now() - lastUpdated < 3 * 60 * 1000
  return {
    ...(raw as CfsmServer),
    id: String(raw.id || ''),
    name: String(raw.name || raw.hostname || raw.id || 'Server'),
    cpu: Number(raw.cpu ?? 0),
    ram_total: Number(raw.ram_total ?? 0),
    ram_used: Number(raw.ram_used ?? 0),
    disk_total: Number(raw.disk_total ?? 0),
    disk_used: Number(raw.disk_used ?? 0),
    net_in_speed: Number(raw.net_in_speed ?? 0),
    net_out_speed: Number(raw.net_out_speed ?? 0),
    last_updated: lastUpdated,
    online: isOnline,
  }
}

function computeSummary(servers: CfsmServer[]) {
  const total = servers.length
  let online = 0
  let cpuSum = 0
  let ramPctSum = 0
  let ramCount = 0

  for (const s of servers) {
    if (s.online) online++
    cpuSum += Number(s.cpu || 0)
    if (s.ram_total && s.ram_total > 0) {
      ramPctSum += ((s.ram_used || 0) / s.ram_total) * 100
      ramCount++
    }
  }

  return {
    total,
    online,
    offline: total - online,
    avgCpu: total > 0 ? Math.round((cpuSum / total) * 10) / 10 : 0,
    avgRamPercent: ramCount > 0 ? Math.round((ramPctSum / ramCount) * 10) / 10 : 0,
  }
}

export async function fetchProbeSnapshot(env: Env, forceRefresh = false): Promise<ProbeSnapshot> {
  const cfg = await getEffectiveProbeConfig(env)
  if (!cfg.enabled || !cfg.baseUrl || !isSafeExternalUrl(cfg.baseUrl)) {
    return {
      configured: false,
      reachable: false,
      source: 'cf-server-monitor',
      baseUrl: '',
      cached: false,
      fetchedAt: Date.now(),
      summary: { total: 0, online: 0, offline: 0, avgCpu: 0, avgRamPercent: 0 },
      servers: [],
    }
  }

  if (!forceRefresh) {
    const cached = await cacheGet<ProbeSnapshot>(env, PROBE_CACHE_KEY)
    if (cached && cached.baseUrl === cfg.baseUrl) {
      return { ...cached, cached: true }
    }
  }

  try {
    const res = await fetch(`${cfg.baseUrl}/api/servers`, {
      headers: buildHeaders(cfg),
      signal: AbortSignal.timeout(8000),
    })

    if (!res.ok) {
      return {
        configured: true,
        reachable: false,
        source: 'cf-server-monitor',
        baseUrl: cfg.baseUrl,
        cached: false,
        fetchedAt: Date.now(),
        error: `Upstream CF-Server-Monitor responded with HTTP ${res.status}`,
        summary: { total: 0, online: 0, offline: 0, avgCpu: 0, avgRamPercent: 0 },
        servers: [],
      }
    }

    const payload = (await res.json()) as unknown
    const rawList: unknown[] = Array.isArray(payload)
      ? payload
      : Array.isArray((payload as { servers?: unknown[] })?.servers)
        ? (payload as { servers: unknown[] }).servers
        : []

    const servers = rawList
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeServer)

    const snapshot: ProbeSnapshot = {
      configured: true,
      reachable: true,
      source: 'cf-server-monitor',
      baseUrl: cfg.baseUrl,
      cached: false,
      fetchedAt: Date.now(),
      summary: computeSummary(servers),
      servers,
    }

    await cacheSet(env, PROBE_CACHE_KEY, snapshot, Math.max(60, cfg.cacheTtlSeconds))
    return snapshot
  } catch (err) {
    return {
      configured: true,
      reachable: false,
      source: 'cf-server-monitor',
      baseUrl: cfg.baseUrl,
      cached: false,
      fetchedAt: Date.now(),
      error: err instanceof Error ? err.message : 'Failed to connect to CF-Server-Monitor',
      summary: { total: 0, online: 0, offline: 0, avgCpu: 0, avgRamPercent: 0 },
      servers: [],
    }
  }
}

export async function fetchProbeServerDetail(env: Env, serverId: string) {
  const cfg = await getEffectiveProbeConfig(env)
  if (!cfg.enabled || !cfg.baseUrl || !isSafeExternalUrl(cfg.baseUrl)) {
    return { ok: false as const, error: 'CF-Server-Monitor is not configured' }
  }
  const url = `${cfg.baseUrl}/api/server?id=${encodeURIComponent(serverId)}`
  const res = await fetch(url, {
    headers: buildHeaders(cfg),
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) {
    return { ok: false as const, error: `Upstream HTTP ${res.status}` }
  }
  const data = await res.json()
  return { ok: true as const, data }
}

export async function fetchProbeServerHistory(env: Env, serverId: string, hours = '24') {
  const allowedHours = new Set(['0.167', '0.5', '1', '6', '12', '24', '48', '96', '168'])
  const safeHours = allowedHours.has(hours) ? hours : '24'
  const cfg = await getEffectiveProbeConfig(env)
  if (!cfg.enabled || !cfg.baseUrl || !isSafeExternalUrl(cfg.baseUrl)) {
    return { ok: false as const, error: 'CF-Server-Monitor is not configured' }
  }
  const url = `${cfg.baseUrl}/api/history/all?id=${encodeURIComponent(serverId)}&hours=${safeHours}`
  const res = await fetch(url, {
    headers: buildHeaders(cfg),
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) {
    return { ok: false as const, error: `Upstream HTTP ${res.status}` }
  }
  const data = await res.json()
  return { ok: true as const, data }
}

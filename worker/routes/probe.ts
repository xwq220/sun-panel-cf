import { Hono } from 'hono'
import type { AppVariables, Env } from '../env'
import {
  fetchProbeServerDetail,
  fetchProbeServerHistory,
  fetchProbeSnapshot,
  getEffectiveProbeConfig,
  saveProbeConfig,
} from '../lib/probeAdapter'
import { ERR, fail, ok, readJson } from '../lib/response'
import { allowPublicMode, requireAdmin, requireAuth } from '../middleware/auth'

type HonoEnv = { Bindings: Env; Variables: AppVariables }

export const probeRoutes = new Hono<HonoEnv>()

// Public/Guest & User: get cached CF-Server-Monitor server snapshot
probeRoutes.get('/servers', allowPublicMode, async (c) => {
  const force = c.req.query('refresh') === '1'
  const snapshot = await fetchProbeSnapshot(c.env, force)
  return ok(c, snapshot)
})

probeRoutes.get('/server/:id', allowPublicMode, async (c) => {
  const id = c.req.param('id')
  const result = await fetchProbeServerDetail(c.env, id)
  if (!result.ok) {
    return fail(c, ERR.NOT_FOUND, result.error)
  }
  return ok(c, result.data)
})

probeRoutes.get('/history/:id', allowPublicMode, async (c) => {
  const id = c.req.param('id')
  const hours = c.req.query('hours') || '24'
  const result = await fetchProbeServerHistory(c.env, id, hours)
  if (!result.ok) {
    return fail(c, ERR.NOT_FOUND, result.error)
  }
  return ok(c, result.data)
})

// Admin: inspect and update CF-Server-Monitor connection settings
probeRoutes.get('/config', requireAuth, requireAdmin, async (c) => {
  const cfg = await getEffectiveProbeConfig(c.env)
  return ok(c, {
    enabled: cfg.enabled,
    baseUrl: cfg.baseUrl,
    hasAppPassword: cfg.hasAppPassword,
    hasBearerToken: cfg.hasBearerToken,
    cacheTtlSeconds: cfg.cacheTtlSeconds,
  })
})

probeRoutes.post('/config', requireAuth, requireAdmin, async (c) => {
  const body = await readJson<{
    enabled?: boolean
    baseUrl?: string
    appPassword?: string
    bearerToken?: string
  }>(c)

  try {
    await saveProbeConfig(c.env, {
      enabled: body.enabled,
      baseUrl: body.baseUrl,
      appPassword: body.appPassword,
      bearerToken: body.bearerToken,
    })
  } catch (e) {
    return fail(c, ERR.PARAM_ERROR, e instanceof Error ? e.message : '探针配置无效')
  }

  const snapshot = await fetchProbeSnapshot(c.env, true)
  return ok(c, {
    saved: true,
    configured: snapshot.configured,
    reachable: snapshot.reachable,
    error: snapshot.error,
    serverCount: snapshot.summary.total,
  })
})

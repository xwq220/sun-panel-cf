export interface Env {
  DB: D1Database
  BUCKET?: R2Bucket
  KV?: KVNamespace
  ASSETS: Fetcher

  // Public vars from wrangler.jsonc
  APP_NAME: string
  APP_VERSION: string
  PUBLIC_MODE_ENABLED?: string
  THEME_STORE_URL?: string
  PROBE_CACHE_TTL_SECONDS?: string
  THEME_CACHE_TTL_SECONDS?: string
  CORS_ALLOWED_ORIGINS?: string

  // Secrets / Dashboard Vars (configure in Cloudflare Dashboard Variables & Secrets or .dev.vars)
  JWT_SECRET?: string
  ADMIN_USERNAME?: string
  ADMIN_PASSWORD?: string
  TURNSTILE_SECRET_KEY?: string
  CFSM_BASE_URL?: string
  CFSM_APP_PASSWORD?: string
  CFSM_BEARER_TOKEN?: string
}

export interface AuthUser {
  id: number
  username: string
  name: string
  headImage: string
  status: number
  role: number // 1 = admin, 2 = regular
  mail: string
  tokenVersion: number
  isDefaultPassword?: boolean
}

export type VisitMode = 0 | 1 // 0 = login, 1 = public/guest

export interface AppVariables {
  user: AuthUser | null
  visitMode: VisitMode
  token: string | null
}

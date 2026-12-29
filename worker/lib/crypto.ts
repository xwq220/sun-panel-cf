import type { Env } from '../env'

/**
 * Workers-compatible cryptography utilities (zero native C bindings).
 * Designed to stay well within Cloudflare Workers Free Tier 10ms CPU limit.
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const PBKDF2_ITERATIONS = 10_000
const PBKDF2_KEY_BYTES = 32
const AUTO_JWT_SECRET_KEY = 'auto_jwt_secret'

let cachedAutoJwtSecret: string | null = null

function bytesToHex(bytes: Uint8Array): string {
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim()
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? encoder.encode(input) : input
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlDecode(str: string): Uint8Array {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/')
  while (base64.length % 4 !== 0) base64 += '='
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

export function randomToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return bytesToHex(bytes)
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input))
  return bytesToHex(new Uint8Array(digest))
}

/**
 * Hashes a password using PBKDF2-SHA256 via Web Crypto API.
 * Format matches CF-Server-Monitor: `pbkdf2_sha256$<iterations>$<saltHex>$<hashHex>`
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    PBKDF2_KEY_BYTES * 8,
  )
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`
}

/**
 * Verifies a plaintext password against a stored PBKDF2-SHA256 hash.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!stored) return false
  if (stored.startsWith('pbkdf2_sha256$')) {
    const parts = stored.split('$')
    if (parts.length !== 4) return false
    const iterations = Number(parts[1])
    const salt = hexToBytes(parts[2])
    const expectedHex = parts[3]
    if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 200_000) {
      return false
    }
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      'PBKDF2',
      false,
      ['deriveBits'],
    )
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      key,
      expectedHex.length * 4,
    )
    return timingSafeEqual(bytesToHex(new Uint8Array(bits)), expectedHex)
  }
  return false
}

export interface JwtPayload {
  sub: number
  username: string
  role: number
  ver?: number
  iat: number
  exp: number
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const normalized = secret.length >= 16 ? secret : secret.padEnd(32, 'x')
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(normalized),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

export async function signJwt(
  payload: Omit<JwtPayload, 'iat' | 'exp'>,
  secret: string,
  ttlSeconds = 60 * 60 * 24 * 7,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const fullPayload: JwtPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
  }
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload))
  const data = `${headerB64}.${payloadB64}`
  const key = await importHmacKey(secret)
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(data))
  return `${data}.${base64UrlEncode(new Uint8Array(sig))}`
}

export async function verifyJwt(token: string, secret: string): Promise<JwtPayload | null> {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [headerB64, payloadB64, sigB64] = parts
  try {
    const key = await importHmacKey(secret)
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlDecode(sigB64),
      encoder.encode(`${headerB64}.${payloadB64}`),
    )
    if (!valid) return null
    const payload = JSON.parse(decoder.decode(base64UrlDecode(payloadB64))) as JwtPayload
    const now = Math.floor(Date.now() / 1000)
    if (typeof payload.exp !== 'number' || payload.exp < now) return null
    return payload
  } catch {
    return null
  }
}

/**
 * Resolves the JWT signing secret securely:
 * 1. Explicit `env.JWT_SECRET` (highest priority)
 * 2. Auto-generated cryptographically strong random secret persisted in D1 `system_setting`
 * Eliminates the insecure public hardcoded fallback for zero-CLI deployments.
 */
export async function resolveJwtSecret(env: Env): Promise<string> {
  const configured = env.JWT_SECRET?.trim()
  if (configured && configured.length >= 16) return configured
  if (cachedAutoJwtSecret) return cachedAutoJwtSecret

  if (env.DB) {
    const existing = await env.DB.prepare('SELECT config_value FROM system_setting WHERE config_name = ?')
      .bind(AUTO_JWT_SECRET_KEY)
      .first<{ config_value: string }>()
      .catch(() => null)

    if (existing?.config_value && existing.config_value.length >= 32) {
      cachedAutoJwtSecret = existing.config_value
      return cachedAutoJwtSecret
    }

    const generated = randomToken(32)
    await env.DB.prepare(
      `INSERT OR IGNORE INTO system_setting (config_name, config_value, updated_at)
       VALUES (?, ?, unixepoch())`,
    )
      .bind(AUTO_JWT_SECRET_KEY, generated)
      .run()
      .catch(() => null)

    // Re-read to converge concurrent cold starts
    const persisted = await env.DB.prepare('SELECT config_value FROM system_setting WHERE config_name = ?')
      .bind(AUTO_JWT_SECRET_KEY)
      .first<{ config_value: string }>()
      .catch(() => null)

    cachedAutoJwtSecret = persisted?.config_value || generated
    return cachedAutoJwtSecret
  }

  // Fallback only if DB binding is completely absent
  cachedAutoJwtSecret = randomToken(32)
  return cachedAutoJwtSecret
}

/**
 * Validates external URLs for server-side fetches (probe, theme store, weather, RSS).
 * Blocks non-HTTP(S) schemes, loopback, link-local, and cloud metadata endpoints.
 */
export function isSafeExternalUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim())
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('127.') ||
      host.startsWith('169.254.') ||
      host.startsWith('fe80:')
    ) {
      return false
    }
    return true
  } catch {
    return false
  }
}

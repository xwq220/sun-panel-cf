import type { Context } from 'hono'

export const ERR = {
  SUCCESS: 0,
  NOT_LOGGED_IN: 1000,
  TOKEN_EXPIRED: 1001,
  CAPTCHA_ERROR: 1002,
  BAD_CREDENTIALS: 1003,
  ACCOUNT_DISABLED: 1004,
  NO_PERMISSION: 1005,
  ACCOUNT_EXISTS: 1006,
  OLD_PASSWORD_ERROR: 1007,
  RATE_LIMITED: 1008,
  DATABASE_ERROR: 1200,
  KEEP_AT_LEAST_ONE: 1201,
  NOT_FOUND: 1202,
  UPLOAD_FAILED: 1300,
  UNSUPPORTED_FORMAT: 1301,
  PARAM_ERROR: 1400,
  INTERNAL_ERROR: 1500,
} as const

export function ok<T = unknown>(c: Context, data?: T, msg = 'OK') {
  const body: Record<string, unknown> = { code: 0, msg }
  if (data !== undefined) {
    body.data = data
  }
  return c.json(body, 200)
}

export function okList<T = unknown>(c: Context, list: T[], count?: number) {
  return c.json(
    {
      code: 0,
      msg: 'OK',
      data: { list, count: count ?? list.length },
    },
    200,
  )
}

export function fail(c: Context, code: number, msg: string, data?: unknown) {
  const body: Record<string, unknown> = { code, msg }
  if (data !== undefined) {
    body.data = data
  }
  return c.json(body, 200)
}

export async function readJson<T extends Record<string, unknown>>(c: Context): Promise<Partial<T>> {
  try {
    const parsed = await c.req.json()
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Partial<T>
    }
    return {}
  } catch {
    return {}
  }
}

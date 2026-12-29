export interface ApiResponse<T = unknown> {
  code: number
  msg: string
  data: T
}

const TOKEN_KEY = 'solis_panel_token'
const LEGACY_TOKEN_KEY = 'sp_cf_token'

export function getStoredToken(): string {
  return localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_KEY) || ''
}

export function setStoredToken(token: string) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
    localStorage.removeItem(LEGACY_TOKEN_KEY)
  } else {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(LEGACY_TOKEN_KEY)
  }
}

async function request<T>(
  url: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; isFormData?: boolean } = {},
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {}
  const token = getStoredToken()
  if (token) {
    headers.token = token
  }

  let fetchBody: BodyInit | undefined
  if (options.isFormData && options.body instanceof FormData) {
    fetchBody = options.body
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    fetchBody = JSON.stringify(options.body)
  }

  const res = await fetch(url, {
    method: options.method || 'POST',
    headers,
    body: fetchBody,
  })

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`)
  }

  const json = (await res.json()) as ApiResponse<T>
  if (json.code !== 0) {
    // Automatically clear stale local token when backend reports expired/invalid session
    if (json.code === 1001 && token) {
      setStoredToken('')
    }
    const err = new Error(json.msg || `API Error ${json.code}`) as Error & { code?: number }
    err.code = json.code
    throw err
  }
  return json
}

export const api = {
  get: <T>(url: string) => request<T>(url, { method: 'GET' }),
  post: <T>(url: string, body?: unknown) => request<T>(url, { method: 'POST', body: body ?? {} }),
  upload: <T>(url: string, formData: FormData) =>
    request<T>(url, { method: 'POST', body: formData, isFormData: true }),
}

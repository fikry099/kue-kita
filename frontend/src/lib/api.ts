import type { User } from '@/features/tenant/types'

export const currency = (value: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value)

export function appUser(): User | null {
  const value = localStorage.getItem('bakeagent_user')
  return value ? JSON.parse(value) : null
}

export function persistAuth(token: string, user: User, tenantSlug: string): void {
  localStorage.setItem('bakeagent_token', token)
  localStorage.setItem('bakeagent_user', JSON.stringify({ ...user, tenant_slug: tenantSlug }))
}

function currentTenantSlug(): string | undefined {
  const pathname = window.location.pathname
  const tenantSlug = pathname.match(/^\/t\/([^/]+)/)?.[1]
  if (tenantSlug) return tenantSlug
  return pathname.replace(/\/+$/, '') === '/3d' ? 'kue-kita' : undefined
}

export function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('bakeagent_token')
  const tenantSlug = currentTenantSlug()
  const user = appUser()
  return token && user?.tenant_slug === tenantSlug
    ? { Authorization: 'Bearer ' + token, Accept: 'application/json', 'Content-Type': 'application/json' }
    : { Accept: 'application/json', 'Content-Type': 'application/json' }
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const tenantSlug = currentTenantSlug()
  const tenantPath = tenantSlug && path.startsWith('/api/')
    ? '/api/tenants/' + encodeURIComponent(tenantSlug) + '/' + path.slice(5)
    : path
  const headers = new Headers(options?.headers)
  headers.set('Accept', 'application/json')
  const response = await fetch(tenantPath, { ...options, headers })
  const body = await response.text()
  let data: unknown = null

  if (body.trim()) {
    try {
      data = JSON.parse(body)
    } catch {
      throw new Error(`Server mengirim respons yang bukan JSON (HTTP ${response.status}).`)
    }
  }

  if (!response.ok) {
    const message = data && typeof data === 'object' && 'message' in data && typeof data.message === 'string'
      ? data.message
      : `Permintaan gagal (HTTP ${response.status}).`
    throw new Error(message)
  }

  if (!body.trim()) {
    throw new Error(`Server mengirim respons kosong (HTTP ${response.status}).`)
  }

  return data as T
}

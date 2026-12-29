import type { TenantConfig, TenantData } from '@/features/tenant/types'
import { api, authHeaders } from '@/lib/api'

export async function fetchTenantConfig(slug: string): Promise<{ tenant: TenantData; config: TenantConfig }> {
  const response = await fetch(`/api/tenants/${encodeURIComponent(slug)}/config`)
  const data = await response.json() as { tenant: TenantData; config: TenantConfig; message?: string }
  if (!response.ok) throw new Error(data.message || 'Toko tidak ditemukan.')
  return {
    ...data,
    config: {
      ...data.config,
      pos_theme: {
        header_color: data.config.pos_theme?.header_color ?? '#292524',
        accent_color: data.config.pos_theme?.accent_color ?? '#f59e0b',
      },
      dashboard_theme: {
        header_color: data.config.dashboard_theme?.header_color ?? '#ffffff',
        sidebar_color: data.config.dashboard_theme?.sidebar_color ?? '#ffffff',
        accent_color: data.config.dashboard_theme?.accent_color ?? '#1c1917',
        brand_name: data.config.dashboard_theme?.brand_name ?? '',
        sidebar_subtitle: data.config.dashboard_theme?.sidebar_subtitle ?? 'Workspace toko',
        header_label: data.config.dashboard_theme?.header_label ?? 'Dashboard Toko',
        overview_title: data.config.dashboard_theme?.overview_title ?? 'Ringkasan toko',
      },
    },
  }
}

export async function uploadTenantLogo(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Pilih gambar berformat JPG, PNG, atau WEBP.')
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Ukuran logo maksimal 2 MB.')
  }

  const formData = new FormData()
  formData.append('logo', file)
  const headers = new Headers(authHeaders())
  headers.delete('Content-Type')
  const result = await api<{ logo_url: string }>('/api/owner/logo', {
    method: 'POST',
    headers,
    body: formData,
  })

  return result.logo_url
}

export async function uploadProductImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Pilih gambar berformat JPG, PNG, atau WEBP.')
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran foto produk maksimal 5 MB.')
  }

  const formData = new FormData()
  formData.append('image', file)
  const headers = new Headers(authHeaders())
  headers.delete('Content-Type')
  const result = await api<{ image_url: string }>('/api/owner/product-image', {
    method: 'POST',
    headers,
    body: formData,
  })

  return result.image_url
}

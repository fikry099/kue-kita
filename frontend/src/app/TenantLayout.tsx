import { useCallback, useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom'
import { Header } from '@/components/Header'
import { TenantContext, useTenant } from '@/features/tenant/TenantContext'
import { fetchTenantConfig } from '@/features/tenant/api'
import type { TenantConfig, TenantData, User } from '@/features/tenant/types'
import { appUser } from '@/lib/api'
import { showErrorAlert } from '@/lib/alerts'

export function RoleRoute({ roles, children }: { roles: User['role'][]; children: ReactElement }) {
  const { tenant } = useTenant()
  const user = appUser()
  const token = localStorage.getItem('bakeagent_token')
  if (!user || !token || user.tenant_slug !== tenant.slug) return <Navigate to={`/t/${tenant.slug}/login`} replace />
  if (!roles.includes(user.role)) return <Navigate to={`/t/${tenant.slug}`} replace />
  return children
}

export function FeatureRoute({ feature, children }: { feature: keyof TenantConfig['feature_flags']; children: ReactElement }) {
  const { tenant, config } = useTenant()
  return config.feature_flags[feature] ? children : <Navigate to={`/t/${tenant.slug}`} replace />
}

export function TenantLayout({ fallbackSlug = '' }: { fallbackSlug?: string } = {}) {
  const { slug = fallbackSlug } = useParams()
  const location = useLocation()
  const [tenantData, setTenantData] = useState<{ tenant: TenantData; config: TenantConfig } | null>(null)
  const [error, setError] = useState('')

  const reloadConfig = useCallback(async () => {
    setTenantData(await fetchTenantConfig(slug))
  }, [slug])

  useEffect(() => {
    setTenantData(null)
    setError('')
    void reloadConfig().catch((reason) => {
      const message = reason instanceof Error ? reason.message : 'Konfigurasi toko gagal dimuat.'
      setError(message)
      void showErrorAlert(message)
    })
  }, [reloadConfig])

  if (error) return <main className="grid min-h-screen place-items-center px-5"><div className="rounded-2xl bg-red-50 p-6 text-red-700">Toko belum dapat dimuat. Muat ulang halaman untuk mencoba kembali.</div></main>
  if (!tenantData) return <main className="grid min-h-screen place-items-center text-stone-500">Memuat toko...</main>

  return (
    <TenantContext.Provider key={slug} value={{ ...tenantData, reloadConfig }}>
      {!location.pathname.endsWith('/dashboard') && <Header />}
      <Outlet />
    </TenantContext.Provider>
  )
}

import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useTenant } from '@/features/tenant/TenantContext'
import { api, appUser, authHeaders } from '@/lib/api'
import { contrastTextColor } from '@/lib/color'
import { showErrorAlert, showSuccessAlert } from '@/lib/alerts'

export function Header() {
  const { tenant, config } = useTenant()
  const user = appUser()?.tenant_slug === tenant.slug ? appUser() : null
  const currentPath = useLocation().pathname
  const navigate = useNavigate()
  const base = `/t/${tenant.slug}`

  const logout = async () => {
    let logoutError = ''
    if (user) {
      try {
        await api('/api/auth/logout', { method: 'POST', headers: authHeaders() })
      } catch (reason) {
        logoutError = reason instanceof Error ? reason.message : 'Server gagal mencatat proses logout.'
      }
    }
    localStorage.removeItem('bakeagent_token')
    localStorage.removeItem('bakeagent_user')
    if (logoutError) await showErrorAlert(`Sesi di perangkat ini sudah diakhiri, tetapi proses logout server gagal: ${logoutError}`)
    else await showSuccessAlert('Anda berhasil keluar.')
    navigate(base)
  }

  return (
    <header data-current-path={currentPath} className="sticky top-0 z-40 border-b border-stone-200 bg-white/95 backdrop-blur">
      <div className="mx-auto grid max-w-7xl grid-cols-2 items-center gap-x-4 gap-y-3 px-5 py-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <NavLink to={base} className="flex min-w-0 items-center gap-3 justify-self-start">
          {config.landing_page.logo_url
            ? <img src={config.landing_page.logo_url} alt="" className="h-10 w-10 shrink-0 rounded-2xl object-cover" />
            : <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-lg font-black" style={{ backgroundColor: config.landing_page.primary_color, color: contrastTextColor(config.landing_page.primary_color) }}>
                {config.landing_page.brand_name.slice(0, 1).toUpperCase()}
              </div>}
          <div className="min-w-0">
            <p className="truncate font-bold leading-none text-stone-900">{config.landing_page.brand_name}</p>
            <p className="mt-1 text-xs text-stone-500">Bakery OS</p>
          </div>
        </NavLink>
        <nav aria-label="Navigasi toko" className="order-3 col-span-2 flex flex-wrap items-center justify-center gap-1 rounded-2xl bg-stone-50 p-1 text-sm font-semibold lg:order-none lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:bg-transparent lg:p-0">
          <NavLink
            to={`${base}/catalog`}
            className={({ isActive }) => `rounded-xl px-4 py-2 transition-colors ${isActive ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:bg-white/70 hover:text-stone-900'}`}
            style={({ isActive }) => isActive ? { boxShadow: `inset 0 -2px 0 ${config.landing_page.primary_color}` } : undefined}
          >
            Katalog
          </NavLink>
          {config.feature_flags.cake_3d_viewer && (
            <NavLink
              to={`${base}/custom`}
              className={({ isActive }) => `rounded-xl px-4 py-2 transition-colors ${isActive ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:bg-white/70 hover:text-stone-900'}`}
              style={({ isActive }) => isActive ? { boxShadow: `inset 0 -2px 0 ${config.landing_page.primary_color}` } : undefined}
            >
              Custom 3D
            </NavLink>
          )}
          {config.feature_flags.pos_cashier && user?.role === 'kasir' && (
            <NavLink
              to={`${base}/pos`}
              className={({ isActive }) => `rounded-xl px-4 py-2 transition-colors ${isActive ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:bg-white/70 hover:text-stone-900'}`}
              style={({ isActive }) => isActive ? { boxShadow: `inset 0 -2px 0 ${config.landing_page.primary_color}` } : undefined}
            >
              Kasir
            </NavLink>
          )}
          {user?.role === 'owner' && (
            <NavLink
              to={`${base}/dashboard`}
              className={({ isActive }) => `rounded-xl px-4 py-2 transition-colors ${isActive ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:bg-white/70 hover:text-stone-900'}`}
              style={({ isActive }) => isActive ? { boxShadow: `inset 0 -2px 0 ${config.landing_page.primary_color}` } : undefined}
            >
              Dashboard
            </NavLink>
          )}
        </nav>
        <div className="flex items-center justify-self-end">
          {user ? (
            <button
              onClick={logout}
              className="rounded-xl border border-stone-200 px-4 py-2 text-sm font-semibold text-stone-600 transition hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900"
            >
              Keluar
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <NavLink to="/register-store" className="hidden rounded-xl px-3 py-2 text-sm font-semibold text-stone-600 transition hover:bg-stone-50 hover:text-stone-900 sm:inline-flex">
                Daftarkan Toko
              </NavLink>
              <NavLink to={`${base}/login`} className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-700">
                Masuk
              </NavLink>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

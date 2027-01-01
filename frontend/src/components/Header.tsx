import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useTenant } from '@/features/tenant/TenantContext'
import { api, appUser, authHeaders } from '@/lib/api'
import { contrastTextColor } from '@/lib/color'
import { showErrorAlert, showSuccessAlert } from '@/lib/alerts'

export function Header() {
  const { tenant, config } = useTenant()
  const [isScrolled, setIsScrolled] = useState(false)
  const user = appUser()?.tenant_slug === tenant.slug ? appUser() : null
  const currentPath = useLocation().pathname
  const navigate = useNavigate()
  const base = `/t/${tenant.slug}`
  const custom3dPath = tenant.slug === 'kue-kita' ? '/3d' : `${base}/custom`
  const isCustom3dPage = currentPath === '/3d' || currentPath.endsWith('/custom')
  const isCompact = isScrolled && !isCustom3dPage
  const shellSurface = isCustom3dPage ? '' : 'border-b border-stone-200 bg-white/95'

  useEffect(() => {
    const updateScrollState = () => {
      setIsScrolled((previous) => window.scrollY > (previous ? 12 : 24))
    }

    updateScrollState()
    window.addEventListener('scroll', updateScrollState, { passive: true })
    return () => window.removeEventListener('scroll', updateScrollState)
  }, [])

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
    <header
      data-current-path={currentPath}
      className={`sticky top-0 z-40 transition-all duration-300 motion-reduce:transition-none ${isCompact ? 'px-3 pt-2 sm:px-5' : ''} ${isCustom3dPage ? 'border-b border-stone-200 bg-white/95 backdrop-blur' : ''}`}
    >
      <div className={`mx-auto grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 transition-all duration-300 motion-reduce:transition-none lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] ${isCompact ? 'max-w-4xl gap-y-1.5 rounded-full border border-stone-200/80 bg-white/95 px-4 py-1.5 shadow-lg shadow-stone-900/10 backdrop-blur' : `max-w-7xl gap-y-3 px-4 py-3 backdrop-blur sm:px-6 xl:max-w-[1440px] ${shellSurface}`}`}>
        <NavLink to={base} className="flex min-w-0 items-center gap-3 justify-self-start">
          {config.landing_page.logo_url
            ? <img src={config.landing_page.logo_url} alt="" className={`shrink-0 rounded-2xl object-cover transition-all duration-300 ${isCompact ? 'h-8 w-8' : 'h-10 w-10'}`} />
            : <div className={`grid shrink-0 place-items-center rounded-2xl text-lg font-black transition-all duration-300 ${isCompact ? 'h-8 w-8' : 'h-10 w-10'}`} style={{ backgroundColor: config.landing_page.primary_color, color: contrastTextColor(config.landing_page.primary_color) }}>
                {config.landing_page.brand_name.slice(0, 1).toUpperCase()}
              </div>}
          <div className="min-w-0">
            <p className="truncate font-bold leading-none text-stone-900">{config.landing_page.brand_name}</p>
            <p className={`mt-1 text-xs text-stone-500 transition-all duration-300 ${isCompact ? 'hidden' : ''}`}>Bakery OS</p>
          </div>
        </NavLink>
        <nav aria-label="Navigasi toko" className="order-3 col-span-2 flex flex-wrap items-center justify-center gap-1 rounded-2xl bg-stone-50 p-1 text-sm font-semibold lg:order-none lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:bg-transparent lg:p-0">
          <NavLink
            to={`${base}/catalog`}
            className={({ isActive }) => `rounded-xl transition-colors ${isCompact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2'} ${isActive ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:bg-white/70 hover:text-stone-900'}`}
            style={({ isActive }) => isActive ? { boxShadow: `inset 0 -2px 0 ${config.landing_page.primary_color}` } : undefined}
          >
            Katalog
          </NavLink>
          {config.feature_flags.cake_3d_viewer && (
            <NavLink
              to={custom3dPath}
              className={({ isActive }) => `rounded-xl transition-colors ${isCompact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2'} ${isActive ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:bg-white/70 hover:text-stone-900'}`}
              style={({ isActive }) => isActive ? { boxShadow: `inset 0 -2px 0 ${config.landing_page.primary_color}` } : undefined}
            >
              Custom 3D
            </NavLink>
          )}
          {config.feature_flags.pos_cashier && user?.role === 'kasir' && (
            <NavLink
              to={`${base}/pos`}
              className={({ isActive }) => `rounded-xl transition-colors ${isCompact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2'} ${isActive ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:bg-white/70 hover:text-stone-900'}`}
              style={({ isActive }) => isActive ? { boxShadow: `inset 0 -2px 0 ${config.landing_page.primary_color}` } : undefined}
            >
              Kasir
            </NavLink>
          )}
          {user?.role === 'owner' && (
            <NavLink
              to={`${base}/dashboard`}
              className={({ isActive }) => `rounded-xl transition-colors ${isCompact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2'} ${isActive ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:bg-white/70 hover:text-stone-900'}`}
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
            className={`rounded-xl border border-stone-200 font-semibold text-stone-600 transition hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900 ${isCompact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'}`}
            >
              Keluar
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <NavLink to="/register-store" className={`hidden rounded-xl font-semibold text-stone-600 transition hover:bg-stone-50 hover:text-stone-900 sm:inline-flex ${isCompact ? 'px-3 py-1.5 text-xs' : 'px-3 py-2 text-sm'}`}>
                Daftarkan Toko
              </NavLink>
              <NavLink to={`${base}/login`} className={`rounded-xl bg-stone-900 font-semibold text-white transition hover:bg-stone-700 ${isCompact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'}`}>
                Masuk
              </NavLink>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

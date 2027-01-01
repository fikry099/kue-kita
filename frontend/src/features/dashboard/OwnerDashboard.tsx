import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Box,
  CakeSlice,
  ChartColumnIncreasing,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  ReceiptText,
  Settings,
  Store,
  TriangleExclamationPoint,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { PendingApprovalsPanel } from '@/features/approvals/PendingApprovalsPanel'
import { OwnerCakeViewerPanel } from '@/features/dashboard/OwnerCakeViewerPanel'
import { ProductManagementPanel } from '@/features/dashboard/ProductManagementPanel'
import { SetupWizard } from '@/features/dashboard/SetupWizard'
import { WorkspaceAccessCard } from '@/features/dashboard/WorkspaceAccessCard'
import { uploadTenantLogo } from '@/features/tenant/api'
import { useTenant } from '@/features/tenant/TenantContext'
import type { TenantConfig } from '@/features/tenant/types'
import { api, appUser, authHeaders, currency } from '@/lib/api'
import { showErrorAlert, showSuccessAlert } from '@/lib/alerts'

const compactRupiah = (amount: number) => {
  const value = Math.max(0, Math.round(amount))
  if (value >= 1_000_000_000) return `Rp${(value / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`
  if (value >= 1_000_000) return `Rp${(value / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`
  if (value >= 1_000) return `Rp${(value / 1_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} rb`
  return `Rp${value.toLocaleString('id-ID')}`
}

export function OwnerPage() {
  const { tenant, config } = useTenant()
  const navigate = useNavigate()
  const dashboardTheme = config.dashboard_theme
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState<'overview' | 'forecast' | 'products' | 'orders' | 'critical' | 'settings' | 'viewer3d'>('overview')

  useEffect(() => {
    if (!tenant.is_setup_completed) return

    api<any>('/api/owner/overview', { headers: authHeaders() })
      .then(setData)
      .catch((reason) => {
        const message = reason instanceof Error ? reason.message : 'Dashboard gagal dimuat.'
        setError(message)
        void showErrorAlert(message)
      })
  }, [tenant.slug, tenant.is_setup_completed])

  const user = appUser()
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
    navigate(`/t/${tenant.slug}`)
  }
  const sidebarItems: Array<{ key: typeof activeTab; icon: LucideIcon; label: string }> = [
    { key: 'overview', icon: LayoutDashboard, label: 'Ringkasan' },
    { key: 'products', icon: CakeSlice, label: 'Produk' },
    { key: 'critical', icon: TriangleExclamationPoint, label: 'Approval Aksi Kritis' },
  ]
  const activeFeatureItems: Array<{ key: string; icon: LucideIcon; label: string; action: () => void }> = []
  if (config.feature_flags.stock_forecast) {
    activeFeatureItems.push({ key: 'forecast', icon: ChartColumnIncreasing, label: 'Prediksi Produksi', action: () => setActiveTab('forecast') })
  }
  if (config.feature_flags.custom_orders) {
    activeFeatureItems.push({ key: 'custom-orders', icon: ClipboardList, label: 'Pesanan Pending', action: () => setActiveTab('orders') })
  }
  if (config.feature_flags.cake_3d_viewer) {
    activeFeatureItems.push({ key: 'cake-3d', icon: Box, label: 'Viewer Kue 3D', action: () => setActiveTab('viewer3d') })
  }
  if (config.feature_flags.whatsapp_webhook) {
    activeFeatureItems.push({ key: 'whatsapp', icon: MessageCircle, label: 'WhatsApp Agent', action: () => setActiveTab('settings') })
  }

  const pageTitle = {
    overview: dashboardTheme.overview_title || 'Ringkasan toko',
    forecast: 'Prediksi Produksi',
    products: 'Manajemen Produk',
    settings: 'Pengaturan',
    orders: 'Pesanan Pending',
    critical: 'Approval Aksi Kritis',
    viewer3d: 'Viewer Kue 3D',
  }[activeTab]
  const dashboardBrandName = dashboardTheme.brand_name || config.landing_page.brand_name || tenant.brand_name
  const forecastItems = (Array.isArray(data?.forecast) ? data.forecast : [])
    .slice()
    .sort((left: any, right: any) => (Number(right.recommended_production) || 0) - (Number(left.recommended_production) || 0))
    .slice(0, 5)
  const maxForecast = Math.max(1, ...forecastItems.flatMap((item: any) => [
    Number(item.expected_tomorrow) || 0,
    Number(item.recommended_production) || 0,
  ]))
  const ingredientCount = Array.isArray(data?.ingredients) ? data.ingredients.length : 0
  const lowStockCount = Math.min(ingredientCount, Math.max(0, Number(data?.summary?.low_stock_ingredients) || 0))
  const nearExpiryCount = Math.min(ingredientCount, Math.max(0, Number(data?.summary?.near_expiry_ingredients) || 0))
  const salesTrend = Array.isArray(data?.sales_trend) ? data.sales_trend : []
  const hasSalesData = salesTrend.some((point: any) => (Number(point.revenue) || 0) > 0 || (Number(point.items) || 0) > 0)
  const chartWidth = 760
  const chartHeight = 280
  const chartLeft = 76
  const chartRight = 20
  const chartTop = 18
  const chartBottom = 44
  const plotWidth = chartWidth - chartLeft - chartRight
  const plotHeight = chartHeight - chartTop - chartBottom
  const salesMaximum = Math.max(1, ...salesTrend.map((point: any) => Number(point.revenue) || 0))
  const chartPoints = salesTrend.map((point: any, index: number) => ({
    x: salesTrend.length > 1 ? chartLeft + (index / (salesTrend.length - 1)) * plotWidth : chartLeft + plotWidth / 2,
    y: chartTop + plotHeight - ((Number(point.revenue) || 0) / salesMaximum) * plotHeight,
    date: point.date,
    revenue: Number(point.revenue) || 0,
    items: Number(point.items) || 0,
  }))
  const linePoints = chartPoints.map((point: { x: number; y: number }) => `${point.x},${point.y}`).join(' ')
  const areaPoints = chartPoints.length > 0
    ? `${chartPoints[0].x},${chartTop + plotHeight} ${linePoints} ${chartPoints[chartPoints.length - 1].x},${chartTop + plotHeight}`
    : ''
  const chartGradientId = `revenue-area-${tenant.slug}`

  if (!tenant.is_setup_completed) return <SetupWizard />

  return (
    <main className="min-h-screen bg-[#f7f8fa] text-stone-900 lg:flex">
      <aside style={{ backgroundColor: dashboardTheme.sidebar_color }} className="border-b border-stone-200 bg-white px-4 pt-6 pb-4 lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:border-b-0 lg:border-r lg:px-3 lg:pt-7 lg:pb-5">
        <div className="flex items-center gap-3 px-2">
          {config.landing_page.logo_url
            ? <img src={config.landing_page.logo_url} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
            : <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-black text-white" style={{ backgroundColor: dashboardTheme.accent_color }}>
                {dashboardBrandName.slice(0, 1).toUpperCase()}
              </div>}
          <div className="min-w-0">
            <p className="truncate text-sm font-black text-stone-950">{dashboardBrandName}</p>
            <p className="text-xs text-stone-400">{dashboardTheme.sidebar_subtitle}</p>
          </div>
        </div>

        <nav className="mt-6 grid grid-cols-2 gap-1 lg:block lg:space-y-1">
          {sidebarItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setActiveTab(item.key)}
              style={{ backgroundColor: activeTab === item.key ? dashboardTheme.accent_color : undefined }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-bold transition ${activeTab === item.key ? 'bg-stone-950 text-white shadow-sm' : 'text-stone-600 hover:bg-stone-100'}`}
            >
              <item.icon className="shrink-0" size={18} strokeWidth={2.4} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        {activeFeatureItems.length > 0 && (
          <nav className="mt-1 grid grid-cols-2 gap-1 lg:block lg:space-y-1">
            {activeFeatureItems.map((item) => {
              const isSelected =
                (item.key === 'forecast' && activeTab === 'forecast')
                || (item.key === 'custom-orders' && activeTab === 'orders')
                || (item.key === 'cake-3d' && activeTab === 'viewer3d')
                || (item.key === 'whatsapp' && activeTab === 'settings')

              return (
                <button
                  key={item.key}
                  onClick={item.action}
                  style={{ backgroundColor: isSelected ? dashboardTheme.accent_color : undefined }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-bold transition ${isSelected ? 'text-white shadow-sm' : 'text-stone-600 hover:bg-stone-100'}`}
                >
                  <item.icon className="shrink-0" size={18} strokeWidth={2.4} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </nav>
        )}

        <button
          onClick={() => setActiveTab('settings')}
          style={{ backgroundColor: activeTab === 'settings' ? dashboardTheme.accent_color : undefined }}
          className={`mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-bold transition ${activeTab === 'settings' ? 'bg-stone-950 text-white shadow-sm' : 'text-stone-600 hover:bg-stone-100'}`}
        >
          <Settings className="shrink-0" size={18} strokeWidth={2.4} aria-hidden="true" />
          <span>Pengaturan</span>
        </button>

        <div className="mt-5 border-t border-stone-200 pt-4 lg:absolute lg:bottom-5 lg:left-3 lg:right-3">
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            {user?.avatar_url
              ? <img src={user.avatar_url} alt="" className="h-9 w-9 rounded-full" />
              : <div className="grid h-9 w-9 place-items-center rounded-full bg-amber-100 text-sm font-black text-amber-700">{user?.name?.slice(0, 1).toUpperCase() || 'O'}</div>}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-stone-900">{user?.name || 'Owner'}</p>
              <p className="truncate text-xs text-stone-400">{user?.email || 'Owner toko'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="mt-2 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-bold text-stone-600 transition hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="shrink-0" size={18} strokeWidth={2.4} aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      <section className="min-w-0 flex-1">
        <header style={{ backgroundColor: dashboardTheme.header_color }} className="sticky top-0 z-20 border-b border-stone-200 bg-white/95 px-5 py-4 backdrop-blur lg:px-8">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-stone-400">{dashboardTheme.header_label}</p>
              <h1 className="mt-1 text-xl font-black text-stone-950">{pageTitle}</h1>
            </div>
          </div>
        </header>

        <div className="px-5 pt-3 pb-6 lg:px-8 lg:pt-4 lg:pb-7">
          {error && <p className="mb-5 rounded-xl bg-stone-100 p-4 text-stone-700">Data dashboard belum tersedia. Muat ulang halaman untuk mencoba kembali.</p>}
          {!data && !error && <div className="grid min-h-72 place-items-center text-stone-500">Memuat dashboard...</div>}
          {activeTab === 'settings' && data && <TenantSettingsPanel />}
          {activeTab === 'products' && data && <ProductManagementPanel key={tenant.slug} />}
          {activeTab === 'orders' && data && <PendingApprovalsPanel mode="orders" />}
          {activeTab === 'critical' && data && <PendingApprovalsPanel mode="critical" />}
          {activeTab === 'viewer3d' && data && <OwnerCakeViewerPanel />}
          {activeTab === 'overview' && data && <>
            <section aria-label="Ringkasan toko">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  {
                    label: 'Pendapatan Hari Ini',
                    value: currency(Number(data.summary.today_revenue)),
                    icon: ReceiptText,
                    iconStyle: 'bg-amber-100 text-amber-700',
                    valueStyle: 'text-amber-700',
                  },
                  {
                    label: 'Item Terjual',
                    value: `${data.summary.today_items_sold} pcs`,
                    icon: CakeSlice,
                    iconStyle: 'bg-green-100 text-green-700',
                    valueStyle: 'text-green-700',
                  },
                  {
                    label: 'Bahan Stok Rendah',
                    value: `${data.summary.low_stock_ingredients} bahan`,
                    icon: TriangleExclamationPoint,
                    iconStyle: 'bg-red-100 text-red-700',
                    valueStyle: 'text-red-700',
                  },
                  {
                    label: 'Dekat Kedaluwarsa',
                    value: `${data.summary.near_expiry_ingredients} bahan`,
                    icon: ClipboardList,
                    iconStyle: 'bg-violet-100 text-violet-700',
                    valueStyle: 'text-violet-700',
                  },
                ].map((item) => (
                  <article key={item.label} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-stone-500">{item.label}</p>
                      <span className={`grid h-10 w-10 place-items-center rounded-2xl ${item.iconStyle}`}>
                        <item.icon size={19} strokeWidth={2.2} aria-hidden="true" />
                      </span>
                    </div>
                    <p className={`mt-5 text-2xl font-black ${item.valueStyle}`}>{item.value}</p>
                  </article>
                ))}
              </div>

              <section className="mt-6 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-amber-600">Performa penjualan</p>
                    <h2 id="revenue-trend-title" className="mt-1 text-xl font-black text-stone-900">Tren Pendapatan 7 Hari</h2>
                  </div>
                  <span className="rounded-full bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-600">Harian</span>
                </div>
                <svg
                  className="mt-4 h-64 w-full overflow-visible"
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  role="img"
                  aria-labelledby="revenue-trend-title"
                >
                  <defs>
                    <linearGradient id={chartGradientId} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[0, 0.5, 1].map((fraction) => {
                    const y = chartTop + plotHeight * (1 - fraction)
                    return (
                      <g key={fraction}>
                        <line x1={chartLeft} x2={chartWidth - chartRight} y1={y} y2={y} stroke="#e7e5e4" strokeDasharray="4 5" />
                        <text x={chartLeft - 10} y={y + 4} textAnchor="end" fill="#78716c" fontSize="11">
                          {hasSalesData ? compactRupiah(salesMaximum * fraction) : '—'}
                        </text>
                      </g>
                    )
                  })}
                  {hasSalesData && chartPoints.length > 1 && <polygon points={areaPoints} fill={`url(#${chartGradientId})`} />}
                  {hasSalesData && chartPoints.length > 1 && (
                    <polyline points={linePoints} fill="none" stroke="#d97706" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
                  )}
                  {chartPoints.map((point: { x: number; y: number; date: string; revenue: number; items: number }) => (
                    <g key={point.date}>
                      {hasSalesData && (
                        <circle cx={point.x} cy={point.y} r="5" fill="#ffffff" stroke="#d97706" strokeWidth="3">
                          <title>{`${point.date}: ${currency(point.revenue)} · ${point.items} pcs terjual`}</title>
                        </circle>
                      )}
                      <text x={point.x} y={chartHeight - 10} textAnchor="middle" fill="#78716c" fontSize="11">
                        {new Date(`${point.date}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                      </text>
                    </g>
                  ))}
                  {!hasSalesData && (
                    <text x={chartLeft + plotWidth / 2} y={chartTop + plotHeight / 2} textAnchor="middle" fill="#a8a29e" fontSize="13">
                      Belum ada transaksi
                    </text>
                  )}
                </svg>
                {!hasSalesData && <p className="text-center text-xs text-stone-400">Grafik akan terisi setelah transaksi tercatat.</p>}
              </section>

              <div className={`mt-6 grid gap-5 ${config.feature_flags.stock_forecast ? 'xl:grid-cols-2' : 'grid-cols-1'}`}>
                {config.feature_flags.stock_forecast && (
                  <section id="stock-forecast" className="rounded-3xl border border-stone-200 bg-white p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-amber-600">Prediksi menu</p>
                        <h2 className="mt-1 text-xl font-black text-stone-900">Produksi Besok</h2>
                      </div>
                      <span className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700">Buffer 15%</span>
                    </div>
                    <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-stone-500">
                      <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" />Prediksi permintaan</span>
                      <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-stone-800" />Produksi disarankan</span>
                    </div>
                    {forecastItems.length === 0 ? (
                      <p className="mt-6 rounded-2xl bg-stone-50 p-4 text-sm text-stone-500">Belum ada data prediksi produksi.</p>
                    ) : (
                      <div className="mt-6 space-y-5">
                        {forecastItems.map((item: any) => {
                          const expected = Math.max(0, Number(item.expected_tomorrow) || 0)
                          const recommended = Math.max(0, Number(item.recommended_production) || 0)
                          return (
                            <div key={item.product_id}>
                              <div className="mb-2 flex items-center justify-between gap-3">
                                <p className="truncate text-sm font-bold text-stone-800">{item.name}</p>
                                <span className="shrink-0 text-xs font-semibold text-stone-500">Stok {item.current_stock}</span>
                              </div>
                              <div className="space-y-2">
                                <div className="flex items-center gap-3">
                                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                                    <div className="h-full rounded-full bg-amber-500" style={{ width: `${(expected / maxForecast) * 100}%` }} />
                                  </div>
                                  <span className="w-12 text-right text-xs font-bold text-stone-600">{expected} pcs</span>
                                </div>
                                <div className="flex items-center gap-3">
                                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                                    <div className="h-full rounded-full bg-stone-800" style={{ width: `${(recommended / maxForecast) * 100}%` }} />
                                  </div>
                                  <span className="w-12 text-right text-xs font-bold text-stone-600">{recommended} pcs</span>
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </section>
                )}

                <section className="rounded-3xl border border-stone-200 bg-white p-5 sm:p-6">
                  <p className="text-sm font-bold text-amber-600">Bahan baku</p>
                  <h2 className="mt-1 text-xl font-black text-stone-900">Kondisi Stok</h2>
                  <p className="mt-2 text-sm text-stone-500">Ringkasan bahan yang perlu diperhatikan.</p>
                  {ingredientCount === 0 ? (
                    <p className="mt-6 rounded-2xl bg-stone-50 p-4 text-sm text-stone-500">Belum ada data bahan baku.</p>
                  ) : (
                    <div className="mt-6 space-y-6">
                      {[
                        { label: 'Stok rendah', count: lowStockCount, color: 'bg-red-500', textColor: 'text-red-700' },
                        { label: 'Dekat kedaluwarsa', count: nearExpiryCount, color: 'bg-amber-500', textColor: 'text-amber-700' },
                      ].map((item) => (
                        <div key={item.label}>
                          <div className="mb-2 flex items-center justify-between gap-3">
                            <span className="text-sm font-semibold text-stone-700">{item.label}</span>
                            <span className={`text-sm font-black ${item.textColor}`}>{item.count} / {ingredientCount}</span>
                          </div>
                          <div className="h-3 overflow-hidden rounded-full bg-stone-100">
                            <div
                              className={`h-full rounded-full transition-all ${item.color}`}
                              style={{ width: `${(item.count / ingredientCount) * 100}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="mt-6 rounded-2xl bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">Total bahan tercatat</p>
                    <p className="mt-1 text-2xl font-black text-stone-800">{ingredientCount}</p>
                  </div>
                </section>
              </div>
            </section>
      </>}
          {activeTab === 'forecast' && data && config.feature_flags.stock_forecast && (
            <ProductionForecastPanel
              forecast={Array.isArray(data.forecast) ? data.forecast : []}
              onOpenProducts={() => setActiveTab('products')}
            />
          )}
          {activeTab === 'forecast' && data && !config.feature_flags.stock_forecast && (
            <section className="rounded-3xl border border-stone-200 bg-white p-8 text-center">
              <ChartColumnIncreasing className="mx-auto text-stone-400" size={40} aria-hidden="true" />
              <h2 className="mt-4 text-xl font-black text-stone-900">Modul prediksi sedang nonaktif</h2>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-stone-500">Aktifkan kembali modul ini dari Pengaturan untuk melihat rekomendasi produksi.</p>
              <button type="button" onClick={() => setActiveTab('settings')} className="mt-5 rounded-xl bg-stone-900 px-5 py-3 text-sm font-bold text-white">
                Buka Pengaturan
              </button>
            </section>
          )}
        </div>
      </section>
    </main>
  )
}

type ForecastRecommendation = {
  product_id: number
  name: string
  current_stock: number
  average_daily_demand: number
  expected_tomorrow: number
  recommended_production: number
  reason: string
}

function ProductionForecastPanel({
  forecast,
  onOpenProducts,
}: {
  forecast: ForecastRecommendation[]
  onOpenProducts: () => void
}) {
  const totalExpected = forecast.reduce((sum, item) => sum + Math.max(0, Number(item.expected_tomorrow) || 0), 0)
  const totalRecommended = forecast.reduce((sum, item) => sum + Math.max(0, Number(item.recommended_production) || 0), 0)
  const productsToProduce = forecast.filter((item) => Number(item.recommended_production) > 0).length

  return (
    <section>
      <div className="rounded-3xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-6 sm:p-8">
        <p className="text-sm font-bold text-amber-700">Rekomendasi berdasarkan permintaan 7 hari terakhir</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black text-stone-950">Rencana Produksi Besok</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
              Lihat kebutuhan tiap menu setelah memperhitungkan stok saat ini dan buffer permintaan 15%.
            </p>
          </div>
          <span className="rounded-full bg-white px-4 py-2 text-sm font-bold text-amber-700 shadow-sm">Buffer 15%</span>
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Menu dianalisis', value: forecast.length, style: 'text-stone-900', iconStyle: 'bg-stone-100 text-stone-700', icon: CakeSlice },
          { label: 'Prediksi permintaan', value: `${totalExpected} pcs`, style: 'text-amber-700', iconStyle: 'bg-amber-100 text-amber-700', icon: ChartColumnIncreasing },
          { label: 'Produksi disarankan', value: `${totalRecommended} pcs`, style: 'text-stone-900', iconStyle: 'bg-stone-100 text-stone-700', icon: ReceiptText },
          { label: 'Menu perlu produksi', value: productsToProduce, style: 'text-green-700', iconStyle: 'bg-green-100 text-green-700', icon: ClipboardList },
        ].map((item) => (
          <article key={item.label} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-stone-500">{item.label}</p>
              <span className={`grid h-10 w-10 place-items-center rounded-2xl ${item.iconStyle}`}>
                <item.icon size={19} strokeWidth={2.2} aria-hidden="true" />
              </span>
            </div>
            <p className={`mt-5 text-2xl font-black ${item.style}`}>{item.value}</p>
          </article>
        ))}
      </div>

      {forecast.length === 0 ? (
        <div className="mt-5 rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
          <CakeSlice className="mx-auto text-stone-400" size={40} aria-hidden="true" />
          <h3 className="mt-4 text-lg font-bold text-stone-800">Belum ada menu untuk diprediksi</h3>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-stone-500">
            Tambahkan produk terlebih dahulu. Rekomendasi akan semakin berguna setelah transaksi penjualan tercatat.
          </p>
          <button type="button" onClick={onOpenProducts} className="mt-5 rounded-xl bg-stone-900 px-5 py-3 text-sm font-bold text-white">
            Kelola Produk
          </button>
        </div>
      ) : (
        <div className="mt-5 overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <caption className="sr-only">Rekomendasi produksi untuk setiap menu</caption>
              <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wider text-stone-500">
                <tr>
                  <th scope="col" className="px-5 py-4">Menu</th>
                  <th scope="col" className="px-5 py-4">Stok saat ini</th>
                  <th scope="col" className="px-5 py-4">Rata-rata / hari</th>
                  <th scope="col" className="px-5 py-4">Prediksi besok</th>
                  <th scope="col" className="px-5 py-4">Produksi disarankan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {forecast.map((item) => {
                  const recommended = Math.max(0, Number(item.recommended_production) || 0)

                  return (
                    <tr key={item.product_id} className="align-top">
                      <td className="max-w-sm px-5 py-4">
                        <p className="font-bold text-stone-900">{item.name}</p>
                        <p className="mt-1 text-xs leading-5 text-stone-500">{item.reason}</p>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-sm font-semibold text-stone-700">{item.current_stock} pcs</td>
                      <td className="whitespace-nowrap px-5 py-4 text-sm text-stone-600">{Number(item.average_daily_demand).toLocaleString('id-ID')} pcs</td>
                      <td className="whitespace-nowrap px-5 py-4 text-sm text-stone-600">{item.expected_tomorrow} pcs</td>
                      <td className="whitespace-nowrap px-5 py-4">
                        <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${recommended > 0 ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-700'}`}>
                          {recommended > 0 ? `${recommended} pcs` : 'Stok mencukupi'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}

export function SetupWorkspacePanel({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { config, reloadConfig } = useTenant()
  const [loading, setLoading] = useState('')

  const enableModule = async (key: keyof TenantConfig['feature_flags'], label: string) => {
    setLoading(key)
    try {
      await api('/api/owner/config', {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ feature_flags: { [key]: true } }),
      })
      await reloadConfig()
      await showSuccessAlert(`${label} langsung diaktifkan.`)
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : `Gagal mengajukan ${label}.`)
    } finally {
      setLoading('')
    }
  }

  const setupItems = [
    {
      icon: Store,
      key: 'landing_page',
      title: 'Landing Page Toko',
      description: 'Atur nama brand, katalog publik, warna utama, judul, dan tombol CTA.',
      enabled: true,
      action: onOpenSettings,
    },
    {
      icon: ReceiptText,
      key: 'pos_cashier',
      title: 'POS & Role Kasir',
      description: 'Aktifkan kasir untuk transaksi penjualan dan pengurangan stok.',
      enabled: config.feature_flags.pos_cashier,
      action: () => enableModule('pos_cashier', 'POS & Role Kasir'),
    },
    {
      icon: ChartColumnIncreasing,
      key: 'stock_forecast',
      title: 'Prediksi Produksi',
      description: 'Munculkan rekomendasi produksi besok berdasarkan permintaan historis.',
      enabled: config.feature_flags.stock_forecast,
      action: () => enableModule('stock_forecast', 'Prediksi Produksi'),
    },
    {
      icon: CakeSlice,
      key: 'custom_orders',
      title: 'Pesanan Kue Custom',
      description: 'Terima pesanan kue yang masuk ke antrean review owner.',
      enabled: config.feature_flags.custom_orders,
      action: () => enableModule('custom_orders', 'Pesanan Kue Custom'),
    },
    {
      icon: Box,
      key: 'cake_3d_viewer',
      title: 'Viewer Kue 3D',
      description: 'Izinkan pembeli merancang kue dari builder parametric Three.js.',
      enabled: config.feature_flags.cake_3d_viewer,
      action: () => enableModule('cake_3d_viewer', 'Viewer Kue 3D'),
    },
    {
      icon: MessageCircle,
      key: 'whatsapp_webhook',
      title: 'WhatsApp Agent',
      description: 'Siapkan kanal WhatsApp untuk pembeli dan owner pada tahap integrasi.',
      enabled: config.feature_flags.whatsapp_webhook,
      action: () => enableModule('whatsapp_webhook', 'WhatsApp Agent'),
    },
  ] as const

  return (
    <section className="mt-6">
      <div className="rounded-3xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-6">
        <p className="text-sm font-bold text-amber-700">Selamat datang, Owner</p>
        <h2 className="mt-1 text-3xl font-black text-stone-950">Siapkan workspace toko Anda</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
          Mulai dari modul yang dibutuhkan, lalu sesuaikan pengaturan workspace Anda.
        </p>
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {setupItems.map((item) => (
          <article key={item.key} className="rounded-3xl border border-stone-200 bg-white p-5">
            <div className="flex items-start justify-between">
              <item.icon className="text-stone-700" size={26} strokeWidth={2.4} aria-hidden="true" />
              <span className={`rounded-full px-2 py-1 text-xs font-bold ${item.enabled ? 'bg-green-50 text-green-700' : 'bg-stone-100 text-stone-500'}`}>
                {item.enabled ? 'Aktif' : 'Belum aktif'}
              </span>
            </div>
            <h3 className="mt-4 text-lg font-black text-stone-900">{item.title}</h3>
            <p className="mt-2 min-h-16 text-sm leading-6 text-stone-500">{item.description}</p>
            <button
              onClick={item.action}
              disabled={item.key !== 'landing_page' && (item.enabled || loading === item.key)}
              className="mt-4 w-full rounded-xl bg-stone-900 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
            >
              {item.key === 'landing_page' ? 'Atur landing page' : item.enabled ? 'Sudah aktif' : loading === item.key ? 'Mengajukan...' : 'Tambah modul'}
            </button>
          </article>
        ))}
      </div>
    </section>
  )
}

type SettingsSection = 'landing' | 'pos' | 'dashboard' | 'modules'

function ColorSetting({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-sm font-bold text-stone-700">
      {label}
      <span className="mt-2 flex items-center gap-3 rounded-xl border border-stone-200 p-3">
        <input type="color" value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-14 cursor-pointer rounded-lg border border-stone-200 p-1" />
        <span className="font-mono text-sm font-normal text-stone-500">{value}</span>
      </span>
    </label>
  )
}

export function TenantSettingsPanel() {
  const { tenant, config, reloadConfig } = useTenant()
  const [draft, setDraft] = useState<TenantConfig>(config)
  const [activeSection, setActiveSection] = useState<SettingsSection>('landing')
  const [saving, setSaving] = useState(false)
  const [logoUploading, setLogoUploading] = useState(false)

  useEffect(() => setDraft(config), [config])

  const updateFlag = (key: keyof TenantConfig['feature_flags'], value: boolean) => {
    setDraft((current) => ({ ...current, feature_flags: { ...current.feature_flags, [key]: value } }))
  }
  const updateLanding = (key: keyof TenantConfig['landing_page'], value: string | boolean) => {
    setDraft((current) => ({ ...current, landing_page: { ...current.landing_page, [key]: value } }))
  }
  const updatePosTheme = (key: keyof TenantConfig['pos_theme'], value: string) => {
    setDraft((current) => ({ ...current, pos_theme: { ...current.pos_theme, [key]: value } }))
  }
  const updateDashboardTheme = (key: keyof TenantConfig['dashboard_theme'], value: string) => {
    setDraft((current) => ({ ...current, dashboard_theme: { ...current.dashboard_theme, [key]: value } }))
  }

  const uploadDashboardLogo = async (file?: File) => {
    if (!file) return
    setLogoUploading(true)
    try {
      updateLanding('logo_url', await uploadTenantLogo(file))
      await showSuccessAlert('Logo toko berhasil diunggah.')
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Logo gagal diunggah.')
    } finally {
      setLogoUploading(false)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await api('/api/owner/config', {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({
          feature_flags: draft.feature_flags,
          landing_page: draft.landing_page,
          pos_theme: draft.pos_theme,
          dashboard_theme: {
            ...draft.dashboard_theme,
            brand_name: draft.dashboard_theme.brand_name ?? '',
          },
        }),
      })
      await reloadConfig()
      await showSuccessAlert('Pengaturan berhasil disimpan dan langsung diterapkan.')
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Pengajuan konfigurasi gagal.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <nav aria-label="Kategori pengaturan" className="flex flex-wrap gap-2 rounded-2xl border border-stone-200 bg-white p-2">
        {([
          ['landing', 'Landing Page'],
          ['pos', 'POS Kasir'],
          ['dashboard', 'Dashboard Toko'],
          ['modules', 'Modul'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveSection(key)}
            className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${activeSection === key ? 'bg-stone-950 text-white' : 'text-stone-600 hover:bg-stone-100'}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {activeSection === 'landing' && (
        <section className="mt-5 space-y-5">
          <WorkspaceAccessCard
            title="Landing Page Toko"
            path={`/t/${tenant.slug}`}
            description="Bagikan halaman publik toko. Pengunjung dapat melihat identitas brand dan katalog yang ditampilkan."
          />
          <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="rounded-3xl border border-stone-200 bg-white p-6">
            <p className="text-sm font-bold text-amber-600">Etalase publik</p>
            <h2 className="mt-1 text-2xl font-black text-stone-900">Landing page toko</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-bold text-stone-700">
                Nama brand
                <input value={draft.landing_page.brand_name} onChange={(event) => updateLanding('brand_name', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
              </label>
              <label className="block text-sm font-bold text-stone-700">
                Tagline
                <input value={draft.landing_page.tagline} onChange={(event) => updateLanding('tagline', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
              </label>
            </div>
            <label className="mt-4 block text-sm font-bold text-stone-700">
              URL logo toko
              <input type="url" value={draft.landing_page.logo_url ?? ''} onChange={(event) => updateLanding('logo_url', event.target.value)} placeholder="https://contoh.com/logo.png" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
            </label>
            <div className="mt-4">
              <ColorSetting label="Warna utama" value={draft.landing_page.primary_color} onChange={(value) => updateLanding('primary_color', value)} />
            </div>
            <label className="mt-4 block text-sm font-bold text-stone-700">
              Judul hero
              <input value={draft.landing_page.hero_title} onChange={(event) => updateLanding('hero_title', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
            </label>
            <label className="mt-4 block text-sm font-bold text-stone-700">
              Subjudul / deskripsi
              <textarea rows={3} value={draft.landing_page.hero_subtitle} onChange={(event) => updateLanding('hero_subtitle', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
            </label>
            <label className="mt-4 block text-sm font-bold text-stone-700">
              Teks tombol CTA
              <input value={draft.landing_page.cta_text} onChange={(event) => updateLanding('cta_text', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
            </label>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-bold text-stone-700">
                Telepon/WhatsApp
                <input type="tel" maxLength={40} value={draft.landing_page.phone_number ?? ''} onChange={(event) => updateLanding('phone_number', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
              </label>
              <label className="block text-sm font-bold text-stone-700">
                Lokasi/alamat
                <input maxLength={300} value={draft.landing_page.address ?? ''} onChange={(event) => updateLanding('address', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
              </label>
              <label className="block text-sm font-bold text-stone-700 sm:col-span-2">
                Jam operasional
                <input maxLength={180} value={draft.landing_page.opening_hours ?? ''} onChange={(event) => updateLanding('opening_hours', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
              </label>
            </div>
          </div>
          <aside className="h-fit overflow-hidden rounded-3xl border border-stone-200 bg-white">
            <div className="border-b border-stone-100 px-5 py-4 text-sm font-bold text-stone-500">Pratinjau tombol & aksen</div>
            <div className="p-6">
              <span className="inline-flex rounded-xl px-5 py-3 text-sm font-bold text-white" style={{ backgroundColor: draft.landing_page.primary_color }}>{draft.landing_page.cta_text || 'Tombol utama'}</span>
              <p className="mt-4 text-sm text-stone-500">Warna utama digunakan sebagai aksen pada halaman toko.</p>
            </div>
          </aside>
          </div>
        </section>
      )}

      {activeSection === 'pos' && (
        <section className="mt-5 space-y-5">
          <WorkspaceAccessCard
            title="POS Kasir"
            path={`/t/${tenant.slug}/pos`}
            description="Buka POS di tab baru atau bagikan QR kepada staf kasir. Pengguna tetap perlu login dengan akun owner atau kasir."
            enabled={config.feature_flags.pos_cashier}
            disabledMessage="Modul POS belum aktif. Aktifkan dari tab Modul untuk membuat tautan dan QR code."
          />
          <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="rounded-3xl border border-stone-200 bg-white p-6">
            <p className="text-sm font-bold text-amber-600">Tampilan kasir</p>
            <h2 className="mt-1 text-2xl font-black text-stone-900">Pengaturan POS</h2>
            <p className="mt-2 text-sm text-stone-500">Atur warna header dan tombol aksi pada layar transaksi.</p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <ColorSetting label="Warna header POS" value={draft.pos_theme.header_color} onChange={(value) => updatePosTheme('header_color', value)} />
              <ColorSetting label="Warna aksen POS" value={draft.pos_theme.accent_color} onChange={(value) => updatePosTheme('accent_color', value)} />
            </div>
          </div>
          <aside className="h-fit overflow-hidden rounded-3xl border border-stone-200 bg-white">
            <div className="border-b border-stone-100 px-5 py-4 text-sm font-bold text-stone-500">Pratinjau POS</div>
            <div className="p-5">
              <div className="rounded-2xl p-4 text-white" style={{ backgroundColor: draft.pos_theme.header_color }}>
                <p className="text-xs font-semibold opacity-75">POINT OF SALE</p>
                <p className="mt-1 font-black">{draft.landing_page.brand_name} · Kasir</p>
              </div>
              <button type="button" className="mt-3 w-full rounded-xl px-4 py-3 font-bold text-white" style={{ backgroundColor: draft.pos_theme.accent_color }}>Selesaikan Transaksi</button>
            </div>
          </aside>
          </div>
        </section>
      )}

      {activeSection === 'dashboard' && (
        <section className="mt-5 grid gap-5 lg:grid-cols-[1fr_400px]">
          <div className="rounded-3xl border border-stone-200 bg-white p-6">
            <p className="text-sm font-bold text-amber-600">Tampilan workspace</p>
            <h2 className="mt-1 text-2xl font-black text-stone-900">Dashboard Toko</h2>
            <p className="mt-2 text-sm text-stone-500">Atur identitas dan warna dashboard toko. Logo mengikuti logo Landing Page.</p>
            <div className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border border-stone-200 p-4">
              <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-amber-100 text-xl font-black text-amber-700">
                {draft.landing_page.logo_url
                  ? <img src={draft.landing_page.logo_url} alt="Logo toko saat ini" className="h-full w-full object-cover" />
                  : (draft.landing_page.brand_name || tenant.brand_name).slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-stone-800">Logo toko</p>
                <p className="mt-1 text-xs text-stone-500">Logo ini digunakan bersama di Dashboard Toko dan Landing Page. JPG, PNG, atau WEBP; maksimal 2 MB.</p>
                <input
                  id="dashboard-store-logo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={logoUploading}
                  onChange={(event) => {
                    void uploadDashboardLogo(event.target.files?.[0])
                    event.target.value = ''
                  }}
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  <label htmlFor="dashboard-store-logo" className={`inline-flex cursor-pointer items-center rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white hover:bg-stone-700 ${logoUploading ? 'cursor-wait opacity-60' : ''}`}>
                    {logoUploading ? 'Mengunggah...' : 'Pilih logo'}
                  </label>
                  {draft.landing_page.logo_url && (
                    <button type="button" onClick={() => updateLanding('logo_url', '')} className="rounded-xl px-4 py-2 text-sm font-bold text-red-700 hover:bg-red-50">
                      Hapus logo
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-bold text-stone-700">
                Nama toko di dashboard
                <input value={draft.dashboard_theme.brand_name} onChange={(event) => updateDashboardTheme('brand_name', event.target.value)} maxLength={120} placeholder={draft.landing_page.brand_name || tenant.brand_name} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
                <span className="mt-1 block text-xs font-normal text-stone-500">Kosongkan untuk mengikuti nama brand Landing Page.</span>
              </label>
              <label className="block text-sm font-bold text-stone-700">
                Subteks sidebar
                <input value={draft.dashboard_theme.sidebar_subtitle} onChange={(event) => updateDashboardTheme('sidebar_subtitle', event.target.value)} maxLength={80} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
              </label>
              <label className="block text-sm font-bold text-stone-700">
                Label header
                <input value={draft.dashboard_theme.header_label} onChange={(event) => updateDashboardTheme('header_label', event.target.value)} maxLength={80} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
              </label>
              <label className="block text-sm font-bold text-stone-700">
                Judul ringkasan
                <input value={draft.dashboard_theme.overview_title} onChange={(event) => updateDashboardTheme('overview_title', event.target.value)} maxLength={120} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
              </label>
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <ColorSetting label="Warna header dashboard" value={draft.dashboard_theme.header_color} onChange={(value) => updateDashboardTheme('header_color', value)} />
              <ColorSetting label="Warna sidebar" value={draft.dashboard_theme.sidebar_color} onChange={(value) => updateDashboardTheme('sidebar_color', value)} />
              <ColorSetting label="Warna aksen & menu terpilih" value={draft.dashboard_theme.accent_color} onChange={(value) => updateDashboardTheme('accent_color', value)} />
            </div>
          </div>
          <aside className="h-fit overflow-hidden rounded-3xl border border-stone-200 bg-white">
            <div className="border-b border-stone-100 px-5 py-4 text-sm font-bold text-stone-500">Pratinjau dashboard</div>
            <div className="flex min-h-44">
              <div className="w-1/3 p-3" style={{ backgroundColor: draft.dashboard_theme.sidebar_color }}>
                <div className="mb-3 flex items-center gap-2">
                  {draft.landing_page.logo_url
                    ? <img src={draft.landing_page.logo_url} alt="" className="h-6 w-6 rounded object-cover" />
                    : <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-stone-200 text-[10px] font-black text-stone-700">{(draft.dashboard_theme.brand_name || draft.landing_page.brand_name || tenant.brand_name).slice(0, 1).toUpperCase()}</span>}
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-bold text-stone-800">{draft.dashboard_theme.brand_name || draft.landing_page.brand_name || tenant.brand_name}</p>
                    <p className="truncate text-[9px] text-stone-500">{draft.dashboard_theme.sidebar_subtitle}</p>
                  </div>
                </div>
                <div className="rounded-lg px-2 py-2 text-xs font-bold text-white" style={{ backgroundColor: draft.dashboard_theme.accent_color }}>Ringkasan</div>
                <p className="mt-3 px-2 text-xs text-stone-500">Pengaturan</p>
              </div>
              <div className="flex-1 bg-stone-50">
                <div className="p-3 text-xs font-bold text-stone-800" style={{ backgroundColor: draft.dashboard_theme.header_color }}>{draft.dashboard_theme.header_label}</div>
                <p className="p-4 text-sm font-bold text-stone-700">{draft.dashboard_theme.overview_title}</p>
              </div>
            </div>
          </aside>
        </section>
      )}

      {activeSection === 'modules' && (
        <section className="mt-5 rounded-3xl border border-stone-200 bg-white p-6">
          <p className="text-sm font-bold text-amber-600">Feature flags</p>
          <h2 className="mt-1 text-2xl font-black text-stone-900">Modul yang tersedia</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {([
              ['pos_cashier', 'POS Kasir'],
              ['stock_forecast', 'Prediksi Produksi & Stok'],
              ['custom_orders', 'Pesanan Kue Custom'],
              ['cake_3d_viewer', 'Viewer Kue 3D'],
              ['whatsapp_webhook', 'WhatsApp Agent'],
            ] as const).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between rounded-2xl border border-stone-200 p-4">
                <span className="font-semibold text-stone-700">{label}</span>
                <input type="checkbox" checked={draft.feature_flags[key]} onChange={(event) => updateFlag(key, event.target.checked)} className="h-5 w-5 accent-amber-500" />
              </label>
            ))}
          </div>
          <p className="mt-4 text-xs leading-5 text-stone-500">Perubahan modul dan tampilan langsung diterapkan setelah disimpan.</p>
        </section>
      )}

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button disabled={saving} className="rounded-xl bg-stone-900 px-6 py-3 font-bold text-white disabled:opacity-50">{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</button>
      </div>
    </form>
  )
}

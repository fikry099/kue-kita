import { useEffect, useState } from 'react'
import {
  CakeSlice,
  ChartColumnIncreasing,
  CircleCheck,
  Croissant,
  MessageCircle,
  ReceiptText,
  ShieldCheck,
  Store,
  Wheat,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useTenant } from '@/features/tenant/TenantContext'
import type { Product } from '@/features/tenant/types'
import { api, currency } from '@/lib/api'
import { contrastTextColor } from '@/lib/color'
import { showErrorAlert } from '@/lib/alerts'

export function CatalogPage({ catalogOnly = false }: { catalogOnly?: boolean }) {
  const { tenant, config } = useTenant()
  const [products, setProducts] = useState<Product[]>([])
  const [category, setCategory] = useState('semua')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    setError('')
    api<{ products: Product[] }>('/api/catalog')
      .then((data) => setProducts(data.products))
      .catch((reason) => {
        const message = reason instanceof Error ? reason.message : 'Katalog gagal dimuat.'
        setError(message)
        void showErrorAlert(message)
      })
      .finally(() => setLoading(false))
  }, [tenant.slug])

  const categories = ['semua', ...Array.from(new Set(products.map((product) => product.category)))]
  const visible = category === 'semua' ? products : products.filter((product) => product.category === category)

  return (
    <main>
      {!catalogOnly && <section className="relative overflow-hidden bg-[linear-gradient(120deg,#fff7ed,#fef3c7)]">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-14 md:grid-cols-[1fr_420px] lg:py-16">
          <div>
            <span className="rounded-full border border-stone-200 bg-white px-4 py-2 text-xs font-bold uppercase tracking-widest text-stone-700 shadow-sm">{config.landing_page.tagline}</span>
            <h1 className="mt-6 max-w-2xl text-5xl font-black leading-[1.05] text-stone-900">{config.landing_page.hero_title}</h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-stone-600">{config.landing_page.hero_subtitle}</p>
            <a href="#catalog" className="mt-8 inline-flex rounded-2xl px-6 py-3 font-bold shadow-lg transition hover:-translate-y-0.5" style={{ backgroundColor: config.landing_page.primary_color, color: contrastTextColor(config.landing_page.primary_color) }}>
              {config.landing_page.cta_text}
            </a>
          </div>
          <div className="grid min-h-72 place-items-center rounded-[2rem] border border-white/80 bg-white/70 p-8 shadow-xl shadow-stone-900/5">
            <div className="text-center">
              <div>
                <Croissant className="mx-auto text-stone-700" size={88} strokeWidth={2.1} aria-hidden="true" />
                <p className="mt-5 text-lg font-bold text-stone-800">Dibuat segar setiap hari</p>
                <p className="mt-2 text-sm text-stone-500">Pilihan bakery untuk menemani hari Anda.</p>
              </div>
            </div>
          </div>
        </div>
      </section>}

      {(config.landing_page.phone_number || config.landing_page.address || config.landing_page.opening_hours) && (
        <section className="border-t border-stone-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap gap-x-8 gap-y-3 px-5 py-6 text-sm text-stone-600">
            {config.landing_page.phone_number && (
              <a href={`tel:${config.landing_page.phone_number.replace(/[^\d+]/g, '')}`} className="font-semibold text-stone-800 hover:text-amber-700">
                Telepon/WhatsApp: {config.landing_page.phone_number}
              </a>
            )}
            {config.landing_page.address && <p>Lokasi: {config.landing_page.address}</p>}
            {config.landing_page.opening_hours && <p>Jam buka: {config.landing_page.opening_hours}</p>}
          </div>
        </section>
      )}

      <section id="catalog" className={`mx-auto scroll-mt-24 max-w-7xl px-5 py-12 ${catalogOnly ? 'min-h-[60vh]' : ''}`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-amber-700">Pilihan hari ini</p>
            <h2 className="mt-1 text-3xl font-black text-stone-900">Katalog Roti</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.map((item) => (
              <button key={item} onClick={() => setCategory(item)} className={`rounded-full px-4 py-2 text-sm font-bold ${category === item ? 'bg-stone-900 text-white' : 'border border-stone-200 bg-white text-stone-600'}`}>
                {item}
              </button>
            ))}
          </div>
        </div>
        {loading && <p className="mt-8 text-sm text-stone-500" role="status">Memuat katalog...</p>}
        {!loading && error && <p className="mt-8 rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700" role="alert">Katalog belum dapat dimuat. Muat ulang halaman untuk mencoba kembali.</p>}
        {!loading && !error && visible.length === 0 && (
          <div className="mt-8 rounded-2xl border border-dashed border-stone-300 bg-white/70 px-6 py-12 text-center">
            <h3 className="text-lg font-bold text-stone-800">Katalog sedang disiapkan</h3>
            <p className="mt-2 text-sm text-stone-500">Produk toko akan ditampilkan di sini setelah tersedia.</p>
          </div>
        )}
        {!loading && !error && visible.length > 0 && (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((product, index) => {
              const ProductIcon = product.category === 'pastry' ? Croissant : product.category === 'kue' ? CakeSlice : Wheat
              return (
                <article key={product.id} className="overflow-hidden rounded-3xl border border-stone-200/80 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
                  <div className={`relative grid h-60 place-items-center text-stone-500 ${['bg-rose-50', 'bg-amber-50', 'bg-orange-50'][index % 3]}`}>
                    {product.image_url
                      ? <img src={product.image_url} alt={product.name} className="absolute inset-0 h-full w-full object-cover" />
                      : <ProductIcon size={72} strokeWidth={2.2} aria-hidden="true" />}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-white via-white/75 to-transparent" />
                  </div>
                  <div className="relative -mt-5 rounded-t-3xl bg-white px-5 pb-5 pt-4">
                    <p className="text-xs font-bold uppercase tracking-widest text-stone-400">{product.category}</p>
                    <h3 className="mt-2 text-xl font-bold text-stone-900">{product.name}</h3>
                    <p className="mt-2 min-h-12 text-sm leading-6 text-stone-500">{product.description || 'Dibuat segar setiap hari.'}</p>
                    <div className="mt-5 flex items-center justify-between">
                      <p className="font-black text-stone-900">{currency(Number(product.price))}</p>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${product.current_stock > 5 ? 'bg-green-50 text-green-700' : 'bg-orange-50 text-orange-700'}`}>
                        {product.current_stock > 0 ? `Stok ${product.current_stock}` : 'Habis'}
                      </span>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </main>
  )
}

export function PlatformLandingPage() {
  return (
    <main className="min-h-screen bg-[#fffaf5]">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4">
          <NavLink to="/" className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-amber-500 text-lg font-black text-white">K</div>
            <div>
              <p className="font-black text-stone-900">Kue-Kita Platform</p>
              <p className="text-xs text-stone-500">Bakery operating system</p>
            </div>
          </NavLink>
          <div className="flex items-center gap-3">
            <NavLink to="/t/kue-kita" className="rounded-xl px-4 py-2 text-sm font-bold text-stone-600">Lihat Demo</NavLink>
            <NavLink to="/register-store" className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-bold text-white">Gabung Sekarang</NavLink>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="absolute left-[-8rem] top-10 h-72 w-72 rounded-full bg-amber-200/40 blur-3xl" />
        <div className="absolute right-[-6rem] top-24 h-80 w-80 rounded-full bg-rose-200/40 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-5 py-20 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <span className="rounded-full border border-amber-200 bg-white px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Untuk UMKM toko roti</span>
            <h1 className="mt-7 max-w-3xl text-5xl font-black leading-[1.05] text-stone-950 lg:text-6xl">
              Jalankan toko roti lebih rapi, cepat, dan tanpa stok terbuang.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-stone-600">
              Kue-Kita menghubungkan penjualan, kasir, stok bahan, prediksi produksi, pesanan kue custom, dan landing page dalam satu platform.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <NavLink to="/register-store" className="rounded-2xl bg-amber-500 px-6 py-3.5 font-black text-white shadow-xl shadow-amber-200">
                Daftarkan Toko Saya
              </NavLink>
              <NavLink to="/t/kue-kita" className="rounded-2xl border border-stone-300 bg-white px-6 py-3.5 font-bold text-stone-800">
                Lihat Contoh Toko
              </NavLink>
              <NavLink to="/t/kue-kita/custom" className="rounded-2xl border border-amber-300 bg-amber-50 px-6 py-3.5 font-bold text-amber-900">
                Coba Custom Kue 3D
              </NavLink>
            </div>
          </div>

          <div className="rounded-[2rem] border border-white bg-white p-5 shadow-2xl shadow-stone-200">
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-3xl bg-stone-950 p-5 text-white">
                <p className="text-xs text-stone-400">Pendapatan hari ini</p>
                <p className="mt-3 text-3xl font-black">Rp 5,6 jt</p>
                <p className="mt-5 rounded-full bg-green-950 px-3 py-1 text-xs font-bold text-green-300">+18% dari kemarin</p>
              </div>
              <div className="rounded-3xl bg-amber-50 p-5">
                <p className="text-xs font-bold text-amber-700">Forecast stok</p>
                <Croissant className="mt-3 text-amber-700" size={40} strokeWidth={2.2} aria-hidden="true" />
                <p className="mt-4 text-sm font-bold text-stone-800">Roti Croissant</p>
                <p className="mt-1 text-xs text-stone-500">Produksi sisa 6 pcs</p>
              </div>
              <div className="col-span-2 rounded-3xl border border-stone-200 p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-stone-400">Pos Kasir</p>
                    <p className="mt-2 font-black text-stone-900">Transaksi dalam hitungan detik</p>
                  </div>
                  <CircleCheck className="text-green-700" size={30} strokeWidth={2.3} aria-hidden="true" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-stone-200 bg-white">
        <div className="mx-auto max-w-7xl px-5 py-16">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold text-amber-600">Satu platform, modul sesuai kebutuhan</p>
            <h2 className="mt-2 text-4xl font-black text-stone-900">Semua proses toko, dalam kendali satu dashboard</h2>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: ReceiptText, title: 'POS & Role Kasir', description: 'Layani transaksi, catat penjualan, dan kurangi stok secara terkontrol.' },
              { icon: ChartColumnIncreasing, title: 'Prediksi Produksi', description: 'Kurangi roti sisa dengan rekomendasi produksi berdasarkan permintaan historis.' },
              { icon: CakeSlice, title: 'Pesanan Kue 3D', description: 'Beri pembeli visual kue custom yang jelas dan dapat diproduksi dapur.', href: '/t/kue-kita/custom' },
              { icon: Store, title: 'Landing Page Toko', description: 'Toko mendapatkan katalog publik dengan warna dan identitas brand sendiri.' },
              { icon: ShieldCheck, title: 'Human Approval', description: 'Perubahan penting tetap melewati approval owner dengan audit trace.' },
              { icon: MessageCircle, title: 'WhatsApp Agent', description: 'Aktifkan layanan pembeli dan owner melalui kanal WhatsApp apabila dibutuhkan.' },
            ].map(({ icon: Icon, title, description, href }) => (
              <article key={title} className="rounded-3xl border border-stone-200 bg-[#fffaf5] p-6">
                <Icon className="text-amber-700" size={25} strokeWidth={2.3} aria-hidden="true" />
                <h3 className="mt-5 text-xl font-black text-stone-900">{title}</h3>
                <p className="mt-3 text-sm leading-7 text-stone-600">{description}</p>
                {href && (
                  <NavLink to={href} className="mt-5 inline-flex rounded-xl bg-amber-100 px-4 py-2 text-sm font-bold text-amber-900 transition hover:bg-amber-200">
                    Buka Customizer 3D
                  </NavLink>
                )}
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-16">
        <div className="rounded-[2rem] bg-stone-950 px-7 py-12 text-white md:px-12">
          <div className="flex flex-col items-start justify-between gap-7 md:flex-row md:items-center">
            <div>
              <p className="text-sm font-bold text-amber-400">Siap mulai?</p>
              <h2 className="mt-2 max-w-xl text-3xl font-black">Bangun sistem toko roti Anda tanpa mengubah seluruh proses di awal.</h2>
            </div>
            <NavLink to="/register-store" className="shrink-0 rounded-2xl bg-amber-500 px-6 py-3.5 font-black text-stone-950">Daftarkan Toko Gratis</NavLink>
          </div>
        </div>
      </section>
    </main>
  )
}

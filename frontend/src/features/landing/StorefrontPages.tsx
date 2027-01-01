import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  CakeSlice,
  ChartColumnIncreasing,
  Clock3,
  Croissant,
  MapPin,
  MessageCircle,
  Phone,
  ReceiptText,
  ShieldCheck,
  Store,
  Wheat,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { CakeViewer } from '@/features/cake3d/CakeCustomizer'
import type { CakeSpec } from '@/features/cake3d/types'
import { useTenant } from '@/features/tenant/TenantContext'
import type { Product } from '@/features/tenant/types'
import { api, currency } from '@/lib/api'
import { contrastTextColor } from '@/lib/color'
import { showErrorAlert } from '@/lib/alerts'

function createShowcaseCakeSpec(icingColor: string): CakeSpec {
  return {
    version: '1.0',
    title: 'Kue etalase Kue-Kita',
    tiers: [
      { level: 1, diameter_cm: 20, height_cm: 9, icing_color: icingColor, flavor: 'vanilla' },
      { level: 2, diameter_cm: 14, height_cm: 8, icing_color: '#FFF5E4', flavor: 'chocolate' },
      { level: 3, diameter_cm: 9, height_cm: 7, icing_color: '#F8C8DC', flavor: 'strawberry' },
    ],
    toppings: [{ type: 'strawberry', count: 6 }, { type: 'macaron', count: 3 }],
    topper_text: '',
    side_texts: [],
    character_topper: { enabled: false, description: '', parts: [] },
    allergen_notes: [],
    budget_limit: 0,
  }
}

const platformCakeSpec = createShowcaseCakeSpec('#F2B84B')
type StoryContent = { eyebrow: string; title: string; description: string }

const platformStoryContent: StoryContent[] = [
  {
    eyebrow: 'Untuk UMKM toko roti',
    title: 'Jalankan toko roti lebih rapi, cepat, dan tanpa stok terbuang.',
    description: 'Kue-Kita menghubungkan penjualan, kasir, stok bahan, prediksi produksi, pesanan kue custom, dan landing page dalam satu platform.',
  },
  {
    eyebrow: 'Penjualan dan kasir',
    title: 'Catat penjualan dan layani pelanggan dalam satu alur.',
    description: 'Kelola transaksi toko, pantau riwayat penjualan, dan dukung pekerjaan kasir dari satu sistem.',
  },
  {
    eyebrow: 'Stok dan produksi',
    title: 'Rencanakan produksi berdasarkan kebutuhan toko.',
    description: 'Pantau bahan dan gunakan prediksi permintaan untuk membantu menyiapkan produk dengan lebih tepat.',
  },
  {
    eyebrow: 'Katalog dan pesanan custom',
    title: 'Beri pelanggan cara yang lebih jelas untuk memilih.',
    description: 'Tampilkan katalog toko dan terima rancangan kue custom dalam pengalaman yang terhubung dengan operasional.',
  },
]

const cakeStoryContent: StoryContent[] = [
  {
    eyebrow: 'Koleksi toko',
    title: 'Temukan kue yang kamu suka.',
    description: 'Jelajahi pilihan kue yang tersedia di toko.',
  },
  {
    eyebrow: 'Tampilan lapisan',
    title: 'Sponge dan isian mulai terlihat.',
    description: 'Satu potong kue bergerak ke depan untuk memperlihatkan lapisan sponge dan isiannya.',
  },
  {
    eyebrow: 'Detail rancangan',
    title: 'Lihat kue dari sudut lain.',
    description: 'Seret model untuk menjelajahi bentuk dan detail ilustrasi kue.',
  },
  {
    eyebrow: 'Pilihan toko',
    title: 'Pilih kue untuk momenmu.',
    description: 'Ini ilustrasi 3D; rasa dan susunan produk sebenarnya dapat berbeda. Lihat katalog untuk pilihan yang tersedia.',
  },
]

function CakeScrollStory({
  storyContent,
  spec,
  primaryAction,
  secondaryAction,
  primaryColor,
  immersiveBackground = false,
}: {
  storyContent: StoryContent[]
  spec: CakeSpec
  primaryAction: { label: string; href: string }
  secondaryAction?: { label: string; to: string }
  primaryColor?: string
  immersiveBackground?: boolean
}) {
  const sectionRef = useRef<HTMLElement>(null)
  const storyContentStageRef = useRef<HTMLDivElement>(null)
  const [storyMetrics, setStoryMetrics] = useState({ progress: 0, enterDistance: 0, exitDistance: 0 })

  useEffect(() => {
    const section = sectionRef.current
    if (!section) return

    let frame = 0
    const updateProgress = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const bounds = section.getBoundingClientRect()
        const scrollRange = Math.max(1, bounds.height - window.innerHeight)
        const nextProgress = Math.min(1, Math.max(0, -bounds.top / scrollRange))
        const stageBounds = storyContentStageRef.current?.getBoundingClientRect()
        setStoryMetrics({
          progress: nextProgress,
          enterDistance: stageBounds ? Math.max(0, window.innerHeight - stageBounds.top) : 0,
          exitDistance: stageBounds ? Math.max(0, stageBounds.bottom) : 0,
        })
      })
    }

    window.addEventListener('scroll', updateProgress, { passive: true })
    window.addEventListener('resize', updateProgress)
    updateProgress()

    return () => {
      window.removeEventListener('scroll', updateProgress)
      window.removeEventListener('resize', updateProgress)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [storyContent.length])

  const activeContentIndex = Math.min(storyContent.length - 1, Math.round(storyMetrics.progress * storyContent.length))
  const storyMotion = (index: number) => {
    const storyCount = storyContent.length
    if (index === 0) {
      const progress = Math.min(1, storyMetrics.progress * storyCount)
      return { offset: -progress * storyMetrics.exitDistance, opacity: 1 - progress }
    }

    const enterStart = (index - 1) / storyCount
    const center = index / storyCount
    if (storyMetrics.progress < enterStart) return { offset: storyMetrics.enterDistance, opacity: 0 }
    if (storyMetrics.progress < center) {
      const progress = (storyMetrics.progress - enterStart) / (center - enterStart)
      return { offset: (1 - progress) * storyMetrics.enterDistance, opacity: progress }
    }
    if (index === storyCount - 1) return { offset: 0, opacity: 1 }

    const progress = Math.min(1, (storyMetrics.progress - center) * storyCount)
    return { offset: -progress * storyMetrics.exitDistance, opacity: 1 - progress }
  }
  const renderStoryContent = (content: StoryContent, index: number) => (
    <>
      <span className={`inline-flex rounded-full px-4 py-2 text-xs font-bold uppercase tracking-widest ${immersiveBackground ? 'border border-white/20 bg-white/10 text-amber-200' : 'border border-stone-200 bg-white text-stone-700 shadow-sm'}`}>{content.eyebrow}</span>
      <h1 className={`mt-4 text-3xl font-black leading-[1.05] sm:text-4xl lg:mt-6 lg:text-5xl ${immersiveBackground ? 'text-amber-100' : 'text-stone-900'}`}>{content.title}</h1>
      <p className={`mt-3 max-w-xl text-sm leading-6 sm:mt-5 sm:text-base sm:leading-7 lg:text-lg lg:leading-8 ${immersiveBackground ? 'text-emerald-50/80' : 'text-stone-600'}`}>{content.description}</p>
      {index === storyContent.length - 1 && (
        <div className="mt-5 flex flex-wrap gap-3">
          <a
            href={primaryAction.href}
            className={`inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold shadow-lg transition hover:-translate-y-0.5 sm:px-6 sm:text-base ${immersiveBackground ? 'bg-amber-300 text-stone-950 hover:bg-amber-200' : ''}`}
            style={primaryColor ? { backgroundColor: primaryColor, color: contrastTextColor(primaryColor) } : undefined}
          >
            {primaryAction.label}<ArrowRight size={17} aria-hidden="true" />
          </a>
          {secondaryAction && (
            <NavLink to={secondaryAction.to} className={`inline-flex items-center gap-2 rounded-2xl border px-5 py-3 text-sm font-bold transition hover:-translate-y-0.5 sm:px-6 sm:text-base ${immersiveBackground ? 'border-white/30 bg-white/10 text-white hover:bg-white/15' : 'border-stone-300 bg-white/80 text-stone-800 hover:bg-white'}`}>
              {secondaryAction.label}<CakeSlice size={17} aria-hidden="true" />
            </NavLink>
          )}
        </div>
      )}
    </>
  )

  return (
    <section
      ref={sectionRef}
      aria-label="Informasi dan pratinjau kue 3D"
      className={`relative h-[240vh] overflow-clip lg:h-[300vh] ${immersiveBackground ? 'storefront-story-immersive' : 'bg-[linear-gradient(120deg,#fff7ed,#fef3c7)]'}`}
    >
      <div className={`sticky top-[7.5rem] z-10 mx-auto grid w-full h-[calc(100vh-7.5rem)] max-w-7xl xl:max-w-[1440px] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] items-center gap-3 px-4 py-3 md:top-[4.5rem] md:h-[calc(100vh-4.5rem)] md:grid-rows-1 md:gap-8 md:px-5 lg:gap-12 ${immersiveBackground ? 'storefront-story-frame md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.2fr)_minmax(240px,0.65fr)]' : 'md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]'}`}>
        <div className="storefront-story-copy relative z-10 min-w-0">
          <div ref={storyContentStageRef} className="storefront-story-content-stage relative min-h-[22rem] md:min-h-[26rem] lg:min-h-[28rem]">
            {storyContent.map((content, index) => {
              const motion = storyMotion(index)
              const isCurrent = index === activeContentIndex
              return (
                <div
                  key={content.title}
                  aria-hidden={!isCurrent}
                  aria-live={isCurrent ? 'polite' : 'off'}
                  inert={!isCurrent}
                  className="storefront-story-copy-content"
                  style={{ opacity: motion.opacity, transform: `translate3d(0, ${motion.offset}px, 0)` }}
                >
                  {renderStoryContent(content, index)}
                </div>
              )
            })}
          </div>
        </div>

        <div className="storefront-cake-stage relative z-10 min-h-0">
          <CakeViewer
            spec={spec}
            autoRotate
            transparentBackground
            showHint={false}
            enableZoom={false}
            displayStand={immersiveBackground}
            cameraDistanceMultiplier={1.25}
            heightClassName="h-[30svh] min-h-[180px] max-h-[280px] sm:h-[32svh] sm:max-h-[320px] md:h-[420px] md:max-h-none lg:h-[calc(100vh-8rem)]"
          />
        </div>

        {immersiveBackground && (
          <aside aria-label="Ringkasan fitur platform" className="relative z-10 hidden self-center xl:block">
            <div aria-hidden="true" className="absolute -inset-x-1.5 -top-1.5 bottom-1.5 border border-white/80 bg-white/90" />
            <div className="relative bg-[#f6d2da] p-5 text-stone-900 shadow-xl shadow-stone-950/15">
              <div className="flex items-start justify-between gap-3 border-b border-stone-800/15 pb-3">
                <h2 className="text-sm font-black uppercase">Ringkasan toko</h2>
                <p className="text-xs text-stone-600">Bakery OS</p>
              </div>
              <div className="divide-y divide-dashed divide-stone-800/15">
                {[
                  { label: 'Penjualan', value: 'Kasir & laporan' },
                  { label: 'Stok', value: 'Bahan & kedaluwarsa' },
                  { label: 'Produksi', value: 'Prediksi kebutuhan' },
                  { label: 'Katalog', value: 'Halaman publik' },
                ].map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                    <span className="text-stone-600">{item.label}</span>
                    <span className="text-right font-semibold">{item.value}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 border-t border-stone-800/20 pt-4">
                <p className="text-xs font-bold uppercase tracking-wide text-stone-600">Modul toko</p>
                <p className="mt-1 font-black">Aktif sesuai kebutuhan</p>
                <NavLink to="/register-store" className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md bg-rose-700 px-3 py-3 text-sm font-black text-white shadow-[0_3px_0_#7f1d1d] transition hover:bg-rose-800">
                  Mulai sekarang<ArrowRight size={16} aria-hidden="true" />
                </NavLink>
              </div>
            </div>
          </aside>
        )}
      </div>
    </section>
  )
}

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
  const showcaseCakeSpec = useMemo(
    () => createShowcaseCakeSpec(config.landing_page.primary_color),
    [config.landing_page.primary_color],
  )

  return (
    <main>
      {!catalogOnly && (
        <CakeScrollStory
          storyContent={[
            { eyebrow: config.landing_page.tagline, title: config.landing_page.hero_title, description: config.landing_page.hero_subtitle },
            ...cakeStoryContent.slice(1),
          ]}
          spec={showcaseCakeSpec}
          primaryAction={{ label: config.landing_page.cta_text, href: '#catalog' }}
          secondaryAction={config.feature_flags.cake_3d_viewer ? { label: 'Rancang kue 3D', to: tenant.slug === 'kue-kita' ? '/3d' : `/t/${tenant.slug}/custom` } : undefined}
          primaryColor={config.landing_page.primary_color}
        />
      )}

      {(config.landing_page.phone_number || config.landing_page.address || config.landing_page.opening_hours) && (
        <section id="store-info" className="border-t border-stone-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap gap-x-8 gap-y-3 px-5 py-6 text-sm text-stone-600">
            {config.landing_page.phone_number && (
              <a href={`tel:${config.landing_page.phone_number.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-2 font-semibold text-stone-800 hover:text-amber-700">
                <Phone size={15} aria-hidden="true" />
                Telepon/WhatsApp: {config.landing_page.phone_number}
              </a>
            )}
            {config.landing_page.address && <p className="inline-flex items-center gap-2"><MapPin size={15} aria-hidden="true" />Lokasi: {config.landing_page.address}</p>}
            {config.landing_page.opening_hours && <p className="inline-flex items-center gap-2"><Clock3 size={15} aria-hidden="true" />Jam buka: {config.landing_page.opening_hours}</p>}
          </div>
        </section>
      )}

      {!catalogOnly && (
        <section className="border-y border-stone-200/80 bg-white py-14 sm:py-16">
          <div className="mx-auto max-w-7xl px-5">
            <div className="max-w-2xl">
              <p className="text-sm font-bold text-amber-700">Belanja lebih mudah</p>
              <h2 className="mt-2 text-3xl font-black text-stone-900 sm:text-4xl">Temukan pilihan yang pas untuk hari ini.</h2>
              <p className="mt-3 text-base leading-7 text-stone-600">Jelajahi produk, bandingkan informasi yang tersedia, lalu pilih dengan nyaman.</p>
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {[
                { icon: CakeSlice, title: 'Jelajahi etalase', description: 'Lihat ragam produk dan kategori yang tersedia di toko.' },
                { icon: ReceiptText, title: 'Cek harga & stok', description: 'Informasi harga dan ketersediaan ditampilkan pada setiap produk.' },
                {
                  icon: config.landing_page.phone_number ? Phone : MapPin,
                  title: config.landing_page.phone_number
                    ? 'Tanya langsung'
                    : config.landing_page.address || config.landing_page.opening_hours
                      ? 'Informasi toko'
                      : 'Pilih produk',
                  description: config.landing_page.phone_number
                    ? `Hubungi ${config.landing_page.brand_name} untuk menanyakan pilihan produk.`
                    : config.landing_page.address || config.landing_page.opening_hours
                      ? 'Lokasi dan jam operasional tersedia untuk membantu Anda merencanakan kunjungan.'
                      : 'Baca detail produk untuk membantu menentukan pilihan.',
                  href: config.landing_page.phone_number
                    ? `tel:${config.landing_page.phone_number.replace(/[^\d+]/g, '')}`
                    : config.landing_page.address || config.landing_page.opening_hours ? '#store-info' : '#catalog',
                  linkLabel: config.landing_page.phone_number
                    ? 'Hubungi toko'
                    : config.landing_page.address || config.landing_page.opening_hours
                      ? 'Lihat info toko'
                      : 'Jelajahi katalog',
                },
              ].map(({ icon: Icon, title, description, href, linkLabel }, index) => (
                <article key={title} className="storefront-depth-card rounded-3xl border border-stone-200 bg-[#fffaf5] p-6">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-amber-100 text-amber-800"><Icon size={22} aria-hidden="true" /></span>
                  <p className="mt-5 text-xs font-black uppercase tracking-[0.16em] text-amber-700">0{index + 1}</p>
                  <h3 className="mt-2 text-xl font-black text-stone-900">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-stone-600">{description}</p>
                  {href && <a href={href} className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-amber-800 hover:text-amber-950">{linkLabel}<ArrowRight size={15} aria-hidden="true" /></a>}
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      <section id="catalog" className={`mx-auto scroll-mt-24 max-w-7xl px-5 py-12 ${catalogOnly ? 'min-h-[60vh]' : ''}`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-amber-700">{config.landing_page.brand_name}</p>
            <h2 className="mt-1 text-3xl font-black text-stone-900">Pilihan di etalase</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-stone-500">Lihat detail, harga, dan ketersediaan setiap produk sebelum menentukan pilihan.</p>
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
  const [isScrolled, setIsScrolled] = useState(false)

  useEffect(() => {
    const updateScrollState = () => {
      setIsScrolled((previous) => window.scrollY > (previous ? 12 : 24))
    }

    updateScrollState()
    window.addEventListener('scroll', updateScrollState, { passive: true })
    return () => window.removeEventListener('scroll', updateScrollState)
  }, [])

  return (
    <main className="min-h-screen bg-[#103d36]">
      <header className={`sticky top-0 z-50 transition-all duration-300 motion-reduce:transition-none ${isScrolled ? 'px-3 pt-2 sm:px-5' : ''}`}>
        <div className={`mx-auto flex items-center justify-between transition-all duration-300 motion-reduce:transition-none ${isScrolled ? 'max-w-4xl rounded-full border border-white/15 bg-[#103d36]/95 px-4 py-1.5 shadow-lg shadow-stone-950/20 backdrop-blur' : 'max-w-7xl xl:max-w-[1440px] border-b border-white/15 bg-[#103d36]/90 px-5 py-4 backdrop-blur'}`}>
          <NavLink to="/" className="flex items-center gap-3">
            <div className={`grid place-items-center rounded-2xl bg-amber-500 text-lg font-black text-white transition-all duration-300 ${isScrolled ? 'h-8 w-8' : 'h-10 w-10'}`}>K</div>
            <div>
              <p className="font-black text-amber-100">Kue-Kita Platform</p>
              <p className={`text-xs text-emerald-100/65 transition-all duration-300 ${isScrolled ? 'hidden' : ''}`}>Bakery operating system</p>
            </div>
          </NavLink>
          <div className="flex items-center gap-2 sm:gap-3">
            <NavLink to="/t/kue-kita" className={`rounded-xl font-bold text-emerald-50 transition-all duration-300 hover:bg-white/10 ${isScrolled ? 'px-3 py-1.5 text-xs sm:text-sm' : 'px-4 py-2 text-sm'}`}>Lihat Demo</NavLink>
            <NavLink
              to="/3d"
              aria-label="Coba fitur kue 3D"
              title="Coba fitur kue 3D"
              className={`inline-flex items-center justify-center rounded-xl font-bold text-emerald-50 transition-all duration-300 hover:bg-white/10 ${isScrolled ? 'h-8 w-8 text-xs sm:h-auto sm:w-auto sm:px-3 sm:py-1.5 sm:text-sm' : 'h-10 w-10 text-sm sm:h-auto sm:w-auto sm:px-4 sm:py-2'}`}
            >
              <CakeSlice className="sm:hidden" size={18} aria-hidden="true" />
              <span className="hidden sm:inline">Kue 3D</span>
            </NavLink>
            <NavLink to="/register-store" className={`rounded-xl bg-amber-300 font-bold text-stone-950 transition-all duration-300 hover:bg-amber-200 ${isScrolled ? 'px-3 py-2 text-xs sm:px-4 sm:text-sm' : 'px-5 py-2.5 text-sm'}`}>Gabung Sekarang</NavLink>
          </div>
        </div>
      </header>

      <CakeScrollStory
        storyContent={platformStoryContent}
        spec={platformCakeSpec}
        primaryAction={{ label: 'Daftarkan Toko Saya', href: '/register-store' }}
        secondaryAction={{ label: 'Lihat Contoh Toko', to: '/t/kue-kita' }}
        immersiveBackground
      />

      <section className="border-b border-stone-200 bg-[#fffaf5]">
        <div className="mx-auto max-w-7xl xl:max-w-[1440px] px-5 py-16">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold text-amber-600">Dari etalase hingga operasional</p>
            <h2 className="mt-2 text-3xl font-black text-stone-900 sm:text-4xl">Pengalaman toko yang lebih jelas untuk semua.</h2>
            <p className="mt-4 text-base leading-7 text-stone-600">Mulai dari tampilan yang menarik untuk pelanggan, sampai alat bantu yang mendukung pekerjaan harian tim toko.</p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              { icon: Store, title: 'Tampilkan etalase', description: 'Susun profil toko dan katalog publik dengan identitas brand sendiri.' },
              { icon: CakeSlice, title: 'Beri ruang berkreasi', description: 'Aktifkan pengalaman custom kue 3D agar pelanggan dapat melihat rancangan dengan lebih jelas.' },
              { icon: ChartColumnIncreasing, title: 'Kelola proses harian', description: 'Pilih modul POS, stok, produksi, dan pesanan sesuai kebutuhan operasional.' },
            ].map(({ icon: Icon, title, description }, index) => (
              <article key={title} className="storefront-depth-card rounded-3xl border border-stone-200 bg-[#fffaf5] p-6">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-amber-100 text-amber-800"><Icon size={22} aria-hidden="true" /></span>
                <p className="mt-5 text-xs font-black uppercase tracking-[0.16em] text-amber-700">0{index + 1}</p>
                <h3 className="mt-2 text-xl font-black text-stone-900">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-stone-600">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-stone-200 bg-white">
        <div className="mx-auto max-w-7xl xl:max-w-[1440px] px-5 py-16">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold text-amber-600">Satu platform, modul sesuai kebutuhan</p>
            <h2 className="mt-2 text-4xl font-black text-stone-900">Semua proses toko, dalam kendali satu dashboard</h2>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: ReceiptText, title: 'POS & Role Kasir', description: 'Layani transaksi, catat penjualan, dan kurangi stok secara terkontrol.' },
              { icon: ChartColumnIncreasing, title: 'Prediksi Produksi', description: 'Kurangi roti sisa dengan rekomendasi produksi berdasarkan permintaan historis.' },
              { icon: CakeSlice, title: 'Pesanan Kue 3D', description: 'Beri pembeli visual kue custom yang jelas dan dapat diproduksi dapur.', href: '/3d' },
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

      <section className="mx-auto max-w-7xl xl:max-w-[1440px] px-5 py-16">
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

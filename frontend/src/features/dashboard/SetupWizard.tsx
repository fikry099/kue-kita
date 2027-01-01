import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, MessageCircle, Send, Sparkles, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { uploadTenantLogo } from '@/features/tenant/api'
import { useTenant } from '@/features/tenant/TenantContext'
import type { TenantConfig } from '@/features/tenant/types'
import { api, authHeaders } from '@/lib/api'
import { showErrorAlert, showSuccessAlert } from '@/lib/alerts'

const moduleOptions: Array<{
  key: keyof TenantConfig['feature_flags']
  title: string
  description: string
}> = [
  { key: 'stock_forecast', title: 'Prediksi Produksi & Stok', description: 'Rekomendasi produksi berdasarkan permintaan historis.' },
  { key: 'custom_orders', title: 'Pesanan Kue Custom', description: 'Terima dan tinjau pesanan kue custom.' },
  { key: 'cake_3d_viewer', title: 'Viewer Kue 3D', description: 'Biarkan pelanggan merancang kue dengan Three.js.' },
  { key: 'whatsapp_webhook', title: 'WhatsApp Agent', description: 'Siapkan integrasi WhatsApp untuk toko.' },
  { key: 'pos_cashier', title: 'POS & Role Kasir', description: 'Kelola transaksi penjualan dan akses kasir.' },
]

const steps = ['Profil toko', 'Pilih fitur', 'Akun kasir']
const assistantTransitionDuration = 680
type SetupChatMessage = { role: 'user' | 'assistant'; content: string }
type SetupIntakeTopic = 'products' | 'service' | 'features' | 'business_info' | 'catalog' | 'branding'
type SetupAssistantIntakeState = {
  asked_topics: SetupIntakeTopic[]
  current_question: SetupIntakeQuestion | null
}
type SetupIntakeQuestion = {
  topic: SetupIntakeTopic
  prompt: string
  input_type: 'text' | 'choice'
  choices?: string[]
}
type SetupAssistantDraft = {
  brand_name: string
  tagline: string
  phone_number: string
  address: string
  opening_hours: string
  logo_url: string
  primary_color: string
  hero_title: string
  hero_subtitle: string
  cta_text: string
  show_catalog: boolean
  feature_flags: TenantConfig['feature_flags']
}
type SetupAssistantSummary = {
  reply: string
  initialMessage: string
  draft: SetupAssistantDraft
  answers: Partial<Record<SetupIntakeTopic, string>>
}

const setupAssistantWelcome = 'Halo! Ceritakan toko yang ingin Anda bangun dalam satu pesan. Saya akan menyusun profil, lalu menampilkan formulir singkat untuk informasi yang masih diperlukan sebelum memberikan ringkasan setup.'

export function SetupWizard() {
  const { tenant, config, reloadConfig } = useTenant()
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [draft, setDraft] = useState<TenantConfig>(() => ({
    ...config,
    feature_flags: { ...config.feature_flags },
    landing_page: {
      ...config.landing_page,
      logo_url: config.landing_page.logo_url ?? '',
      phone_number: config.landing_page.phone_number ?? '',
      address: config.landing_page.address ?? '',
      opening_hours: config.landing_page.opening_hours ?? '',
    },
  }))
  const [chatMessages, setChatMessages] = useState<SetupChatMessage[]>([{ role: 'assistant', content: setupAssistantWelcome }])
  const [chatInput, setChatInput] = useState('')
  const [assistantLoading, setAssistantLoading] = useState(false)
  const [assistantUsed, setAssistantUsed] = useState(false)
  const [assistantIntakeState, setAssistantIntakeState] = useState<SetupAssistantIntakeState>({
    asked_topics: [],
    current_question: null,
  })
  const [currentQuestion, setCurrentQuestion] = useState<SetupIntakeQuestion | null>(null)
  const [answerInput, setAnswerInput] = useState('')
  const [customChoiceInput, setCustomChoiceInput] = useState('')
  const [intakeAnswers, setIntakeAnswers] = useState<Partial<Record<SetupIntakeTopic, string>>>({})
  const [setupSummary, setSetupSummary] = useState<SetupAssistantSummary | null>(null)
  const [assistantMounted, setAssistantMounted] = useState(false)
  const [assistantExpanded, setAssistantExpanded] = useState(false)
  const [setupMode, setSetupMode] = useState<'form' | 'chat'>('form')
  const [confirmedMissing, setConfirmedMissing] = useState<string[]>([])
  const [cashierEmail, setCashierEmail] = useState('')
  const [cashierPassword, setCashierPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [logoPreview, setLogoPreview] = useState('')
  const [logoUploading, setLogoUploading] = useState(false)
  const [logoDragActive, setLogoDragActive] = useState(false)
  const logoInputRef = useRef<HTMLInputElement>(null)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const closeAssistantTimerRef = useRef<number | null>(null)

  const updateLanding = (key: keyof TenantConfig['landing_page'], value: string | boolean) => {
    setDraft((current) => ({ ...current, landing_page: { ...current.landing_page, [key]: value } }))
  }

  useEffect(() => {
    return () => {
      if (logoPreview.startsWith('blob:')) URL.revokeObjectURL(logoPreview)
    }
  }, [logoPreview])

  useEffect(() => {
    if (!assistantMounted) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return

      setAssistantExpanded(false)
      closeAssistantTimerRef.current = window.setTimeout(() => setAssistantMounted(false), assistantTransitionDuration)
    }
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [assistantMounted])

  useEffect(() => {
    if (assistantMounted) chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [assistantLoading, assistantMounted, chatMessages])

  useEffect(() => () => {
    if (closeAssistantTimerRef.current !== null) window.clearTimeout(closeAssistantTimerRef.current)
  }, [])

  const openAssistant = () => {
    if (closeAssistantTimerRef.current !== null) window.clearTimeout(closeAssistantTimerRef.current)
    setAssistantMounted(true)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setAssistantExpanded(true))
    })
  }

  const closeAssistant = () => {
    if (closeAssistantTimerRef.current !== null) window.clearTimeout(closeAssistantTimerRef.current)
    setAssistantExpanded(false)
    closeAssistantTimerRef.current = window.setTimeout(() => setAssistantMounted(false), assistantTransitionDuration)
  }

  const uploadLogo = async (file?: File) => {
    if (!file) return

    setLogoPreview(URL.createObjectURL(file))
    setLogoUploading(true)

    try {
      updateLanding('logo_url', await uploadTenantLogo(file))
      setLogoPreview('')
      await showSuccessAlert('Logo toko berhasil diunggah.')
    } catch (reason) {
      setLogoPreview('')
      await showErrorAlert(reason instanceof Error ? reason.message : 'Logo gagal diunggah.')
    } finally {
      setLogoUploading(false)
      if (logoInputRef.current) logoInputRef.current.value = ''
    }
  }

  const updateFeature = (key: keyof TenantConfig['feature_flags'], value: boolean) => {
    setDraft((current) => ({ ...current, feature_flags: { ...current.feature_flags, [key]: value } }))
  }

  const requestSetupAssistant = async (
    message: string,
    answers?: Partial<Record<SetupIntakeTopic, string>>,
    latestAnswer?: { topic: SetupIntakeTopic; value: string },
  ) => {
    const response = await api<{
      reply: string
      question: SetupIntakeQuestion | null
      is_complete: boolean
      intake_state: SetupAssistantIntakeState
      draft: SetupAssistantDraft
    }>('/api/setup-assistant', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          message,
          intake_state: assistantIntakeState,
          intake_answers: answers,
          latest_answer: latestAnswer,
          draft: {
            ...draft.landing_page,
            phone_number: draft.landing_page.phone_number ?? '',
            address: draft.landing_page.address ?? '',
            opening_hours: draft.landing_page.opening_hours ?? '',
            logo_url: draft.landing_page.logo_url ?? '',
            feature_flags: draft.feature_flags,
          },
        }),
      })
    const { feature_flags, ...landingDraft } = response.draft
    setDraft((current) => ({
      ...current,
      landing_page: {
        ...current.landing_page,
        ...landingDraft,
      },
      feature_flags,
    }))
    setAssistantIntakeState(response.intake_state)
    setCurrentQuestion(response.question)
    setAnswerInput('')
    setCustomChoiceInput('')
    setAssistantUsed(true)
    if (response.is_complete || response.question === null) {
      setSetupSummary({
        reply: response.reply,
        initialMessage: message,
        draft: response.draft,
        answers: answers ?? {},
      })
      setChatMessages([{ role: 'assistant', content: response.reply }])
    } else {
      setChatMessages((current) => [...current, { role: 'assistant', content: response.reply }])
    }
  }

  const sendAssistantMessage = async (messageInput = chatInput) => {
    const message = messageInput.trim()
    if (!message || assistantLoading || assistantUsed) return

    setChatInput('')
    openAssistant()
    setChatMessages((current) => [...current, { role: 'user', content: message }])
    setAssistantLoading(true)
    try {
      await requestSetupAssistant(message)
    } catch (reason) {
      setChatMessages((current) => [
        ...current,
        { role: 'assistant', content: reason instanceof Error ? `${reason.message} Anda tetap dapat mengisi form secara manual.` : 'Asisten belum dapat menjawab. Anda tetap dapat mengisi form secara manual.' },
      ])
    } finally {
      setAssistantLoading(false)
    }
  }

  const submitIntakeAnswers = async () => {
    if (assistantLoading || !currentQuestion) return

    const answer = currentQuestion.input_type === 'choice'
      && answerInput.toLocaleLowerCase() === 'lainnya'
      ? customChoiceInput.trim()
      : answerInput.trim()
    if (!answer) {
      void showErrorAlert('Pilih salah satu opsi atau tuliskan jawaban terlebih dahulu.')
      return
    }

    const updatedAnswers = { ...intakeAnswers, [currentQuestion.topic]: answer }
    setIntakeAnswers(updatedAnswers)
    const initialMessage = chatMessages.find((item) => item.role === 'user')?.content
    if (!initialMessage) return

    setAssistantLoading(true)
    try {
      await requestSetupAssistant(initialMessage, updatedAnswers, {
        topic: currentQuestion.topic,
        value: answer,
      })
    } catch (reason) {
      setChatMessages((current) => [
        ...current,
        { role: 'assistant', content: reason instanceof Error ? `${reason.message} Jawaban formulir tetap tersimpan; silakan coba lagi.` : 'Asisten belum dapat menyusun ringkasan. Jawaban formulir tetap tersimpan; silakan coba lagi.' },
      ])
    } finally {
      setAssistantLoading(false)
    }
  }

  const missingSetupItems = [
    { key: 'review', label: 'Saya sudah memeriksa dan menyetujui profil, kontak, jam operasional, serta rekomendasi fitur di atas.' },
    ...(!draft.landing_page.logo_url ? [{ key: 'logo', label: 'Logo/foto toko belum diunggah; lanjut tanpa logo dulu.' }] : []),
    ...(!draft.landing_page.phone_number?.trim() ? [{ key: 'phone', label: 'Nomor telepon belum dicantumkan; lanjut tanpa kontak telepon.' }] : []),
    ...(!draft.landing_page.address?.trim() ? [{ key: 'address', label: 'Lokasi/alamat belum dicantumkan; lanjut tanpa alamat.' }] : []),
    ...(!draft.landing_page.opening_hours?.trim() ? [{ key: 'hours', label: 'Jam operasional belum dicantumkan; lanjut tanpa jam layanan.' }] : []),
    { key: 'catalog', label: 'Menu dan foto produk belum dimasukkan; saya akan menambahkannya nanti dari dashboard.' },
  ]
  const canContinueFromProfile = !assistantUsed
    || missingSetupItems.every((item) => confirmedMissing.includes(item.key))

  const goToFeatures = () => {
    if (logoUploading) {
      void showErrorAlert('Tunggu hingga unggahan logo selesai.')
      return
    }
    const landing = draft.landing_page
    if (![landing.brand_name, landing.tagline, landing.hero_title, landing.hero_subtitle, landing.cta_text].every((value) => value.trim())) {
      void showErrorAlert('Lengkapi nama toko, tagline, konten hero, dan teks tombol terlebih dahulu.')
      return
    }
    if (!canContinueFromProfile) {
      void showErrorAlert('Konfirmasi informasi yang belum tersedia sebelum melanjutkan.')
      return
    }
    setStep(2)
  }

  const goToCashier = () => {
    setStep(3)
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (step === 1) {
      event.preventDefault()
      goToFeatures()
      return
    }
    if (step === 2) {
      event.preventDefault()
      goToCashier()
      return
    }
    void createWorkspace(event)
  }

  const createWorkspace = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (draft.feature_flags.pos_cashier && (!cashierEmail.trim() || cashierPassword.length < 8)) {
      await showErrorAlert('Masukkan email kasir dan password minimal 8 karakter.')
      return
    }

    setSaving(true)
    try {
      await api('/api/complete-setup', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          landing_page: draft.landing_page,
          feature_flags: draft.feature_flags,
          setup_context: setupSummary
            ? {
                initial_request: setupSummary.initialMessage,
                answers: setupSummary.answers,
              }
            : undefined,
          cashier: draft.feature_flags.pos_cashier
            ? { email: cashierEmail.trim(), password: cashierPassword }
            : undefined,
        }),
      })
      await reloadConfig()
      await showSuccessAlert('Workspace toko berhasil dibuat.')
      navigate(`/t/${tenant.slug}/dashboard`, { replace: true })
    } catch (reason) {
      if (reason instanceof Error && reason.message.toLowerCase().includes('unauthenticated')) {
        await showErrorAlert('Sesi Anda berakhir. Silakan masuk kembali.')
        localStorage.removeItem('bakeagent_token')
        localStorage.removeItem('bakeagent_user')
        navigate(`/t/${tenant.slug}/login`, { replace: true })
        return
      }
      await showErrorAlert(reason instanceof Error ? reason.message : 'Workspace belum berhasil dibuat.')
      setSaving(false)
    }
  }

  const summaryFeatureLabels: Record<keyof TenantConfig['feature_flags'], string> = {
    pos_cashier: 'Kasir / POS',
    stock_forecast: 'Prediksi stok',
    custom_orders: 'Pesanan custom',
    cake_3d_viewer: 'Desain kue 3D',
    whatsapp_webhook: 'Integrasi WhatsApp',
  }
  const summaryDetails = setupSummary
    ? [
        { label: 'Nama toko', value: setupSummary.draft.brand_name },
        { label: 'Tagline', value: setupSummary.draft.tagline },
        { label: 'Nomor kontak', value: setupSummary.draft.phone_number },
        { label: 'Alamat', value: setupSummary.draft.address },
        { label: 'Jam operasional', value: setupSummary.draft.opening_hours },
        { label: 'Judul halaman toko', value: setupSummary.draft.hero_title },
      ].filter((item) => item.value.trim())
    : []
  const summaryFeatures = setupSummary
    ? (Object.keys(summaryFeatureLabels) as Array<keyof TenantConfig['feature_flags']>)
        .filter((key) => setupSummary.draft.feature_flags[key])
        .map((key) => summaryFeatureLabels[key])
    : []
  const summaryAnswerLabels: Record<SetupIntakeTopic, string> = {
    products: 'Produk utama',
    service: 'Cara melayani pesanan',
    features: 'Fitur yang dibutuhkan',
    business_info: 'Catatan kontak dan lokasi',
    catalog: 'Kesiapan katalog',
    branding: 'Warna dan nuansa visual',
  }
  const summaryAnswers = setupSummary
    ? Object.entries(setupSummary.answers)
        .filter((entry): entry is [SetupIntakeTopic, string] => Boolean(entry[1]?.trim()))
        .map(([topic, value]) => ({ label: summaryAnswerLabels[topic], value }))
    : []

  if (saving) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#fffaf5] px-5 text-center">
        <div className="rounded-3xl border border-amber-100 bg-white px-10 py-12 shadow-xl shadow-amber-100/50">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-amber-100 border-t-amber-500" />
          <h1 className="mt-6 text-2xl font-black text-stone-900">Menyiapkan workspace toko Anda...</h1>
          <p className="mt-2 text-sm text-stone-500">Menyimpan profil toko, pilihan fitur, dan akses kasir.</p>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] lg:grid lg:h-screen lg:min-h-0 lg:grid-cols-[minmax(280px,3fr)_minmax(0,7fr)] lg:overflow-hidden">
      <aside className="flex flex-col border-b border-amber-100 bg-[#fff7ed] px-5 py-6 sm:px-8 lg:sticky lg:top-0 lg:h-screen lg:min-h-0 lg:border-b-0 lg:border-r lg:px-7 lg:py-8 xl:px-10">
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col lg:max-w-none">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-700">Kue-Kita · Setup toko</p>
            <h2 className="mt-3 text-2xl font-black leading-tight text-stone-950 xl:text-3xl">Mulai dengan cara yang paling nyaman.</h2>
            <p className="mt-3 text-sm leading-6 text-stone-600">Siapkan toko sendiri lewat formulir, atau ceritakan kebutuhan toko kepada AI. Saya akan membantu mengisi profil dan menanyakan detail penting yang masih kurang.</p>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <button
              type="button"
              onClick={() => setSetupMode('form')}
              aria-pressed={setupMode === 'form'}
              className={`rounded-2xl border p-4 text-left transition ${setupMode === 'form' ? 'border-amber-400 bg-white shadow-sm' : 'border-amber-100 bg-amber-50/60 hover:border-amber-300'}`}
            >
              <span className="block text-sm font-black text-stone-900">Isi formulir sendiri</span>
              <span className="mt-1 block text-xs leading-5 text-stone-600">Atur informasi toko dan fitur secara langsung.</span>
            </button>
            <button
              type="button"
              onClick={() => setSetupMode('chat')}
              aria-pressed={setupMode === 'chat'}
              className={`rounded-2xl border p-4 text-left transition ${setupMode === 'chat' ? 'border-amber-400 bg-white shadow-sm' : 'border-amber-100 bg-amber-50/60 hover:border-amber-300'}`}
            >
              <span className="flex items-center gap-2 text-sm font-black text-stone-900"><MessageCircle size={16} className="text-amber-600" />Dibantu AI lewat chat</span>
              <span className="mt-1 block text-xs leading-5 text-stone-600">Ceritakan ide toko; AI membantu menyiapkan profil dan fitur.</span>
            </button>
          </div>

          <div className="mt-6 lg:mt-auto lg:pt-8">
            {assistantUsed ? (
              <button
                type="button"
                onClick={openAssistant}
                className="w-full rounded-2xl bg-stone-950 px-4 py-3 text-sm font-bold text-white transition hover:bg-stone-800"
              >
                {setupSummary ? 'Lihat ringkasan setup' : 'Lanjutkan chat AI'}
              </button>
            ) : setupMode === 'chat' ? (
              <>
                <label htmlFor="setup-assistant-start" className="mb-2 block text-sm font-bold text-stone-800">Ceritakan toko yang ingin Anda buat</label>
                <div className="flex items-end gap-2 rounded-2xl border border-stone-300 bg-white p-2 shadow-sm transition focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-100">
                  <textarea
                    id="setup-assistant-start"
                    value={chatInput}
                    onChange={(event) => setChatInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault()
                        void sendAssistantMessage()
                      }
                    }}
                    maxLength={1000}
                    rows={2}
                    disabled={assistantLoading}
                    placeholder="Contoh: Saya ingin membuka toko roti..."
                    className="max-h-32 min-h-12 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none disabled:cursor-wait disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => void sendAssistantMessage()}
                    disabled={assistantLoading || !chatInput.trim()}
                    aria-label="Mulai setup dengan AI"
                    className="mb-1 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-500 text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Send size={17} />
                  </button>
                </div>
                <p className="mt-2 text-xs leading-5 text-stone-500">Tekan Enter untuk mulai. Hindari mengirim password atau data rahasia.</p>
              </>
            ) : (
              <p className="rounded-2xl border border-amber-100 bg-white/70 p-4 text-xs leading-5 text-stone-600">Formulir profil toko ada di sebelah kanan. Anda bisa beralih ke bantuan AI kapan saja sebelum memulai chat.</p>
            )}
          </div>
        </div>
      </aside>
      <section className="min-h-screen w-full bg-white px-4 py-6 sm:px-8 sm:py-10 lg:h-screen lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:px-10">
        <div className="mx-auto w-full max-w-7xl">
        <div className="text-center">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-600">Setup workspace · {tenant.brand_name}</p>
          <h1 className="mt-2 text-3xl font-black text-stone-950 sm:text-4xl">Mari siapkan toko Anda</h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-stone-500">Atur identitas toko, pilih fitur yang dibutuhkan, lalu siapkan akses kasir.</p>
        </div>

        <ol aria-label="Progress onboarding" className="mx-auto mt-8 grid max-w-2xl grid-cols-3">
          {steps.map((label, index) => {
            const number = index + 1
            const active = step === number
            const complete = step > number
            return (
              <li key={label} className="relative flex flex-col items-center text-center">
                {index < steps.length - 1 && <span className={`absolute left-1/2 top-5 h-0.5 w-full ${step > number ? 'bg-amber-500' : 'bg-stone-200'}`} />}
                <span className={`relative z-10 grid h-10 w-10 place-items-center rounded-full text-sm font-black ${active || complete ? 'bg-amber-500 text-white' : 'bg-stone-100 text-stone-500'}`}>
                  {complete ? <Check size={18} strokeWidth={2.5} aria-label="Selesai" /> : number}
                </span>
                <span className={`mt-2 text-xs font-bold sm:text-sm ${active ? 'text-stone-900' : 'text-stone-500'}`}>{label}</span>
              </li>
            )
          })}
        </ol>

        <form onSubmit={handleSubmit} className="mt-8">
          {step === 1 && (
            <section aria-labelledby="profile-step-title">
              <h2 id="profile-step-title" className="text-xl font-black text-stone-900">Profil & konten landing page</h2>
              <p className="mt-1 text-sm text-stone-500">{setupMode === 'chat' ? 'Ceritakan kebutuhan toko lewat kolom di sisi kiri, atau lengkapi detail profil secara langsung di sini.' : 'Lengkapi profil toko melalui formulir ini, atau pilih bantuan AI di sisi kiri untuk memulai dengan percakapan.'}</p>

              <div className="mt-5 rounded-2xl border border-stone-200 bg-white p-4">
                <h3 className="font-bold text-stone-800">Informasi toko</h3>

              <div className="mt-6 grid gap-5 md:grid-cols-2">
                <label className="block text-sm font-bold text-stone-700">
                  Nama Brand/Toko
                  <input required maxLength={120} value={draft.landing_page.brand_name} onChange={(event) => updateLanding('brand_name', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-400" />
                </label>
                <label className="block text-sm font-bold text-stone-700">
                  Tagline
                  <input required maxLength={180} value={draft.landing_page.tagline} onChange={(event) => updateLanding('tagline', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-400" />
                </label>

                <div className="md:col-span-2">
                  <p className="text-sm font-bold text-stone-700">Foto/logo toko <span className="font-normal text-stone-400">(opsional)</span></p>
                  <div
                    onDragOver={(event) => { event.preventDefault(); setLogoDragActive(true) }}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setLogoDragActive(false)
                    }}
                    onDrop={(event) => {
                      event.preventDefault()
                      setLogoDragActive(false)
                      void uploadLogo(event.dataTransfer.files[0])
                    }}
                    className={`mt-2 flex flex-col items-center gap-5 rounded-2xl border-2 border-dashed p-5 text-center transition focus-within:ring-2 focus-within:ring-amber-400 sm:flex-row sm:text-left ${logoDragActive ? 'border-amber-500 bg-amber-50' : 'border-stone-300 bg-stone-50 hover:border-amber-400'}`}
                  >
                    <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-amber-500 text-3xl font-black text-white">
                      {logoPreview || draft.landing_page.logo_url
                        ? <img src={logoPreview || draft.landing_page.logo_url || ''} alt="Pratinjau logo toko" className="h-full w-full object-cover" />
                        : draft.landing_page.brand_name.slice(0, 1).toUpperCase() || 'T'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-stone-800">Seret dan lepas foto ke sini</p>
                      <p className="mt-1 text-sm text-stone-500">atau pilih gambar dari perangkat Anda</p>
                      <p className="mt-1 text-xs text-stone-400">JPG, PNG, atau WEBP · Maksimal 2 MB</p>
                      {logoUploading && <p role="status" className="mt-2 text-sm font-semibold text-amber-700">Mengunggah logo...</p>}
                      <input
                        ref={logoInputRef}
                        id="store-logo-upload"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={logoUploading}
                        onChange={(event) => { void uploadLogo(event.target.files?.[0]) }}
                      />
                      <label htmlFor="store-logo-upload" className={`mt-3 inline-flex items-center justify-center rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-stone-800 shadow-sm ring-1 ring-stone-200 hover:bg-stone-100 ${logoUploading ? 'cursor-wait opacity-60' : 'cursor-pointer'}`}>
                        {logoUploading ? 'Mengunggah...' : 'Pilih foto'}
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-[160px_1fr]">
                <label className="block text-sm font-bold text-stone-700">
                  Warna utama
                  <div className="mt-2 flex items-center gap-3 rounded-xl border border-stone-200 px-3 py-2">
                    <input type="color" value={draft.landing_page.primary_color} onChange={(event) => updateLanding('primary_color', event.target.value)} className="h-9 w-12 cursor-pointer border-0 bg-transparent p-0" />
                    <span className="text-sm font-medium text-stone-500">{draft.landing_page.primary_color}</span>
                  </div>
                </label>
                <label className="block text-sm font-bold text-stone-700">
                  Judul Hero
                  <input required maxLength={180} value={draft.landing_page.hero_title} onChange={(event) => updateLanding('hero_title', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-400" />
                </label>
              </div>

              <label className="mt-4 block text-sm font-bold text-stone-700">
                Subjudul/Deskripsi
                <textarea required maxLength={500} rows={3} value={draft.landing_page.hero_subtitle} onChange={(event) => updateLanding('hero_subtitle', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-400" />
              </label>
              <div className="mt-4">
                <label className="block text-sm font-bold text-stone-700">
                  Teks tombol CTA
                  <input required maxLength={80} value={draft.landing_page.cta_text} onChange={(event) => updateLanding('cta_text', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-400" />
                </label>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <label className="block text-sm font-bold text-stone-700">
                  Nomor telepon/WhatsApp <span className="font-normal text-stone-400">(opsional)</span>
                  <input type="tel" maxLength={40} value={draft.landing_page.phone_number ?? ''} onChange={(event) => updateLanding('phone_number', event.target.value)} placeholder="Contoh: 0812 3456 7890" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-400" />
                </label>
                <label className="block text-sm font-bold text-stone-700">
                  Lokasi/alamat toko <span className="font-normal text-stone-400">(opsional)</span>
                  <input maxLength={300} value={draft.landing_page.address ?? ''} onChange={(event) => updateLanding('address', event.target.value)} placeholder="Contoh: Jl. Melati No. 8, Bandung" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-400" />
                </label>
                <label className="block text-sm font-bold text-stone-700 md:col-span-2">
                  Jam operasional <span className="font-normal text-stone-400">(opsional)</span>
                  <input maxLength={180} value={draft.landing_page.opening_hours ?? ''} onChange={(event) => updateLanding('opening_hours', event.target.value)} placeholder="Contoh: Senin–Sabtu, 07.00–17.00" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-400" />
                </label>
              </div>
              </div>

              {assistantUsed && (
              <fieldset className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                <legend className="px-2 text-sm font-black text-stone-900">Konfirmasi sebelum lanjut</legend>
                <p className="mb-3 text-sm leading-5 text-stone-600">Jika informasi belum siap, pilih “lanjut nanti” agar jelas tidak terlewat.</p>
                <div className="space-y-3">
                  {missingSetupItems.map((item) => (
                    <label key={item.key} className="flex cursor-pointer items-start gap-3 text-sm leading-5 text-stone-700">
                      <input
                        type="checkbox"
                        checked={confirmedMissing.includes(item.key)}
                        onChange={(event) => setConfirmedMissing((current) => event.target.checked
                          ? [...current, item.key]
                          : current.filter((key) => key !== item.key))}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500"
                      />
                      {item.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              )}
            </section>
          )}

          {step === 2 && (
            <section aria-labelledby="features-step-title">
              <h2 id="features-step-title" className="text-xl font-black text-stone-900">Pilih fitur untuk toko</h2>
              <p className="mt-1 text-sm text-stone-500">Pilih modul yang ingin Anda gunakan. Pilihan ini bisa disesuaikan lagi nanti.</p>
              <div className="mt-6 grid gap-3 md:grid-cols-2">
                {moduleOptions.map(({ key, title, description }) => (
                  <label key={key} className={`flex cursor-pointer items-start gap-4 rounded-2xl border p-4 transition ${draft.feature_flags[key] ? 'border-amber-300 bg-amber-50/70' : 'border-stone-200 hover:border-stone-300'}`}>
                    <input type="checkbox" checked={draft.feature_flags[key]} onChange={(event) => updateFeature(key, event.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-amber-500" />
                    <span>
                      <span className="block font-bold text-stone-900">{title}</span>
                      <span className="mt-1 block text-sm leading-5 text-stone-500">{description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </section>
          )}

          {step === 3 && (
            <section aria-labelledby="cashier-step-title">
              <h2 id="cashier-step-title" className="text-xl font-black text-stone-900">Setup role kasir</h2>
              {draft.feature_flags.pos_cashier ? (
                <>
                  <p className="mt-1 text-sm text-stone-500">Buat akses kasir untuk tenant ini. Anda dapat menambah akun kasir lain nanti.</p>
                  <div className="mt-6 grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-bold text-stone-700">
                      Email kasir
                      <input required type="email" autoComplete="email" value={cashierEmail} onChange={(event) => setCashierEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-400" />
                    </label>
                    <label className="block text-sm font-bold text-stone-700">
                      Password kasir
                      <input required type="password" minLength={8} autoComplete="new-password" value={cashierPassword} onChange={(event) => setCashierPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal outline-none focus:border-amber-400" />
                      <span className="mt-1 block text-xs font-normal text-stone-500">Minimal 8 karakter.</span>
                    </label>
                  </div>
                </>
              ) : (
                <div className="mt-6 rounded-2xl border border-stone-200 bg-stone-50 p-5">
                  <p className="font-bold text-stone-900">Modul POS tidak diaktifkan</p>
                  <p className="mt-2 text-sm leading-6 text-stone-600">Akun kasir tidak dibuat. Anda bisa mengaktifkan POS dan menambahkan kasir nanti dari Dashboard.</p>
                </div>
              )}
            </section>
          )}

          <div className="mt-8 flex flex-col-reverse gap-3 border-t border-stone-100 pt-5 sm:flex-row sm:justify-between">
            {step > 1
              ? <button type="button" onClick={() => setStep((current) => current - 1)} className="rounded-xl border border-stone-200 px-5 py-3 text-sm font-bold text-stone-700 hover:bg-stone-50">Kembali</button>
              : <span />}
            {step < 3
              ? <button type="button" onClick={step === 1 ? goToFeatures : goToCashier} className="rounded-xl bg-stone-950 px-7 py-3 text-sm font-bold text-white hover:bg-stone-800">Lanjut</button>
              : <button type="submit" className="rounded-xl bg-amber-500 px-7 py-3 text-sm font-black text-white shadow-lg shadow-amber-200 hover:bg-amber-600">Buat Workspace</button>}
          </div>
        </form>

        {assistantMounted && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Chat AI untuk setup toko"
            className="fixed inset-0 z-[60] flex flex-col bg-[#fffaf5] text-stone-900"
            style={{
              clipPath: assistantExpanded
                ? 'circle(150vmax at 16% 84%)'
                : 'circle(0px at 16% 84%)',
              transition: `clip-path ${assistantTransitionDuration}ms cubic-bezier(0.22, 1, 0.36, 1)`,
            }}
          >
            <header className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-3 sm:px-8">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-amber-100 text-amber-700">
                  <Sparkles size={20} />
                </span>
                <div>
                  <h2 className="font-bold">Asisten Setup Kue-Kita</h2>
                  <p className="text-xs text-stone-500">
                    {!assistantUsed
                      ? 'Ceritakan idemu; aku bantu siapkan tokonya'
                      : currentQuestion
                        ? `Kita cari tahu yang penting saja · Pertanyaan ${assistantIntakeState.asked_topics.length} dari 3`
                        : 'Ringkasan setup toko Anda'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeAssistant}
                aria-label="Tutup chat AI"
                className="grid h-10 w-10 place-items-center rounded-full text-stone-500 transition hover:bg-stone-100 hover:text-stone-900"
              >
                <X size={21} />
              </button>
            </header>

            <div aria-live="polite" className="flex-1 overflow-y-auto px-4 py-8 sm:px-8">
              <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-end gap-8 pb-4">
                {setupSummary ? (
                  <section aria-label="Ringkasan setup toko" className="mx-auto w-full max-w-2xl rounded-3xl border border-amber-200 bg-white p-5 shadow-sm sm:p-8">
                    <div className="flex items-start gap-3">
                      <span className="mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700">
                        <Sparkles size={18} />
                      </span>
                      <p className="whitespace-pre-line text-[15px] leading-7 text-stone-800">{setupSummary.reply}</p>
                    </div>
                    <div className="mt-6 border-t border-stone-100 pt-5">
                      <h3 className="text-lg font-black text-stone-900">Ringkasan setup {setupSummary.draft.brand_name}</h3>
                      <p className="mt-1 text-sm text-stone-500">Ini rangkuman dari obrolan dan detail yang kamu berikan.</p>
                      {summaryDetails.length > 0 && (
                        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                          {summaryDetails.map((detail) => (
                            <div key={detail.label} className="rounded-xl bg-stone-50 p-3">
                              <dt className="text-xs font-semibold text-stone-500">{detail.label}</dt>
                              <dd className="mt-1 whitespace-pre-line text-sm font-medium text-stone-800">{detail.value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                      {summaryFeatures.length > 0 && (
                        <div className="mt-5">
                          <h4 className="text-sm font-bold text-stone-800">Fitur yang dipilih</h4>
                          <ul className="mt-2 flex flex-wrap gap-2">
                            {summaryFeatures.map((feature) => (
                              <li key={feature} className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">{feature}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {summaryAnswers.length > 0 && (
                        <div className="mt-5">
                          <h4 className="text-sm font-bold text-stone-800">Detail yang kamu ceritakan</h4>
                          <dl className="mt-2 space-y-2">
                            {summaryAnswers.map((answer) => (
                              <div key={answer.label} className="text-sm leading-6">
                                <dt className="inline font-semibold text-stone-700">{answer.label}: </dt>
                                <dd className="inline whitespace-pre-line text-stone-600">{answer.value}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={closeAssistant}
                      className="mt-6 w-full rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-amber-600 sm:w-auto"
                    >
                      Tutup ringkasan &amp; tinjau profil
                    </button>
                  </section>
                ) : chatMessages.map((chatMessage, index) => (
                  <div key={`${chatMessage.role}-${index}`} className={`flex gap-3 ${chatMessage.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    {chatMessage.role === 'assistant' && (
                      <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700">
                        <Sparkles size={16} />
                      </span>
                    )}
                    <p className={`max-w-[85%] whitespace-pre-line text-[15px] leading-7 ${chatMessage.role === 'user' ? 'rounded-3xl rounded-br-md bg-stone-100 px-5 py-3 text-stone-900' : 'pt-1 text-stone-800'}`}>
                      {chatMessage.content}
                    </p>
                  </div>
                ))}
                {currentQuestion && (
                  <section aria-label="Informasi setup yang masih diperlukan" className="ml-11 rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
                    <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Klarifikasi singkat</p>
                    <h3 className="mt-2 font-bold leading-6 text-stone-900">{currentQuestion.prompt}</h3>
                    {currentQuestion.input_type === 'choice' && currentQuestion.choices && (
                      <div role="group" aria-label="Pilih jawaban" className="mt-4 flex flex-wrap gap-2">
                        {currentQuestion.choices.map((choice) => (
                          <button
                            key={choice}
                            type="button"
                            onClick={() => {
                              setAnswerInput(choice)
                              if (choice.toLocaleLowerCase() === 'lainnya') setCustomChoiceInput('')
                            }}
                            disabled={assistantLoading}
                            aria-pressed={answerInput === choice}
                            className={`rounded-full border px-4 py-2 text-sm transition ${answerInput === choice ? 'border-amber-500 bg-amber-100 font-bold text-amber-900' : 'border-stone-200 bg-white text-stone-700 hover:border-amber-300'}`}
                          >
                            {choice}
                          </button>
                        ))}
                      </div>
                    )}
                    {(currentQuestion.input_type === 'text' || answerInput.toLocaleLowerCase() === 'lainnya') && (
                      <textarea
                        aria-label="Jawaban"
                        value={currentQuestion.input_type === 'choice' ? customChoiceInput : answerInput}
                        onChange={(event) => currentQuestion.input_type === 'choice'
                          ? setCustomChoiceInput(event.target.value)
                          : setAnswerInput(event.target.value)}
                        disabled={assistantLoading}
                        maxLength={500}
                        rows={3}
                        placeholder="Ceritakan dengan kata-katamu sendiri..."
                        className="mt-3 w-full resize-y rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 disabled:bg-stone-50"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => void submitIntakeAnswers()}
                      disabled={assistantLoading}
                      className="mt-4 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-amber-600 disabled:cursor-wait disabled:opacity-60"
                    >
                      Lanjutkan
                    </button>
                  </section>
                )}
                {assistantLoading && (
                  <div role="status" className="flex items-center gap-3 text-sm text-stone-500">
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-amber-100 text-amber-700"><Sparkles size={16} /></span>
                    {currentQuestion ? 'Aku sedang menyesuaikan profil dari jawabanmu...' : 'Aku sedang merangkum ceritamu dan menyiapkan profil toko...'}
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            </div>

            {!setupSummary && <footer className="border-t border-stone-200 bg-white px-4 py-4 sm:px-8">
              <div className="mx-auto max-w-3xl">
                <div className="flex items-end gap-3 rounded-3xl border border-stone-300 bg-white p-2 pl-5 shadow-sm transition focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-100">
                  <label htmlFor="setup-assistant-message" className="sr-only">Ceritakan toko yang ingin dibuat</label>
                  <textarea
                    id="setup-assistant-message"
                    value={chatInput}
                    onChange={(event) => setChatInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault()
                        void sendAssistantMessage()
                      }
                    }}
                    maxLength={1000}
                    rows={2}
                    disabled={assistantLoading || assistantUsed}
                    placeholder={assistantUsed ? 'Pesan awal sudah diterima. Lengkapi formulir setup di atas.' : 'Ceritakan toko dan fitur yang Anda butuhkan...'}
                    className="max-h-40 min-h-12 flex-1 resize-none bg-transparent py-3 text-sm outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => void sendAssistantMessage()}
                    disabled={assistantLoading || assistantUsed || !chatInput.trim()}
                    aria-label="Kirim pesan"
                    className="mb-1 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-500 text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Send size={17} />
                  </button>
                </div>
                <p className="mt-2 text-center text-xs text-stone-400">Perubahan dari chat akan memperbarui form profil. Jangan masukkan password atau data rahasia.</p>
              </div>
            </footer>}
          </div>
        )}
        </div>
      </section>
    </main>
  )
}

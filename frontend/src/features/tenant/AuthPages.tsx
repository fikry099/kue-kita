import { CakeSlice, Croissant, Eye, EyeOff, Wheat } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useTenant } from '@/features/tenant/TenantContext'
import { api, persistAuth } from '@/lib/api'
import { showErrorAlert, showSuccessAlert } from '@/lib/alerts'
import type { TenantData, User } from '@/features/tenant/types'

export function LoginPage() {
  const { tenant } = useTenant()
  const navigate = useNavigate()
  const [email, setEmail] = useState(tenant.slug === 'kue-kita' ? 'kasir@kue-kita.test' : '')
  const [password, setPassword] = useState(tenant.slug === 'kue-kita' ? 'password' : '')
  const [showPassword, setShowPassword] = useState(false)

  const submitEvent = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const data = await api<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      persistAuth(data.token, data.user, tenant.slug)
      await showSuccessAlert('Anda berhasil masuk.')
      navigate(data.user.role === 'owner' ? `/t/${tenant.slug}/dashboard` : data.user.role === 'kasir' ? `/t/${tenant.slug}/pos` : `/t/${tenant.slug}`)
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Login gagal.')
    }
  }

  return (
    <main className="grid min-h-[calc(100vh-80px)] place-items-center px-5">
      <form onSubmit={submitEvent} className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-8 shadow-xl">
        <p className="text-sm font-bold text-amber-600">Akses {tenant.brand_name}</p>
        <h1 className="mt-2 text-3xl font-black text-stone-900">Masuk ke sistem</h1>
        <label className="mt-6 block text-sm font-bold text-stone-700">Email</label>
        <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3" />
        <label className="mt-4 block text-sm font-bold text-stone-700">Password</label>
        <div className="relative mt-2">
          <input value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? 'text' : 'password'} className="w-full rounded-xl border border-stone-200 px-4 py-3 pr-12" />
          <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={showPassword} className="absolute inset-y-0 right-3 grid place-items-center text-stone-500 hover:text-stone-800">
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        <button className="mt-6 w-full rounded-xl bg-stone-900 py-3 font-bold text-white">Masuk</button>
        {tenant.slug === 'kue-kita' && <div className="mt-5 grid grid-cols-3 gap-2 text-xs">
          {[
            ['Pembeli', 'pembeli@kue-kita.test'],
            ['Kasir', 'kasir@kue-kita.test'],
            ['Owner', 'owner@kue-kita.test'],
          ].map(([label, value]) => (
            <button type="button" key={value} onClick={() => setEmail(value)} className="rounded-lg border border-stone-200 py-2 font-bold text-stone-600">{label}</button>
          ))}
        </div>}
      </form>
    </main>
  )
}

export function RegisterStorePage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'register'>('register')
  const [registerName, setRegisterName] = useState('')
  const [registerEmail, setRegisterEmail] = useState('')
  const [registerPassword, setRegisterPassword] = useState('')
  const [registerPasswordConfirmation, setRegisterPasswordConfirmation] = useState('')
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [showLoginPassword, setShowLoginPassword] = useState(false)
  const [showRegisterPassword, setShowRegisterPassword] = useState(false)
  const [showRegisterPasswordConfirmation, setShowRegisterPasswordConfirmation] = useState(false)
  const [loading, setLoading] = useState(false)

  const completeAuth = useCallback(async (auth: { token: string; user: User; tenant: TenantData }) => {
    persistAuth(auth.token, auth.user, auth.tenant.slug)
    await showSuccessAlert('Anda berhasil masuk.')
    navigate(`/t/${auth.tenant.slug}/dashboard${auth.tenant.is_setup_completed ? '' : '?setup=1'}`)
  }, [navigate])

  const submitLogin = async (event: FormEvent) => {
    event.preventDefault()
    setLoading(true)
    try {
      const auth = await api<{ token: string; user: User; tenant: TenantData }>('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      })
      persistAuth(auth.token, auth.user, auth.tenant.slug)
      await showSuccessAlert('Anda berhasil masuk.')
      const destination = auth.user.role === 'owner'
        ? `/t/${auth.tenant.slug}/dashboard${auth.tenant.is_setup_completed ? '' : '?setup=1'}`
        : auth.user.role === 'kasir'
          ? `/t/${auth.tenant.slug}/pos`
          : `/t/${auth.tenant.slug}`
      navigate(destination)
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Login gagal.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim()
    if (!googleClientId) return

    const scriptId = 'google-identity-services'
    const initializeGoogle = () => {
      const google = (window as typeof window & {
        google?: {
          accounts?: {
            id?: {
              initialize: (config: { client_id: string; callback: (response: { credential: string }) => void }) => void
              renderButton: (element: HTMLElement, config: Record<string, unknown>) => void
            }
          }
        }
      }).google
      const button = document.getElementById('google-signin-button')
      if (!google?.accounts?.id || !button) return
      google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          setLoading(true)
          try {
            const auth = await api<{ token: string; user: User; tenant: TenantData }>('/api/auth/google', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credential: response.credential }),
            })
            await completeAuth(auth)
          } catch (reason) {
            await showErrorAlert(reason instanceof Error ? reason.message : 'Login Google gagal.')
          } finally {
            setLoading(false)
          }
        },
      })
      google.accounts.id.renderButton(button, {
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        width: 320,
        text: 'continue_with',
        locale: 'id',
      })
    }

    let script = document.getElementById(scriptId) as HTMLScriptElement | null
    if (!script) {
      script = document.createElement('script')
      script.id = scriptId
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.onload = initializeGoogle
      document.head.appendChild(script)
    } else if ((window as typeof window & { google?: unknown }).google) {
      initializeGoogle()
    } else {
      script.onload = initializeGoogle
    }
  }, [completeAuth])

  const submitRegistration = async (event: FormEvent) => {
    event.preventDefault()
    setLoading(true)
    try {
      const auth = await api<{ token: string; user: User; tenant: TenantData }>('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: registerName.trim(),
          email: registerEmail.trim(),
          password: registerPassword,
          password_confirmation: registerPasswordConfirmation,
        }),
      })
      await completeAuth(auth)
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Pendaftaran owner gagal.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-white md:grid md:grid-cols-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <section className="order-2 flex min-h-screen items-start justify-center px-5 py-6 sm:px-8 md:items-center md:py-4 lg:px-12">
        <div className="w-full max-w-lg">
        <NavLink to="/" className="flex items-center gap-3 md:hidden">
          <div className="grid h-10 w-10 place-items-center rounded-2xl bg-amber-500 text-lg font-black text-white">K</div>
          <div>
            <p className="font-black text-stone-900">Kue-Kita Platform</p>
            <p className="text-xs text-stone-500">Mulai workspace toko Anda</p>
          </div>
        </NavLink>
        <h1 className="mt-5 text-3xl font-black text-stone-950">
          {mode === 'login' ? 'Masuk ke akun' : 'Daftarkan toko'}
        </h1>
        <p className="mt-2 text-sm leading-6 text-stone-500">
          {mode === 'login'
            ? 'Masuk dengan email dan password akun owner atau kasir toko Anda.'
            : 'Buat toko Anda, lalu gunakan dashboard Owner untuk mengatur profil, kasir, stok, dan fitur toko.'}
        </p>

        {mode === 'login' ? (
          <form onSubmit={submitLogin} className="mt-5 space-y-3">
            <label className="block text-sm font-bold text-stone-700">
              Email
              <input
                required
                type="email"
                autoComplete="username"
                value={loginEmail}
                onChange={(event) => setLoginEmail(event.target.value)}
                placeholder="email@toko.com"
                className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 text-sm outline-none focus:border-amber-400"
              />
            </label>
            <label className="block text-sm font-bold text-stone-700">
              Password
              <div className="relative mt-2">
                <input
                  required
                  type={showLoginPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(event) => setLoginPassword(event.target.value)}
                  placeholder="Masukkan password"
                  className="w-full rounded-xl border border-stone-200 px-4 py-3 pr-12 text-sm outline-none focus:border-amber-400"
                />
                <button type="button" onClick={() => setShowLoginPassword((visible) => !visible)} aria-label={showLoginPassword ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={showLoginPassword} className="absolute inset-y-0 right-3 grid place-items-center text-stone-500 hover:text-stone-800">
                  {showLoginPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            <button disabled={loading} className="w-full rounded-xl bg-stone-900 py-3 font-bold text-white disabled:opacity-50">
              {loading ? 'Memeriksa akun...' : 'Masuk'}
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={submitRegistration} className="grid gap-3">
              <label className="block text-sm font-bold text-stone-700">
                Nama Anda
                <input value={registerName} onChange={(event) => setRegisterName(event.target.value)} required autoComplete="name" placeholder="Nama owner" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 text-sm" />
              </label>
              <label className="block text-sm font-bold text-stone-700">
                Email owner
                <input value={registerEmail} onChange={(event) => setRegisterEmail(event.target.value)} required type="email" autoComplete="email" placeholder="email@toko.com" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 text-sm" />
              </label>
              <label className="block text-sm font-bold text-stone-700">
                Password
                <div className="relative mt-2">
                  <input value={registerPassword} onChange={(event) => setRegisterPassword(event.target.value)} required type={showRegisterPassword ? 'text' : 'password'} minLength={8} autoComplete="new-password" placeholder="Minimal 8 karakter" className="w-full rounded-xl border border-stone-200 px-4 py-3 pr-12 text-sm" />
                  <button type="button" onClick={() => setShowRegisterPassword((visible) => !visible)} aria-label={showRegisterPassword ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={showRegisterPassword} className="absolute inset-y-0 right-3 grid place-items-center text-stone-500 hover:text-stone-800">
                    {showRegisterPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              <label className="block text-sm font-bold text-stone-700">
                Konfirmasi password
                <div className="relative mt-2">
                  <input value={registerPasswordConfirmation} onChange={(event) => setRegisterPasswordConfirmation(event.target.value)} required type={showRegisterPasswordConfirmation ? 'text' : 'password'} minLength={8} autoComplete="new-password" placeholder="Ulangi password" className="w-full rounded-xl border border-stone-200 px-4 py-3 pr-12 text-sm" />
                  <button type="button" onClick={() => setShowRegisterPasswordConfirmation((visible) => !visible)} aria-label={showRegisterPasswordConfirmation ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={showRegisterPasswordConfirmation} className="absolute inset-y-0 right-3 grid place-items-center text-stone-500 hover:text-stone-800">
                    {showRegisterPasswordConfirmation ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              <button disabled={loading} className="w-full rounded-xl bg-stone-900 py-3 font-bold text-white disabled:opacity-50">
                {loading ? 'Membuat akun...' : 'Daftar'}
              </button>
            </form>

            <div className="my-3 flex items-center gap-3 text-xs text-stone-400">
              <div className="h-px flex-1 bg-stone-200" />
              atau daftar dengan Google
              <div className="h-px flex-1 bg-stone-200" />
            </div>
          </>
        )}
        <div className={mode === 'register' ? 'flex justify-center' : 'hidden'} id="google-signin-button" />
        {mode === 'register' && !(import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() && (
          <p className="mt-1 text-center text-xs text-stone-400">Google Sign-In akan aktif setelah Client ID dikonfigurasi.</p>
        )}
        {mode === 'register' && (
          <p className="mt-3 text-center text-xs leading-4 text-stone-400">Semua modul bisa diatur dari dashboard setelah workspace dibuat.</p>
        )}
        <p className="mt-4 text-center text-sm text-stone-500">
          {mode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'}{' '}
          <button
            type="button"
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            className="font-semibold text-blue-600 hover:text-blue-700 hover:underline"
          >
            {mode === 'login' ? 'Daftar' : 'Masuk'}
          </button>
        </p>
        </div>
      </section>
      <aside className="order-1 relative hidden min-h-screen overflow-hidden bg-[#6b3b27] md:flex md:items-end">
        <img src="/img-login.jpg" alt="Aneka roti segar di etalase toko" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/50 to-stone-950/25" />
        <NavLink to="/" className="absolute left-8 top-8 z-20 hidden items-center gap-3 text-white md:flex lg:left-12 lg:top-10">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-amber-500 text-lg font-black text-white">K</div>
          <div>
            <p className="font-black">Kue-Kita Platform</p>
            <p className="text-xs text-white/75">Mulai workspace toko Anda</p>
          </div>
        </NavLink>
        <div className="relative z-10 max-w-2xl px-8 py-12 text-white lg:px-14 lg:py-16">
          <div className="mb-7 flex gap-3" aria-hidden="true">
            {[Croissant, CakeSlice, Wheat].map((Icon, index) => (
              <span key={index} className="grid h-12 w-12 place-items-center rounded-2xl border border-white/20 bg-white/15 text-amber-100 backdrop-blur-sm">
                <Icon size={22} strokeWidth={1.8} />
              </span>
            ))}
          </div>
          <p className="text-xs font-black uppercase tracking-[0.24em] text-amber-200">Kue-Kita Platform</p>
          <h2 className="mt-4 text-4xl font-black leading-tight lg:text-5xl">Dari dapur kecil, tumbuh jadi toko yang hebat.</h2>
          <p className="mt-4 max-w-lg text-sm leading-6 text-white/85 lg:text-base">
            Kelola katalog, transaksi kasir, dan operasional toko roti dalam satu ruang yang mudah digunakan.
          </p>
          <div className="mt-7 flex flex-wrap gap-2">
            {[
              { label: 'Katalog digital', icon: CakeSlice },
              { label: 'POS kasir', icon: Croissant },
              { label: 'Operasional toko', icon: Wheat },
            ].map(({ label, icon: Icon }) => (
              <span key={label} className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold backdrop-blur-sm">
                <Icon size={14} aria-hidden="true" />
                {label}
              </span>
            ))}
          </div>
        </div>
      </aside>
    </main>
  )
}

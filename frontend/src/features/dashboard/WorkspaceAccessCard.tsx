import { QRCodeSVG } from 'qrcode.react'
import { showErrorAlert, showSuccessAlert } from '@/lib/alerts'

type WorkspaceAccessCardProps = {
  title: string
  path: string
  description: string
  enabled?: boolean
  disabledMessage?: string
}

export function WorkspaceAccessCard({
  title,
  path,
  description,
  enabled = true,
  disabledMessage,
}: WorkspaceAccessCardProps) {
  const url = `${window.location.origin}${path}`

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url)
      await showSuccessAlert('Link berhasil disalin.')
    } catch {
      await showErrorAlert('Link tidak dapat disalin. Salin langsung dari kolom Link halaman.')
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-5 sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-amber-600">Akses halaman</p>
          <h2 className="mt-1 text-xl font-black text-stone-900">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-stone-500">{description}</p>
          {enabled ? (
            <label className="mt-4 block text-xs font-bold text-stone-500">
              Link halaman
              <input
                readOnly
                value={url}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-xs font-normal text-stone-700"
              />
            </label>
          ) : (
            <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{disabledMessage}</p>
          )}
        </div>
        {enabled && (
          <div className="flex shrink-0 flex-col items-center gap-3 sm:w-36">
            <div className="rounded-2xl border border-stone-100 bg-white p-2">
              <QRCodeSVG value={url} size={120} level="M" marginSize={1} />
            </div>
            <span className="text-xs font-semibold text-stone-500">Pindai untuk membuka</span>
          </div>
        )}
      </div>
      {enabled && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void copyLink()}
            className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-bold text-stone-700 hover:bg-stone-50"
          >
            Salin link
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-stone-700"
          >
            Buka di tab baru
          </a>
        </div>
      )}
      {enabled && (
        <p className="mt-3 text-xs leading-5 text-stone-400">
          QR memakai alamat yang sedang dibuka. Agar bisa dipindai dari perangkat lain, gunakan domain atau alamat jaringan yang dapat dijangkau perangkat tersebut.
        </p>
      )}
    </section>
  )
}

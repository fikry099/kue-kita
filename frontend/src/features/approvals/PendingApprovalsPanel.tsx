import { useCallback, useEffect, useState } from 'react'
import { useTenant } from '@/features/tenant/TenantContext'
import { api, authHeaders } from '@/lib/api'
import { showErrorAlert, showSuccessAlert } from '@/lib/alerts'

type ApprovalMode = 'orders' | 'critical'

export function PendingApprovalsPanel({ mode }: { mode: ApprovalMode }) {
  const { tenant } = useTenant()
  const [approvals, setApprovals] = useState<any[]>([])
  const [loadFailed, setLoadFailed] = useState(false)
  const [note, setNote] = useState('')

  const endpoint = mode === 'orders' ? '/api/owner/approvals' : '/api/owner/critical-approvals'
  const loadApprovals = useCallback(() => api<{ approvals: any[] }>(endpoint, { headers: authHeaders() })
    .then((data) => {
      setApprovals(data.approvals)
      setLoadFailed(false)
    })
    .catch((reason) => {
      setLoadFailed(true)
      void showErrorAlert(reason instanceof Error ? reason.message : 'Daftar approval gagal dimuat.')
    }), [endpoint, tenant.slug])

  useEffect(() => { void loadApprovals() }, [loadApprovals])

  const decide = async (approvalId: string, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await api(`/api/owner/approvals/${approvalId}/decision`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ decision, note }),
      })
      setNote('')
      await showSuccessAlert(decision === 'APPROVED' ? 'Approval berhasil disetujui.' : 'Approval berhasil ditolak.')
      await loadApprovals()
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Keputusan approval gagal.')
    }
  }

  return (
    <section>
      {loadFailed && <p className="mt-4 rounded-xl bg-stone-100 p-3 text-sm text-stone-600">Daftar approval tidak tersedia. Coba muat ulang halaman.</p>}
      {!loadFailed && approvals.length === 0 && (
        <p className="mt-4 rounded-2xl border border-stone-200 bg-white p-5 text-stone-500">
          {mode === 'orders' ? 'Tidak ada pesanan custom yang menunggu review.' : 'Tidak ada aksi kritis yang menunggu persetujuan.'}
        </p>
      )}
      <div className="mt-4 space-y-4">
        {approvals.map((approval) => (
          <article key={approval.id} className="rounded-3xl border border-stone-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-amber-600">{approval.action_type}</p>
                <h3 className="mt-1 text-lg font-bold text-stone-900">{approval.summary_title}</h3>
                <p className="mt-1 text-sm text-stone-500">Dibuat {new Date(approval.created_at).toLocaleString('id-ID')}</p>
              </div>
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">{approval.status}</span>
            </div>
            <details className="mt-4 rounded-xl bg-stone-50 p-4">
              <summary className="cursor-pointer text-sm font-bold text-stone-700">Lihat tool args & trace</summary>
              <pre className="mt-3 overflow-auto text-xs text-stone-600">{JSON.stringify({ payload_json: approval.payload_json, tool_args_json: approval.tool_args_json, trace_json: approval.trace_json }, null, 2)}</pre>
            </details>
            <label className="mt-4 block text-sm font-bold text-stone-700">Catatan keputusan</label>
            <input value={note} onChange={(event) => setNote(event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3" placeholder="Opsional" />
            <div className="mt-4 flex gap-2">
              <button onClick={() => decide(approval.id, 'APPROVED')} className="rounded-xl bg-green-600 px-4 py-2 font-bold text-white">Approve</button>
              <button onClick={() => decide(approval.id, 'REJECTED')} className="rounded-xl bg-red-600 px-4 py-2 font-bold text-white">Reject</button>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

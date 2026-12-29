import { useEffect, useState } from 'react'
import { useTenant } from '@/features/tenant/TenantContext'
import { api, authHeaders, currency } from '@/lib/api'
import type { Product } from '@/features/tenant/types'
import { showErrorAlert, showSuccessAlert } from '@/lib/alerts'

export function PosPage() {
  const { tenant, config } = useTenant()
  const [products, setProducts] = useState<Product[]>([])
  const [cart, setCart] = useState<Record<number, number>>({})
  const [receipt, setReceipt] = useState<any>(null)
  const [catalogError, setCatalogError] = useState('')

  useEffect(() => {
    api<{ products: Product[] }>('/api/catalog')
      .then((data) => {
        setProducts(data.products)
        setCatalogError('')
      })
      .catch((reason) => {
        const message = reason instanceof Error ? reason.message : 'Katalog gagal dimuat.'
        setCatalogError(message)
        void showErrorAlert(message)
      })
  }, [tenant.slug])

  const total = products.reduce((sum, product) => sum + Number(product.price) * (cart[product.id] || 0), 0)

  const changeQuantity = (product: Product, quantity: number) => {
    setCart((current) => {
      const next = { ...current }
      if (quantity <= 0) delete next[product.id]
      else next[product.id] = Math.min(quantity, product.current_stock)
      return next
    })
  }

  const checkout = async () => {
    setReceipt(null)
    try {
      const items = Object.entries(cart).map(([productId, quantity]) => ({
        product_id: Number(productId),
        quantity,
      }))
      const data = await api<{ receipt: any }>('/api/pos/checkout', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ items }),
      })
      setReceipt(data.receipt)
      setCart({})
      await showSuccessAlert(`Pembayaran berhasil. Nomor struk: ${data.receipt.number}`)
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Transaksi gagal.')
      return
    }

    try {
      const catalog = await api<{ products: Product[] }>('/api/catalog')
      setProducts(catalog.products)
      setCatalogError('')
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Katalog gagal diperbarui.'
      setCatalogError(message)
      await showErrorAlert(`Transaksi berhasil, tetapi stok terbaru gagal dimuat: ${message}`)
    }
  }

  return (
    <main className="mx-auto grid max-w-7xl gap-6 px-5 py-8 lg:grid-cols-[1fr_340px]">
      <section>
        <div className="rounded-2xl p-5 text-white" style={{ backgroundColor: config.pos_theme.header_color }}>
          <p className="text-sm font-bold text-amber-600">Point of Sale</p>
          <h1 className="mt-1 text-3xl font-black">{tenant.brand_name} · Kasir</h1>
        </div>
        {catalogError && <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Katalog kasir belum tersedia atau belum diperbarui. Muat ulang halaman untuk mencoba kembali.</p>}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => (
            <article key={product.id} className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-stone-400">{product.category}</p>
                  <h2 className="mt-2 font-bold text-stone-900">{product.name}</h2>
                </div>
                <span className="rounded-full bg-stone-100 px-2 py-1 text-xs font-bold text-stone-600">{product.current_stock}</span>
              </div>
              <p className="mt-4 text-lg font-black" style={{ color: config.pos_theme.accent_color }}>{currency(Number(product.price))}</p>
              <div className="mt-4 flex items-center justify-between">
                <button onClick={() => changeQuantity(product, (cart[product.id] || 0) - 1)} className="grid h-9 w-9 place-items-center rounded-lg bg-stone-100 font-black">-</button>
                <strong>{cart[product.id] || 0}</strong>
                <button onClick={() => changeQuantity(product, (cart[product.id] || 0) + 1)} disabled={(cart[product.id] || 0) >= product.current_stock} style={{ backgroundColor: config.pos_theme.accent_color }} className="grid h-9 w-9 place-items-center rounded-lg font-black text-white disabled:opacity-40">+</button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <aside style={{ backgroundColor: config.pos_theme.header_color }} className="h-fit rounded-3xl bg-stone-900 p-6 text-white shadow-xl">
        <h2 className="text-xl font-bold">Keranjang</h2>
        <div className="mt-5 space-y-3">
          {products.filter((product) => cart[product.id]).map((product) => (
            <div key={product.id} className="flex justify-between text-sm">
              <span>{cart[product.id]}x {product.name}</span>
              <strong>{currency(Number(product.price) * cart[product.id])}</strong>
            </div>
          ))}
          {Object.keys(cart).length === 0 && <p className="text-sm text-stone-400">Belum ada item.</p>}
        </div>
        <div className="mt-6 border-t border-stone-700 pt-5">
          <div className="flex items-end justify-between">
            <span className="text-sm text-stone-300">Total</span>
            <strong className="text-2xl">{currency(total)}</strong>
          </div>
          <button onClick={checkout} disabled={total === 0} style={{ backgroundColor: config.pos_theme.accent_color }} className="mt-5 w-full rounded-xl py-3 font-bold text-white disabled:opacity-40">Selesaikan Transaksi</button>
        </div>
        {receipt && (
          <div className="mt-5 rounded-2xl bg-green-950 p-4 text-sm text-green-200">
            <p className="font-bold">Nomor struk</p>
            <p className="mt-1">{receipt.number}</p>
          </div>
        )}
      </aside>
    </main>
  )
}

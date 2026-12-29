import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { CakeSlice, ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react'
import { uploadProductImage } from '@/features/tenant/api'
import type { Product } from '@/features/tenant/types'
import { api, authHeaders, currency } from '@/lib/api'
import { confirmAction, showErrorAlert, showSuccessAlert } from '@/lib/alerts'

type ProductForm = {
  name: string
  category: string
  price: string
  cost_price: string
  current_stock: string
  description: string
  image_url: string
}

const emptyForm: ProductForm = {
  name: '',
  category: 'kue',
  price: '',
  cost_price: '',
  current_stock: '0',
  description: '',
  image_url: '',
}

const formatCurrencyField = (value: string) => {
  if (!value) return ''
  const amount = Number(value)
  if (!Number.isFinite(amount)) return ''
  const formatted = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(amount)
  return value.endsWith('.') && !formatted.includes(',') ? `${formatted},` : formatted
}

export function ProductManagementPanel() {
  const [products, setProducts] = useState<Product[]>([])
  const [form, setForm] = useState<ProductForm>(emptyForm)
  const [editingProductId, setEditingProductId] = useState<number | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [imagePreview, setImagePreview] = useState('')
  const [imageUploading, setImageUploading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const detailCloseButtonRef = useRef<HTMLButtonElement>(null)

  const fetchProducts = useCallback(async () => {
    const result = await api<{ products: Product[] }>('/api/owner/products', { headers: authHeaders() })
    return result.products
  }, [])

  useEffect(() => {
    let active = true
    fetchProducts()
      .then((loadedProducts) => {
        if (active) setProducts(loadedProducts)
      })
      .catch((reason) => {
        if (active) {
          setLoadFailed(true)
          void showErrorAlert(reason instanceof Error ? reason.message : 'Daftar produk gagal dimuat.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [fetchProducts])

  const loadProducts = async () => {
    setLoading(true)
    setLoadFailed(false)
    try {
      setProducts(await fetchProducts())
    } catch (reason) {
      setLoadFailed(true)
      await showErrorAlert(reason instanceof Error ? reason.message : 'Daftar produk gagal dimuat.')
    } finally {
      setLoading(false)
    }
  }

  const updateForm = (key: keyof ProductForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const updateCurrencyField = (key: 'price' | 'cost_price', value: string) => {
    const normalized = value.replace(/[^\d,.]/g, '').replace(/\./g, '').replace(',', '.')
    if (/^\d*(\.\d{0,2})?$/.test(normalized)) updateForm(key, normalized)
  }

  const resetForm = () => {
    setForm(emptyForm)
    setEditingProductId(null)
    setImagePreview('')
  }

  useEffect(() => {
    if (!isFormOpen) return

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving && !imageUploading) {
        setIsFormOpen(false)
        setForm(emptyForm)
        setEditingProductId(null)
      }
    }

    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [imageUploading, isFormOpen, saving])

  useEffect(() => () => {
    if (imagePreview.startsWith('blob:')) URL.revokeObjectURL(imagePreview)
  }, [imagePreview])

  useEffect(() => {
    if (!selectedProduct) return

    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedProduct(null)
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    detailCloseButtonRef.current?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [selectedProduct])

  const openNewProduct = () => {
    resetForm()
    setIsFormOpen(true)
  }

  const uploadImage = async (file?: File) => {
    if (!file) return
    const previewUrl = URL.createObjectURL(file)
    setImagePreview(previewUrl)
    setImageUploading(true)
    try {
      const imageUrl = await uploadProductImage(file)
      setForm((current) => ({ ...current, image_url: imageUrl }))
      setImagePreview(imageUrl)
      await showSuccessAlert('Foto produk berhasil diunggah.')
    } catch (reason) {
      setImagePreview(form.image_url)
      await showErrorAlert(reason instanceof Error ? reason.message : 'Foto produk gagal diunggah.')
    } finally {
      setImageUploading(false)
    }
  }

  const editProduct = (product: Product) => {
    setForm({
      name: product.name,
      category: product.category,
      price: String(product.price),
      cost_price: product.cost_price == null ? '' : String(product.cost_price),
      current_stock: String(product.current_stock),
      description: product.description ?? '',
      image_url: product.image_url ?? '',
    })
    setImagePreview(product.image_url ?? '')
    setEditingProductId(product.id)
    setIsFormOpen(true)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    const payload = {
      name: form.name.trim(),
      category: form.category.trim(),
      price: Number(form.price),
      cost_price: Number(form.cost_price),
      current_stock: Number(form.current_stock),
      description: form.description.trim() || null,
      image_url: form.image_url.trim() || null,
    }

    try {
      const path = editingProductId
        ? `/api/owner/products/${editingProductId}`
        : '/api/owner/products'
      await api<{ product: Product }>(path, {
        method: editingProductId ? 'PATCH' : 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      })
      await showSuccessAlert(editingProductId ? 'Perubahan produk berhasil disimpan.' : 'Produk berhasil ditambahkan.')
      resetForm()
      setIsFormOpen(false)
      await loadProducts()
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Produk gagal disimpan.')
    } finally {
      setSaving(false)
    }
  }

  const deleteProduct = async (product: Product) => {
    if (!await confirmAction('Hapus produk?', `Produk "${product.name}" akan dihapus.`)) return
    try {
      await api(`/api/owner/products/${product.id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      })
      await showSuccessAlert('Produk berhasil dihapus.')
      if (editingProductId === product.id) {
        resetForm()
        setIsFormOpen(false)
      }
      await loadProducts()
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Produk gagal dihapus.')
    }
  }

  return (
    <section>
      <div className="rounded-3xl border border-stone-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-amber-600">Produk toko</p>
            <h2 className="mt-1 text-2xl font-black text-stone-900">Daftar Katalog</h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-stone-100 px-3 py-1 text-sm font-bold text-stone-600">{products.length} produk</span>
            <button type="button" onClick={openNewProduct} className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-3 text-sm font-bold text-white hover:bg-stone-700">
              <Plus size={18} />
              Tambah Produk
            </button>
          </div>
        </div>
        <p className="mt-2 text-sm text-stone-500">Produk aktif akan tampil di katalog Landing Page dan dapat dipakai pada POS.</p>

        {loading ? (
          <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Memuat produk">
            <span className="sr-only">Memuat daftar produk...</span>
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} aria-hidden="true" className="overflow-hidden rounded-3xl border border-stone-200 bg-white">
                <div className="aspect-[4/3] animate-pulse bg-stone-100" />
                <div className="p-4">
                  <div className="h-5 w-3/4 animate-pulse rounded bg-stone-200" />
                  <div className="mt-3 h-4 w-1/3 animate-pulse rounded bg-stone-100" />
                  <div className="mt-5 flex gap-2">
                    <div className="h-7 w-16 animate-pulse rounded-lg bg-stone-100" />
                    <div className="h-7 w-16 animate-pulse rounded-lg bg-stone-100" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-5 py-10 text-center">
            <CakeSlice className="mx-auto text-stone-400" size={36} aria-hidden="true" />
            <p className="mt-3 font-bold text-stone-800">{loadFailed ? 'Daftar produk belum tersedia' : 'Belum ada produk'}</p>
            <p className="mt-1 text-sm text-stone-500">{loadFailed ? 'Coba muat ulang halaman untuk mengambil data produk.' : 'Tambahkan kue pertama untuk mulai mengisi katalog toko.'}</p>
          </div>
        ) : (
          <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {products.map((product) => {
              return (
                <article key={product.id} className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
                  <button
                    type="button"
                    onClick={() => setSelectedProduct(product)}
                    aria-label={`Lihat detail ${product.name}`}
                    className="block w-full text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-amber-200"
                  >
                    <div className="grid aspect-[4/3] place-items-center overflow-hidden bg-amber-50 text-amber-700">
                      {product.image_url
                        ? <img src={product.image_url} alt="" className="h-full w-full object-cover" />
                        : <CakeSlice size={64} strokeWidth={1.8} aria-hidden="true" />}
                    </div>
                    <div className="px-4 pb-3 pt-4">
                      <h3 className="truncate text-lg font-bold text-stone-900">{product.name}</h3>
                      <p className="mt-1 text-base font-black text-stone-800">{currency(Number(product.price))}</p>
                    </div>
                  </button>
                  <div className="flex gap-2 px-4 pb-4">
                      <button type="button" onClick={() => editProduct(product)} className="inline-flex items-center gap-1 rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-200">
                        <Pencil size={13} /> Edit
                      </button>
                      <button type="button" onClick={() => void deleteProduct(product)} className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100">
                        <Trash2 size={13} /> Hapus
                      </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
        <p className="mt-4 text-xs leading-5 text-stone-500">Produk yang sudah memiliki riwayat penjualan tidak dapat dihapus agar laporan transaksi tetap utuh.</p>
      </div>

      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-stone-950/60 p-4 backdrop-blur-sm"
          onClick={() => setSelectedProduct(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-detail-title"
            className="relative my-auto grid w-full max-w-3xl overflow-hidden rounded-3xl bg-white shadow-2xl md:grid-cols-2"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="relative grid min-h-64 place-items-center bg-amber-50 text-amber-700 md:min-h-[420px]">
              {selectedProduct.image_url
                ? <img src={selectedProduct.image_url} alt={selectedProduct.name} className="absolute inset-0 h-full w-full object-cover" />
                : <CakeSlice size={80} strokeWidth={1.8} aria-hidden="true" />}
            </div>
            <div className="relative p-6 sm:p-8">
              <button
                ref={detailCloseButtonRef}
                type="button"
                onClick={() => setSelectedProduct(null)}
                aria-label="Tutup detail produk"
                className="absolute right-4 top-4 rounded-full bg-white p-2 text-stone-600 shadow-sm transition hover:bg-stone-100"
              >
                <X size={20} aria-hidden="true" />
              </button>
              <p className="text-xs font-bold uppercase tracking-widest text-amber-700">{selectedProduct.category}</p>
              <h2 id="product-detail-title" className="mt-2 pr-8 text-2xl font-black text-stone-900">{selectedProduct.name}</h2>
              <p className="mt-4 text-2xl font-black text-stone-900">{currency(Number(selectedProduct.price))}</p>
              <div className="mt-5 border-t border-stone-100 pt-4">
                <h3 className="text-sm font-bold text-stone-800">Deskripsi</h3>
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-stone-600">
                  {selectedProduct.description || 'Belum ada deskripsi katalog.'}
                </p>
              </div>
              <div className="mt-5">
                <h3 className="text-sm font-bold text-stone-800">Stok tersedia</h3>
                <p className={`mt-2 text-sm font-semibold ${selectedProduct.current_stock > 0 ? 'text-green-700' : 'text-red-700'}`}>
                  {selectedProduct.current_stock} produk
                </p>
              </div>
              <div className="mt-5 rounded-2xl bg-stone-50 p-4">
                <h3 className="text-sm font-bold text-stone-800">Ringkasan laba kotor</h3>
                {selectedProduct.cost_price == null ? (
                  <p className="mt-2 text-sm text-stone-500">Harga modal belum diisi.</p>
                ) : (
                  <>
                    <p className="mt-2 text-sm text-stone-600">Harga modal: {currency(Number(selectedProduct.cost_price))}</p>
                    <p className={`mt-1 text-sm font-bold ${Number(selectedProduct.price) >= Number(selectedProduct.cost_price) ? 'text-green-700' : 'text-red-700'}`}>
                      Laba kotor: {currency(Number(selectedProduct.price) - Number(selectedProduct.cost_price))}
                    </p>
                    {Number(selectedProduct.price) > 0 && (
                      <p className="mt-1 text-sm text-stone-600">
                        Margin: {(((Number(selectedProduct.price) - Number(selectedProduct.cost_price)) / Number(selectedProduct.price)) * 100).toFixed(1)}%
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-stone-950/50 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="product-form-title" className="w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="grid grid-cols-1 lg:grid-cols-[4fr_6fr]">
              <div className="flex flex-col border-b border-stone-200 bg-stone-50 p-4 sm:p-6 lg:border-b-0 lg:border-r">
                <label
                  htmlFor="product-image-upload"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault()
                    void uploadImage(event.dataTransfer.files[0])
                  }}
                  className={`relative flex min-h-64 flex-1 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed text-center transition lg:min-h-[360px] ${imageUploading ? 'cursor-wait border-amber-400 bg-amber-50' : 'border-stone-300 bg-white hover:border-amber-400 hover:bg-amber-50/40'}`}
                >
                  <input
                    id="product-image-upload"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={imageUploading}
                    onChange={(event) => {
                      void uploadImage(event.target.files?.[0])
                      event.target.value = ''
                    }}
                  />
                  {imagePreview ? (
                    <img src={imagePreview} alt="Pratinjau foto produk" className="absolute inset-0 h-full w-full object-cover" />
                  ) : (
                    <div className="px-4">
                      <ImagePlus className="mx-auto text-stone-400" size={40} aria-hidden="true" />
                      <p className="mt-3 font-bold text-stone-700">Seret foto ke sini</p>
                      <p className="mt-1 text-sm text-stone-500">atau klik untuk memilih gambar</p>
                    </div>
                  )}
                  {imagePreview && (
                    <div className="absolute inset-x-0 bottom-0 bg-stone-950/65 px-3 py-3 text-white">
                      <p className="text-sm font-bold">{imageUploading ? 'Mengunggah foto...' : 'Klik atau seret untuk mengganti foto'}</p>
                      <p className="mt-1 text-xs text-white/80">JPG, PNG, WEBP · Maksimal 5 MB</p>
                    </div>
                  )}
                </label>
                {!imagePreview && <p className="mt-3 text-center text-xs text-stone-500">JPG, PNG, WEBP · Maksimal 5 MB</p>}
                {imagePreview && (
                  <button type="button" disabled={imageUploading || saving} onClick={() => { setImagePreview(''); setForm((current) => ({ ...current, image_url: '' })) }} className="mt-3 w-full rounded-xl px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed">
                    Hapus foto
                  </button>
                )}
              </div>

              <form onSubmit={submit} className="p-6 sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-amber-600">{editingProductId ? 'Perbarui katalog' : 'Katalog toko'}</p>
                  <h2 id="product-form-title" className="mt-1 text-2xl font-black text-stone-900">{editingProductId ? 'Edit Produk' : 'Tambah Produk'}</h2>
                  <p className="mt-2 text-sm text-stone-500">Lengkapi informasi kue yang akan ditampilkan di katalog toko.</p>
                </div>
                <button type="button" disabled={saving || imageUploading} onClick={() => { setIsFormOpen(false); resetForm() }} aria-label="Tutup form produk" className="rounded-xl p-2 text-stone-500 hover:bg-stone-100 disabled:cursor-not-allowed">
                  <X size={20} />
                </button>
              </div>

              <label className="mt-5 block text-sm font-bold text-stone-700">
                Nama produk
                <input autoFocus required maxLength={120} value={form.name} onChange={(event) => updateForm('name', event.target.value)} placeholder="Contoh: Bolu Cokelat Lumer" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
              </label>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-bold text-stone-700">
                  Kategori
                  <input required maxLength={80} list="product-categories" value={form.category} onChange={(event) => updateForm('category', event.target.value)} placeholder="Kue" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
                  <datalist id="product-categories">
                    <option value="roti" />
                    <option value="kue" />
                    <option value="pastry" />
                    <option value="cookies" />
                    <option value="donat" />
                    <option value="dessert" />
                  </datalist>
                </label>
                <label className="block text-sm font-bold text-stone-700">
                  Stok tersedia
                  <input required type="number" min="0" step="1" value={form.current_stock} onChange={(event) => updateForm('current_stock', event.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
                </label>
                <label className="block text-sm font-bold text-stone-700">
                  Harga jual
                  <input required type="text" inputMode="decimal" value={formatCurrencyField(form.price)} onChange={(event) => updateCurrencyField('price', event.target.value)} placeholder="40.000" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
                </label>
                <label className="block text-sm font-bold text-stone-700">
                  Harga modal per produk
                  <input required type="text" inputMode="decimal" value={formatCurrencyField(form.cost_price)} onChange={(event) => updateCurrencyField('cost_price', event.target.value)} placeholder="22.000" className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
                  <span className="mt-1 block text-xs font-normal text-stone-500">Biaya bahan dan pembuatan satu produk.</span>
                </label>
              </div>

              <label className="mt-4 block text-sm font-bold text-stone-700">
                Deskripsi singkat
                <textarea maxLength={500} rows={2} value={form.description} onChange={(event) => updateForm('description', event.target.value)} placeholder="Ceritakan rasa, tekstur, ukuran, atau momen yang cocok untuk kue ini." className="mt-2 w-full rounded-xl border border-stone-200 px-4 py-3 font-normal" />
                <span className="mt-1 block text-xs font-normal text-stone-500">Maksimal 500 karakter, ditampilkan di katalog toko.</span>
              </label>

              <div className="mt-7 flex flex-col-reverse justify-end gap-3 sm:flex-row">
                <button type="button" disabled={saving || imageUploading} onClick={() => { setIsFormOpen(false); resetForm() }} className="rounded-xl border border-stone-200 px-5 py-3 font-bold text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed">
                  Batal
                </button>
                <button disabled={saving || imageUploading} className="inline-flex items-center justify-center gap-2 rounded-xl bg-stone-900 px-5 py-3 font-bold text-white hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60">
                  {editingProductId ? <Pencil size={17} /> : <Plus size={18} />}
                  {imageUploading ? 'Mengunggah foto...' : saving ? 'Menyimpan...' : editingProductId ? 'Simpan Perubahan' : 'Tambah Produk'}
                </button>
              </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

import { useMemo, useState } from 'react'
import { CakeViewer } from '@/features/cake3d/CakeCustomizer'
import type { CakeSpec } from '@/features/cake3d/types'

const icingColors = ['#F8C8DC', '#FFF5E4', '#B5EAD7', '#C7CEEA']

export function OwnerCakeViewerPanel() {
  const [tierCount, setTierCount] = useState(2)
  const [icingColor, setIcingColor] = useState(icingColors[0])

  const spec = useMemo<CakeSpec>(() => ({
    version: '1.0',
    title: 'Pratinjau Kue Custom',
    tiers: [
      { level: 1, diameter_cm: 20, height_cm: 10, icing_color: icingColor, flavor: 'vanilla' },
      ...(tierCount >= 2 ? [{ level: 2, diameter_cm: 14, height_cm: 8, icing_color: '#FFF5E4', flavor: 'chocolate' }] : []),
      ...(tierCount === 3 ? [{ level: 3, diameter_cm: 10, height_cm: 7, icing_color: '#B5EAD7', flavor: 'red velvet' }] : []),
    ],
    toppings: [{ type: 'strawberry', count: 8 }, { type: 'macaron', count: 4 }],
    topper_text: '',
    side_texts: [],
    character_topper: { enabled: false, description: '', parts: [] },
    allergen_notes: [],
    budget_limit: 0,
  }), [icingColor, tierCount])

  return (
    <section>
      <div className="mb-5">
        <p className="text-sm font-bold text-amber-600">Pratinjau internal</p>
        <p className="mt-2 text-sm text-stone-500">Lihat bentuk kue custom tanpa meninggalkan dashboard owner.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        <aside className="h-fit rounded-3xl border border-stone-200 bg-white p-5">
          <label className="block text-sm font-bold text-stone-700">Jumlah tingkat</label>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[1, 2, 3].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setTierCount(count)}
                className={`rounded-xl py-3 text-sm font-bold ${tierCount === count ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}
              >
                {count} tingkat
              </button>
            ))}
          </div>

          <label className="mt-6 block text-sm font-bold text-stone-700">Warna icing</label>
          <div className="mt-3 flex gap-3">
            {icingColors.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Pilih warna icing ${color}`}
                aria-pressed={icingColor === color}
                onClick={() => setIcingColor(color)}
                className={`h-10 w-10 rounded-full border-2 ${icingColor === color ? 'border-stone-800' : 'border-stone-200'}`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </aside>

        <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white p-4">
          <CakeViewer spec={spec} />
          <div className="flex items-center justify-between px-3 pb-2 pt-4">
            <p className="text-sm font-semibold text-stone-700">{spec.title}</p>
            <p className="text-xs font-bold uppercase tracking-widest text-stone-400">Model 3D</p>
          </div>
        </div>
      </div>
    </section>
  )
}

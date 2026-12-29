import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { useTenant } from '@/features/tenant/TenantContext'
import { api, appUser, authHeaders, currency } from '@/lib/api'
import { showErrorAlert, showSuccessAlert } from '@/lib/alerts'
import type { CakeSpec } from '@/features/cake3d/types'

function addGeneratedCharacterTopper(scene: THREE.Scene, topper: CakeSpec['character_topper'], cakeTopY: number) {
  if (!topper.enabled) return

  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.045, 0.9, 12),
    new THREE.MeshStandardMaterial({ color: '#B88754', roughness: 0.8 })
  )
  stick.position.y = cakeTopY + 0.35
  scene.add(stick)

  topper.parts.forEach((part) => {
    const geometry = {
      sphere: () => new THREE.SphereGeometry(1, 20, 16),
      cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
      cone: () => new THREE.ConeGeometry(0.5, 1, 16),
    }[part.shape]()
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: part.color, roughness: 0.55 })
    )
    mesh.position.set(part.position[0], cakeTopY + part.position[1], part.position[2])
    mesh.scale.set(part.scale[0], part.scale[1], part.scale[2])
    scene.add(mesh)
  })
}

function createInscriptionTexture(text: string, aspectRatio: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.round(canvas.width / aspectRatio)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D context is unavailable for cake inscriptions.')

  const lines = text.split(/\r?\n/).slice(0, 3)
  let fontSize = Math.min(160, canvas.height / (lines.length * 1.3))
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.lineJoin = 'round'
  while (fontSize > 24) {
    context.font = `bold ${fontSize}px Georgia, serif`
    if (lines.every((line) => context.measureText(line).width <= canvas.width * 0.9)) break
    fontSize -= 2
  }

  const lineHeight = fontSize * 1.15
  const firstLineY = canvas.height / 2 - ((lines.length - 1) * lineHeight) / 2
  context.font = `bold ${fontSize}px Georgia, serif`
  context.lineWidth = Math.max(4, fontSize * 0.12)
  context.strokeStyle = '#4b2e24'
  context.fillStyle = '#fffaf1'
  lines.forEach((line, index) => {
    const y = firstLineY + index * lineHeight
    context.strokeText(line, canvas.width / 2, y, canvas.width * 0.9)
    context.fillText(line, canvas.width / 2, y, canvas.width * 0.9)
  })

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function createInscriptionMaterial(text: string, width: number, height: number) {
  return new THREE.MeshBasicMaterial({
    map: createInscriptionTexture(text, width / height),
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  })
}

function addTopInscription(scene: THREE.Scene, text: string, radius: number, topY: number) {
  const width = radius * 1.45
  const height = radius * 0.52
  const inscription = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    createInscriptionMaterial(text, width, height)
  )
  inscription.rotation.x = -Math.PI / 2
  inscription.position.set(0, topY + 0.02, radius * 0.2)
  inscription.renderOrder = 2
  scene.add(inscription)
}

function addSideInscription(scene: THREE.Scene, text: string, radius: number, bottomY: number, tierHeight: number) {
  const arc = 1.25
  const height = Math.min(0.42, tierHeight * 0.48)
  const width = radius * arc
  const geometry = new THREE.CylinderGeometry(
    radius + 0.015,
    radius + 0.015,
    height,
    48,
    1,
    true,
    -arc / 2,
    arc
  )
  const inscription = new THREE.Mesh(geometry, createInscriptionMaterial(text, width, height))
  inscription.position.y = bottomY + tierHeight / 2
  inscription.renderOrder = 2
  scene.add(inscription)
}

export function CakeViewer({ spec }: { spec: CakeSpec }) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!hostRef.current) return

    const host = hostRef.current
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#e3ebe5')
    const camera = new THREE.PerspectiveCamera(38, host.clientWidth / host.clientHeight, 0.1, 100)
    camera.position.set(5, 4.5, 9)
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.1
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.setSize(host.clientWidth, host.clientHeight)
    renderer.domElement.style.touchAction = 'none'
    host.appendChild(renderer.domElement)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(0, 1.8, 0)
    controls.enableDamping = true
    controls.enablePan = false
    controls.minDistance = 6
    controls.maxDistance = 18
    controls.minPolarAngle = 0.15
    controls.maxPolarAngle = Math.PI - 0.15
    controls.update()

    scene.add(new THREE.HemisphereLight('#ffffff', '#9d795d', 1.25))
    const key = new THREE.DirectionalLight('#fff5e8', 2.6)
    key.position.set(4, 8, 6)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.camera.left = -8
    key.shadow.camera.right = 8
    key.shadow.camera.top = 8
    key.shadow.camera.bottom = -8
    key.shadow.camera.near = 0.1
    key.shadow.camera.far = 24
    key.shadow.bias = -0.0003
    key.shadow.normalBias = 0.025
    scene.add(key)

    const fill = new THREE.DirectionalLight('#dcecff', 0.65)
    fill.position.set(-5, 4, -4)
    scene.add(fill)

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: '#f7f0e5', roughness: 0.96 })
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.025
    floor.receiveShadow = true
    scene.add(floor)

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.32, 0.2, 64),
      new THREE.MeshStandardMaterial({ color: '#d9b892', roughness: 0.62 })
    )
    base.position.y = 0.1
    base.castShadow = true
    base.receiveShadow = true
    scene.add(base)

    let levelY = 0.2
    let topTierRadius = 0
    let topTierTopY = levelY
    const toppingItems = spec.toppings
      .flatMap((topping) => Array.from({ length: Math.min(topping.count, 6) }, () => topping.type))
      .slice(0, 6)

    spec.tiers.forEach((tier) => {
      const radius = tier.diameter_cm / 8
      const height = tier.height_cm / 6
      const edge = Math.min(0.1, radius * 0.045, height * 0.12)
      const cake = new THREE.Mesh(
        new THREE.LatheGeometry([
          new THREE.Vector2(0, 0),
          new THREE.Vector2(radius - edge, 0),
          new THREE.Vector2(radius - edge * 0.35, edge * 0.3),
          new THREE.Vector2(radius, edge),
          new THREE.Vector2(radius, height - edge),
          new THREE.Vector2(radius - edge * 0.25, height - edge * 0.2),
          new THREE.Vector2(radius - edge, height),
          new THREE.Vector2(0, height),
        ], 64),
        new THREE.MeshStandardMaterial({ color: tier.icing_color, roughness: 0.68 })
      )
      cake.position.y = levelY
      cake.castShadow = true
      cake.receiveShadow = true
      scene.add(cake)

      const icingRim = new THREE.Mesh(
        new THREE.TorusGeometry(radius - edge * 1.8, 0.045, 10, 64),
        new THREE.MeshStandardMaterial({ color: tier.icing_color, roughness: 0.58 })
      )
      icingRim.rotation.x = Math.PI / 2
      icingRim.position.y = levelY + height - 0.035
      icingRim.castShadow = true
      icingRim.receiveShadow = true
      scene.add(icingRim)

      const sideText = (spec.side_texts ?? []).find((item) => item.tier_level === tier.level)
      if (sideText?.text.trim()) {
        addSideInscription(scene, sideText.text, radius, levelY, height)
      }

      toppingItems.forEach((toppingType, toppingIndex) => {
        if (toppingIndex > 5) return
        const angle = (toppingIndex / 6) * Math.PI * 2
        const berry = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 16, 16),
          new THREE.MeshStandardMaterial({ color: toppingType === 'strawberry' ? '#e85d75' : '#7fcdbb', roughness: 0.45 })
        )
        berry.position.set(Math.cos(angle) * (radius * 0.72), levelY + height + 0.12, Math.sin(angle) * (radius * 0.72))
        berry.castShadow = true
        berry.receiveShadow = true
        scene.add(berry)
      })
      topTierRadius = radius
      topTierTopY = levelY + height
      levelY += height
    })
    if (spec.topper_text?.trim() && topTierRadius > 0) {
      addTopInscription(scene, spec.topper_text, topTierRadius, topTierTopY)
    }
    addGeneratedCharacterTopper(scene, spec.character_topper, levelY)

    const modelHeight = levelY + (spec.character_topper.enabled ? 2.5 : 0)
    const modelCenterY = modelHeight / 2
    controls.target.set(0, modelCenterY, 0)
    camera.position.set(0, modelCenterY + 6, 10.5)
    controls.update()

    let frame = 0
    const animate = () => {
      frame = requestAnimationFrame(animate)
      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    const handleResize = () => {
      camera.aspect = host.clientWidth / host.clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(host.clientWidth, host.clientHeight)
    }
    window.addEventListener('resize', handleResize)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', handleResize)
      controls.dispose()
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose()
          const materials = Array.isArray(object.material) ? object.material : [object.material]
          materials.forEach((material) => {
            material.map?.dispose()
            material.dispose()
          })
        }
      })
      renderer.dispose()
      host.removeChild(renderer.domElement)
    }
  }, [spec])

  return (
    <div ref={hostRef} className="relative h-[430px] w-full touch-none cursor-grab overflow-hidden rounded-3xl bg-[#e3ebe5] active:cursor-grabbing">
      <p className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full bg-white/85 px-3 py-1.5 text-xs font-medium text-stone-500 shadow-sm">
        Seret untuk memutar ke segala arah
      </p>
    </div>
  )
}

const defaultTiers: CakeSpec['tiers'] = [
  { level: 1, diameter_cm: 20, height_cm: 10, icing_color: '#F8C8DC', flavor: 'vanilla' },
  { level: 2, diameter_cm: 14, height_cm: 8, icing_color: '#FFF5E4', flavor: 'chocolate' },
  { level: 3, diameter_cm: 10, height_cm: 7, icing_color: '#B5EAD7', flavor: 'red velvet' },
]

const flavorLabels: Record<string, string> = {
  vanilla: 'Vanila',
  chocolate: 'Cokelat',
  'red velvet': 'Red velvet',
  strawberry: 'Stroberi',
  matcha: 'Matcha',
}

const toppingLabels: Record<string, string> = {
  strawberry: 'Stroberi',
  macaron: 'Macaron',
}

const allergenLabels: Record<string, string> = {
  dairy: 'Susu',
  gluten: 'Gluten',
  egg: 'Telur',
  nuts: 'Kacang',
  soy: 'Kedelai',
}

function createDefaultSpec(): CakeSpec {
  return {
    version: '1.0',
    title: '2-Tier Custom Cake',
    tiers: defaultTiers.slice(0, 2),
    toppings: [{ type: 'strawberry', count: 8 }, { type: 'macaron', count: 4 }],
    topper_text: 'Happy 21st!',
    side_texts: [],
    character_topper: { enabled: false, description: '', parts: [] },
    allergen_notes: ['dairy', 'gluten'],
    budget_limit: 350000,
  }
}

function resizeTiers(count: number, current: CakeSpec['tiers']): CakeSpec['tiers'] {
  return defaultTiers.slice(0, count).map((template, index) => ({
    ...template,
    icing_color: current[index]?.icing_color ?? template.icing_color,
    flavor: current[index]?.flavor ?? template.flavor,
  }))
}

export function CustomCakePage() {
  const { config } = useTenant()
  const [spec, setSpec] = useState<CakeSpec>(createDefaultSpec)
  const [prompt, setPrompt] = useState('')
  const [hasGeneratedDesign, setHasGeneratedDesign] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [draftUrl, setDraftUrl] = useState('')
  const [draftId, setDraftId] = useState('')

  const tierCountValue = spec.tiers.length
  const budget = spec.budget_limit
  const topper = spec.topper_text
  const nextSideTextTier = spec.tiers.find((tier) => !spec.side_texts.some((sideText) => sideText.tier_level === tier.level))
  const primaryColor = spec.tiers[0]?.icing_color ?? '#F8C8DC'
  const estimated = 120000 + tierCountValue * 70000 + spec.toppings.length * 25000

  const generateDesign = async () => {
    setGenerating(true)
    try {
      const data = await api<{ spec: CakeSpec }>('/api/custom-cakes/generate', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          prompt: prompt.trim(),
          budget_limit: budget,
          ...(hasGeneratedDesign ? {
            current_spec: {
              ...spec,
              side_texts: spec.side_texts.filter((sideText) => sideText.text.trim()),
            },
          } : {}),
        }),
      })
      setSpec(data.spec)
      setHasGeneratedDesign(true)
      setDraftUrl('')
      setDraftId('')
      await showSuccessAlert('Desain kue berhasil dibuat.')
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Desain AI gagal dibuat.')
    } finally {
      setGenerating(false)
    }
  }

  const saveDraft = async () => {
    setSaving(true)
    try {
      const data = await api<{ draft: { id: string }; url: string }>('/api/custom-cakes/draft', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          custom_spec_json: spec,
          original_prompt: prompt.trim() || spec.title,
          estimated_price: estimated,
          source_channel: 'web',
        }),
      })
      setDraftUrl(data.url)
      setDraftId(data.draft.id)
      await showSuccessAlert('Draft kue berhasil disimpan.')
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Draft gagal dibuat.')
    } finally {
      setSaving(false)
    }
  }

  const submitOrder = async () => {
    try {
      const response = await api<{ status: string }>('/api/custom-cakes/' + draftId + '/submit', {
        method: 'POST',
        headers: authHeaders(),
      })
      setDraftId('')
      await showSuccessAlert(`Pesanan dikirim untuk ditinjau toko (${response.status}).`)
    } catch (reason) {
      await showErrorAlert(reason instanceof Error ? reason.message : 'Pengiriman pesanan gagal.')
    }
  }

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:py-10">
      <header className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Kreasi kue 3D</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">Rancang Kue Impian</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">Ceritakan kue dan figurine yang kamu inginkan. AI akan menyusun rancangan yang bisa kamu sesuaikan.</p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,6fr)_minmax(0,4fr)]">
        <aside className="order-2 h-fit rounded-3xl border border-stone-200/80 bg-white p-5 shadow-sm sm:p-6 lg:order-2">
          <div className="border-b border-stone-100 pb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-700">Desain dengan AI</p>
            <label htmlFor="cake-design-prompt" className="mt-2 block text-sm font-bold text-stone-800">Ceritakan desain kuemu</label>
            <textarea
              id="cake-design-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              maxLength={900}
              rows={6}
              placeholder="Contoh: Kue cokelat 3 tingkat, tulisan Selamat Ulang Tahun di atas, dan Nadia 17 di sisi depan tingkat kedua."
              className="mt-3 min-h-36 w-full resize-y rounded-2xl border border-stone-200 bg-stone-50/60 px-4 py-3 text-sm leading-6 text-stone-800 outline-none transition placeholder:text-stone-400 focus:border-amber-400 focus:bg-white focus:ring-4 focus:ring-amber-100"
            />
            <div className="mt-2 flex items-center justify-between gap-3">
              <p className="text-xs leading-5 text-stone-500">Tulisan "di atas" masuk ke permukaan tingkat teratas; "sisi tingkat kedua" berarti sisi depan tingkat kedua dari bawah.</p>
              <span className="shrink-0 text-[11px] tabular-nums text-stone-400">{prompt.length}/900</span>
            </div>
            {hasGeneratedDesign && <p className="mt-2 text-xs leading-5 text-amber-800">Prompt berikutnya akan mengoreksi desain saat ini dan mempertahankan detail yang tidak disebutkan.</p>}
            <p className="mt-2 text-xs leading-5 text-stone-500">Figurine AI dirender sebagai model 3D sederhana dan dapat diputar di pratinjau.</p>
            <button
              type="button"
              onClick={() => void generateDesign()}
              disabled={generating || prompt.trim().length < 8}
              className="mt-4 w-full rounded-2xl bg-amber-500 py-3.5 font-bold text-white shadow-sm transition hover:bg-amber-600 focus:outline-none focus:ring-4 focus:ring-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {generating ? 'Membuat desain...' : 'Buat desain dengan Gemini'}
            </button>
          </div>

          <div className="pt-5">
          <label className="block text-sm font-bold text-stone-800">Jumlah tingkat</label>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[1, 2, 3].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setSpec((current) => ({
                  ...current,
                  title: `${count}-Tier Custom Cake`,
                  tiers: resizeTiers(count, current.tiers),
                  side_texts: current.side_texts.filter((sideText) => sideText.tier_level <= count),
                }))}
                className={`rounded-xl py-3 font-bold ${tierCountValue === count ? 'bg-amber-500 text-white' : 'bg-stone-100 text-stone-600'}`}
              >
                {count} Tier
              </button>
            ))}
          </div>
          <label className="mt-6 block text-sm font-bold text-stone-700">Warna icing utama</label>
          <div className="mt-3 flex gap-3">
            {['#F8C8DC', '#FFF5E4', '#B5EAD7', '#C7CEEA'].map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Pilih warna icing ${color}`}
                aria-pressed={primaryColor === color}
                onClick={() => setSpec((current) => ({
                  ...current,
                  tiers: current.tiers.map((tier, index) => index === 0 ? { ...tier, icing_color: color } : tier),
                }))}
                className={`h-10 w-10 rounded-full border-4 ${primaryColor === color ? 'border-stone-800' : 'border-white shadow'}`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
          <label htmlFor="cake-top-inscription" className="mt-6 block text-sm font-bold text-stone-700">Tulisan di atas tingkat teratas</label>
          <input
            id="cake-top-inscription"
            value={topper}
            maxLength={40}
            onChange={(event) => setSpec((current) => ({ ...current, topper_text: event.target.value }))}
            className="mt-3 w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-400"
          />
          <p className="mt-2 text-xs leading-5 text-stone-500">Tulisan ditempatkan pada permukaan mendatar tingkat paling atas.</p>
          <div className="mt-6">
            <p className="text-sm font-bold text-stone-700">Tulisan di sisi depan tingkat</p>
            <div className="mt-3 space-y-3">
              {spec.side_texts.map((sideText, index) => (
                <div key={`${sideText.tier_level}-${index}`} className="flex gap-2">
                  <select
                    aria-label={`Tingkat tulisan sisi ${index + 1}`}
                    value={sideText.tier_level}
                    onChange={(event) => setSpec((current) => ({
                      ...current,
                      side_texts: current.side_texts.map((item, itemIndex) => itemIndex === index
                        ? { ...item, tier_level: Number(event.target.value) }
                        : item),
                    }))}
                    className="w-28 rounded-xl border border-stone-200 bg-white px-3 py-3 text-sm"
                  >
                    {spec.tiers.map((tier) => (
                      <option
                        key={tier.level}
                        value={tier.level}
                        disabled={spec.side_texts.some((item, itemIndex) => itemIndex !== index && item.tier_level === tier.level)}
                      >
                        Tingkat {tier.level}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={`Tulisan sisi tingkat ${sideText.tier_level}`}
                    value={sideText.text}
                    maxLength={40}
                    placeholder="Contoh: Nadia 17"
                    onChange={(event) => setSpec((current) => ({
                      ...current,
                      side_texts: current.side_texts.map((item, itemIndex) => itemIndex === index
                        ? { ...item, text: event.target.value }
                        : item),
                    }))}
                    className="min-w-0 flex-1 rounded-xl border border-stone-200 px-3 py-3 text-sm outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    aria-label={`Hapus tulisan sisi tingkat ${sideText.tier_level}`}
                    onClick={() => setSpec((current) => ({
                      ...current,
                      side_texts: current.side_texts.filter((_, itemIndex) => itemIndex !== index),
                    }))}
                    className="rounded-xl border border-stone-200 px-3 text-sm font-bold text-stone-500 hover:bg-stone-50"
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </div>
            {nextSideTextTier && (
              <button
                type="button"
                onClick={() => setSpec((current) => {
                  const tier = current.tiers.find((item) => !current.side_texts.some((sideText) => sideText.tier_level === item.level))
                  return tier
                    ? { ...current, side_texts: [...current.side_texts, { tier_level: tier.level, text: '' }] }
                    : current
                })}
                className="mt-3 rounded-xl border border-stone-200 px-4 py-2 text-sm font-bold text-stone-700 hover:bg-stone-50"
              >
                Tambah tulisan sisi
              </button>
            )}
          </div>
          <label className="mt-6 block text-sm font-bold text-stone-700">Budget: {currency(budget)}</label>
          <input type="range" min="0" max="2000000" step="25000" value={budget} onChange={(event) => setSpec((current) => ({ ...current, budget_limit: Number(event.target.value) }))} className="mt-3 w-full accent-amber-500" />
          </div>
          <div className="mt-6 rounded-2xl bg-stone-900 p-5 text-white">
            <p className="text-sm text-stone-300">Estimasi harga</p>
            <p className="mt-1 text-2xl font-black">{currency(estimated)}</p>
            <p className={`mt-2 text-sm ${estimated <= budget ? 'text-green-300' : 'text-red-300'}`}>{estimated <= budget ? 'Masuk dalam budget' : 'Di atas budget'}</p>
          </div>
          {config.feature_flags.custom_orders
            ? <button onClick={saveDraft} disabled={saving} className="mt-4 w-full rounded-xl bg-amber-500 py-3 font-bold text-white disabled:opacity-60">{saving ? 'Menyimpan...' : 'Simpan Draft Kue'}</button>
            : <p className="mt-4 rounded-xl bg-stone-100 p-3 text-sm text-stone-600">Penyimpanan pesanan custom sedang dinonaktifkan oleh toko.</p>}
          {draftUrl && <p className="mt-3 break-all rounded-xl bg-stone-50 p-3 text-sm text-stone-700">Link draft: {draftUrl}</p>}
          {draftId && config.feature_flags.custom_orders && appUser()?.tenant_slug === window.location.pathname.match(/^\/t\/([^/]+)/)?.[1] && appUser()?.role === 'customer' && <button onClick={submitOrder} className="mt-3 w-full rounded-xl border border-stone-300 py-3 font-bold text-stone-800">Kirim untuk Review Toko</button>}
        </aside>
        <section className="order-1 overflow-hidden rounded-3xl border border-stone-200/80 bg-white p-3 shadow-sm sm:p-4 lg:sticky lg:top-24 lg:order-1 lg:self-start">
          <div className="flex items-center justify-between px-2 pb-3 sm:px-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-stone-400">Pratinjau langsung</p>
              <p className="mt-1 text-sm font-semibold text-stone-700">Seret model untuk melihat dari berbagai sudut</p>
            </div>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">3D</span>
          </div>
          <CakeViewer spec={spec} />
          <div className="flex flex-col gap-2 px-3 pb-2 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-stone-500">
              <p>Tulisan atas: <strong className="text-stone-800">{topper || 'Belum diisi'}</strong></p>
              {spec.side_texts.filter((sideText) => sideText.text.trim()).map((sideText) => (
                <p key={sideText.tier_level} className="mt-1">Sisi tingkat {sideText.tier_level}: <strong className="text-stone-800">{sideText.text}</strong></p>
              ))}
              <p className="mt-1">Rasa: <strong className="text-stone-800">{spec.tiers.map((tier) => flavorLabels[tier.flavor] ?? tier.flavor).join(', ')}</strong></p>
              <p className="mt-1">Dekorasi: <strong className="text-stone-800">{spec.toppings.filter((topping) => topping.count > 0).map((topping) => `${toppingLabels[topping.type] ?? topping.type} (${topping.count})`).join(', ') || 'Tanpa dekorasi'}</strong></p>
              {spec.character_topper.enabled && <p className="mt-1">Figurine AI: <strong className="text-stone-800">{spec.character_topper.description}</strong></p>}
              {spec.allergen_notes.length > 0 && <p className="mt-1">Potensi alergen (perlu verifikasi): <strong className="text-stone-800">{spec.allergen_notes.map((allergen) => allergenLabels[allergen] ?? allergen).join(', ')}</strong></p>}
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-stone-400">Kue parametrik + figurine AI</p>
          </div>
        </section>
      </div>
    </main>
  )
}

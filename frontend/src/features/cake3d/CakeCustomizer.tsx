import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { useTenant } from '@/features/tenant/TenantContext'
import { api, appUser, authHeaders, currency } from '@/lib/api'
import { showErrorAlert, showSuccessAlert } from '@/lib/alerts'
import type { CakeSpec } from '@/features/cake3d/types'

function addGeneratedCharacterTopper(parent: THREE.Object3D, topper: CakeSpec['character_topper'], cakeTopY: number) {
  if (!topper.enabled) return

  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.045, 0.9, 12),
    new THREE.MeshStandardMaterial({ color: '#B88754', roughness: 0.8 })
  )
  stick.position.y = cakeTopY + 0.35
  parent.add(stick)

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
    parent.add(mesh)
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

function spongeColorForFlavor(flavor: string) {
  const normalized = flavor.toLowerCase()
  if (normalized.includes('chocolate') || normalized.includes('cocoa')) return '#65402f'
  if (normalized.includes('strawberry') || normalized.includes('red velvet')) return '#b84b55'
  if (normalized.includes('lemon')) return '#e8d36e'
  if (normalized.includes('pistachio') || normalized.includes('matcha')) return '#a2ad69'
  return '#efd5a2'
}

function createCrossSectionTexture(frosting: string, flavor: string, radius: number, height: number) {
  const scale = 240
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(radius * 2 * scale)
  canvas.height = Math.round(height * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D context is unavailable for the cake cross-section.')

  const width = canvas.width
  const canvasHeight = canvas.height
  const coat = 0.045 * scale
  const innerWidth = width - coat * 2
  const innerHeight = canvasHeight - coat
  const fillingHeight = innerHeight * 0.085
  const spongeHeight = (innerHeight - fillingHeight * 2) / 3
  const sponge = spongeColorForFlavor(flavor)

  context.fillStyle = frosting
  context.fillRect(0, 0, width, canvasHeight)

  let y = coat
  for (let layer = 0; layer < 3; layer += 1) {
    context.fillStyle = sponge
    context.fillRect(coat, y, innerWidth, spongeHeight + 1)

    const crumbCount = Math.round((innerWidth * spongeHeight) / 110)
    for (let crumb = 0; crumb < crumbCount; crumb += 1) {
      const x = coat + ((crumb * 73 + layer * 29) % Math.max(1, Math.floor(innerWidth)))
      const crumbY = y + ((crumb * 47 + layer * 13) % Math.max(1, Math.floor(spongeHeight)))
      context.fillStyle = crumb % 2 ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.12)'
      context.beginPath()
      context.ellipse(x, crumbY, 1.4, 1, (crumb % 5) * 0.4, 0, Math.PI * 2)
      context.fill()
    }

    const bakedEdge = context.createLinearGradient(0, y, 0, y + spongeHeight)
    bakedEdge.addColorStop(0, 'rgba(0,0,0,0)')
    bakedEdge.addColorStop(1, 'rgba(0,0,0,0.14)')
    context.fillStyle = bakedEdge
    context.fillRect(coat, y, innerWidth, spongeHeight)
    y += spongeHeight

    if (layer < 2) {
      context.fillStyle = '#c9354a'
      context.fillRect(coat, y, innerWidth, fillingHeight)
      context.fillStyle = 'rgba(255,255,255,0.2)'
      context.fillRect(coat, y + fillingHeight * 0.18, innerWidth, fillingHeight * 0.16)
      y += fillingHeight
    }
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function addTopInscription(parent: THREE.Object3D, text: string, radius: number, topY: number) {
  const width = radius * 1.45
  const height = radius * 0.52
  const inscription = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    createInscriptionMaterial(text, width, height)
  )
  inscription.rotation.x = -Math.PI / 2
  inscription.position.set(0, topY + 0.02, radius * 0.2)
  inscription.renderOrder = 2
  parent.add(inscription)
}

function addSideInscription(parent: THREE.Object3D, text: string, radius: number, bottomY: number, tierHeight: number) {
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
  parent.add(inscription)
}

export function CakeViewer({
  spec,
  autoRotate = false,
  backgroundColor = '#e3ebe5',
  transparentBackground = false,
  showHint = true,
  enableZoom = true,
  displayStand = false,
  cameraDistanceMultiplier = 1,
  splitProgress = 0,
  sliceExitProgress = 0,
  heightClassName = 'h-[430px]',
}: {
  spec: CakeSpec
  autoRotate?: boolean
  backgroundColor?: string
  transparentBackground?: boolean
  showHint?: boolean
  enableZoom?: boolean
  displayStand?: boolean
  cameraDistanceMultiplier?: number
  splitProgress?: number
  sliceExitProgress?: number
  heightClassName?: string
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const splitProgressRef = useRef(splitProgress)
  const sliceExitProgressRef = useRef(sliceExitProgress)

  useEffect(() => {
    splitProgressRef.current = splitProgress
  }, [splitProgress])

  useEffect(() => {
    sliceExitProgressRef.current = sliceExitProgress
  }, [sliceExitProgress])

  useEffect(() => {
    if (!hostRef.current) return

    const host = hostRef.current
    const scene = new THREE.Scene()
    scene.background = transparentBackground ? null : new THREE.Color(backgroundColor)
    const camera = new THREE.PerspectiveCamera(38, host.clientWidth / host.clientHeight, 0.1, 100)
    camera.position.set(5, 4.5, 9)
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: transparentBackground })
    if (transparentBackground) renderer.setClearColor(0x000000, 0)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.1
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.setSize(host.clientWidth, host.clientHeight)
    renderer.domElement.style.touchAction = 'none'
    host.appendChild(renderer.domElement)
    const controls = new OrbitControls(camera, renderer.domElement)
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    controls.target.set(0, 1.8, 0)
    controls.enableDamping = true
    controls.autoRotate = false
    controls.enableZoom = enableZoom
    controls.enablePan = false
    controls.minDistance = 6
    controls.maxDistance = 18 * cameraDistanceMultiplier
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

    const floorMaterial = transparentBackground
      ? new THREE.ShadowMaterial({ color: '#47392c', opacity: 0.22 })
      : new THREE.MeshStandardMaterial({ color: '#f7f0e5', roughness: 0.96 })
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), floorMaterial)
    floor.rotation.x = -Math.PI / 2
    floor.position.y = displayStand ? -0.74 : -0.025
    floor.receiveShadow = true
    scene.add(floor)

    const cakeAssembly = new THREE.Group()
    if (displayStand) {
      cakeAssembly.position.y = 0.18
      const standMaterial = new THREE.MeshStandardMaterial({ color: '#81a39a', roughness: 0.38, metalness: 0.06 })
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.75, 0.18, 80), standMaterial)
      plate.position.y = 0
      plate.castShadow = true
      plate.receiveShadow = true
      cakeAssembly.add(plate)

      const support = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 1.05, 0.68, 64), standMaterial)
      support.position.y = -0.39
      support.castShadow = true
      support.receiveShadow = true
      cakeAssembly.add(support)

      const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.58, 0.18, 64), standMaterial)
      foot.position.y = -0.82
      foot.castShadow = true
      foot.receiveShadow = true
      cakeAssembly.add(foot)
    }
    scene.add(cakeAssembly)

    const baseRadius = Math.max(3.2, (spec.tiers[0]?.diameter_cm ?? 20) / 8 + 0.45)
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(baseRadius, baseRadius + 0.12, 0.2, 64),
      new THREE.MeshStandardMaterial({ color: '#d9b892', roughness: 0.62 })
    )
    base.position.y = 0.1
    base.castShadow = true
    base.receiveShadow = true
    cakeAssembly.add(base)

    const cake = new THREE.Group()
    const cakeSlice = new THREE.Group()
    cakeAssembly.add(cake, cakeSlice)

    let levelY = 0.2
    let topTierRadius = 0
    let topTierHeight = 0
    let topTierBottom = levelY
    const toppingItems = spec.toppings.filter((topping) => topping.count > 0)

    spec.tiers.forEach((tier, tierIndex) => {
      const radius = tier.diameter_cm / 8
      const height = tier.height_cm / 6
      const edge = Math.min(0.1, radius * 0.045, height * 0.12)
      const profile = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(radius - edge, 0),
        new THREE.Vector2(radius - edge * 0.35, edge * 0.3),
        new THREE.Vector2(radius, edge),
        new THREE.Vector2(radius, height - edge),
        new THREE.Vector2(radius - edge * 0.25, height - edge * 0.2),
        new THREE.Vector2(radius - edge, height),
        new THREE.Vector2(0, height),
      ]
      const crossSection = createCrossSectionTexture(tier.icing_color, tier.flavor, radius, height)
      const cutShape = new THREE.Shape()
      cutShape.moveTo(0, 0)
      cutShape.lineTo(radius - edge, 0)
      cutShape.lineTo(radius - edge * 0.35, edge * 0.3)
      cutShape.lineTo(radius, edge)
      cutShape.lineTo(radius, height - edge)
      cutShape.lineTo(radius - edge * 0.25, height - edge * 0.2)
      cutShape.lineTo(radius - edge, height)
      cutShape.lineTo(0, height)
      cutShape.closePath()
      const cutGeometry = new THREE.ShapeGeometry(cutShape)
      const cutPositions = cutGeometry.attributes.position
      const cutUvs = cutGeometry.attributes.uv
      for (let vertex = 0; vertex < cutPositions.count; vertex += 1) {
        cutUvs.setXY(
          vertex,
          cutPositions.getX(vertex) / radius,
          cutPositions.getY(vertex) / height,
        )
      }
      cutUvs.needsUpdate = true

      const tierCake = new THREE.Mesh(
        new THREE.LatheGeometry(profile, 64, Math.PI / 4, Math.PI * 1.5),
        new THREE.MeshStandardMaterial({ color: tier.icing_color, roughness: 0.68 }),
      )
      tierCake.position.y = levelY
      tierCake.castShadow = true
      tierCake.receiveShadow = true
      cake.add(tierCake)

      const sliceCake = new THREE.Mesh(
        new THREE.LatheGeometry(profile, 64, -Math.PI / 4, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: tier.icing_color, roughness: 0.68 }),
      )
      sliceCake.position.y = levelY
      sliceCake.castShadow = true
      sliceCake.receiveShadow = true
      cakeSlice.add(sliceCake)

      for (const angle of [-Math.PI / 4, Math.PI / 4]) {
        const cutFace = new THREE.Mesh(
          cutGeometry,
          new THREE.MeshBasicMaterial({ map: crossSection, side: THREE.DoubleSide, toneMapped: false }),
        )
        cutFace.rotation.y = angle - Math.PI / 2
        cutFace.position.y = levelY
        cutFace.renderOrder = 1
        cake.add(cutFace)
      }

      const icingRim = new THREE.Mesh(
        new THREE.TorusGeometry(radius - edge * 1.8, 0.045, 10, 64, Math.PI * 1.5),
        new THREE.MeshStandardMaterial({ color: tier.icing_color, roughness: 0.58 }),
      )
      icingRim.rotation.x = Math.PI / 2
      icingRim.geometry.rotateZ(Math.PI * 0.75)
      icingRim.position.y = levelY + height - 0.035
      icingRim.castShadow = true
      icingRim.receiveShadow = true
      cake.add(icingRim)

      const dripDecoration = toppingItems.find((topping) => topping.type === 'drip')
      if (dripDecoration) {
        const dripCount = 5 + dripDecoration.count * 2
        const dripMaterial = new THREE.MeshStandardMaterial({ color: tier.icing_color, roughness: 0.48 })
        for (let dripIndex = 0; dripIndex < dripCount; dripIndex += 1) {
          const angle = (dripIndex / dripCount) * Math.PI * 2
          const dripLength = 0.18 + (dripIndex % 3) * 0.045 + dripDecoration.count * 0.035
          const drip = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), dripMaterial)
          const x = Math.cos(angle) * (radius - 0.025)
          const z = Math.sin(angle) * (radius - 0.025)
          drip.scale.set(0.82, 0.72 + dripLength, 0.82)
          drip.position.set(
            x,
            levelY + height - edge * 0.55 - dripLength * 0.42,
            z,
          )
          drip.castShadow = true
          drip.receiveShadow = true
          ;(z > 0 && Math.abs(x) <= z ? cakeSlice : cake).add(drip)
        }
      }

      const sliceRim = new THREE.Mesh(
        new THREE.TorusGeometry(radius - edge * 1.8, 0.045, 10, 64, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: tier.icing_color, roughness: 0.58 }),
      )
      sliceRim.geometry.rotateZ(Math.PI / 4)
      sliceRim.rotation.x = Math.PI / 2
      sliceRim.position.y = levelY + height - 0.035
      sliceRim.castShadow = true
      sliceRim.receiveShadow = true
      cakeSlice.add(sliceRim)

      const sideText = (spec.side_texts ?? []).find((item) => item.tier_level === tier.level)
      if (sideText?.text.trim()) {
        addSideInscription(cake, sideText.text, radius, levelY, height)
      }

      if (tierIndex === spec.tiers.length - 1) {
        toppingItems.forEach(({ type, count }) => {
          if (type === 'drip') return

          for (let toppingIndex = 0; toppingIndex < count; toppingIndex += 1) {
            const angle = (toppingIndex / Math.max(count, 1)) * Math.PI * 2 + Math.PI / 8
            const x = Math.cos(angle) * radius * (type === 'sprinkles' ? 0.72 : 0.62)
            const z = Math.sin(angle) * radius * (type === 'sprinkles' ? 0.72 : 0.62)
            const topY = levelY + height
            const decorationGroup = z > 0 && Math.abs(x) <= z ? cakeSlice : cake

            if (type === 'strawberry' || type === 'macaron' || type === 'cherry' || type === 'sugar_pearls') {
              const isCherry = type === 'cherry'
              const isMacaron = type === 'macaron'
              const isPearl = type === 'sugar_pearls'
              const decoration = new THREE.Mesh(
                new THREE.SphereGeometry(isPearl ? 0.07 : isCherry ? 0.105 : isMacaron ? 0.14 : 0.12, 16, 12),
                new THREE.MeshStandardMaterial({
                  color: isPearl ? (toppingIndex % 2 ? '#FFF4D6' : '#FFFFFF') : isCherry ? '#B51F35' : isMacaron ? '#C78BDA' : '#E85D75',
                  roughness: 0.45,
                }),
              )
              decoration.scale.set(1, isMacaron ? 0.62 : isPearl ? 0.9 : 1.18, 1)
              decoration.position.set(x, topY + (isPearl ? 0.06 : 0.1), z)
              decoration.castShadow = true
              decorationGroup.add(decoration)

              if (isCherry) {
                const stem = new THREE.Mesh(
                  new THREE.CylinderGeometry(0.012, 0.018, 0.16, 8),
                  new THREE.MeshStandardMaterial({ color: '#426B3A', roughness: 0.8 }),
                )
                stem.position.set(x, topY + 0.23, z)
                stem.rotation.z = 0.18
                decorationGroup.add(stem)
              }
              continue
            }

            if (type === 'wafer') {
              const wafer = new THREE.Mesh(
                new THREE.CylinderGeometry(0.07, 0.07, 0.58, 8),
                new THREE.MeshStandardMaterial({ color: '#C79254', roughness: 0.76 }),
              )
              wafer.position.set(x, topY + 0.28, z)
              wafer.rotation.z = Math.PI / 3
              wafer.rotation.x = angle * 0.3
              wafer.castShadow = true
              decorationGroup.add(wafer)
              continue
            }

            if (type === 'candle') {
              const candleHeight = 0.62 + (toppingIndex % 2) * 0.1
              const candle = new THREE.Mesh(
                new THREE.CylinderGeometry(0.055, 0.07, candleHeight, 12),
                new THREE.MeshStandardMaterial({
                  color: ['#F06B75', '#62B9A5', '#7F8FEA', '#E6A638', '#BB7DCE', '#4FA6D8'][toppingIndex % 6],
                  roughness: 0.5,
                }),
              )
              candle.position.set(x, topY + candleHeight / 2, z)
              candle.castShadow = true
              decorationGroup.add(candle)
              const flame = new THREE.Mesh(
                new THREE.ConeGeometry(0.075, 0.2, 12),
                new THREE.MeshStandardMaterial({ color: '#FFC247', emissive: '#F07822', emissiveIntensity: 0.35 }),
              )
              flame.position.set(x, topY + candleHeight + 0.12, z)
              decorationGroup.add(flame)
              continue
            }

            if (type === 'sprinkles') {
              const sprinkleColors = ['#F15B6C', '#F3B63F', '#4AAE91', '#8575D1', '#58A9DC']
              for (let sprinkleIndex = 0; sprinkleIndex < 7; sprinkleIndex += 1) {
                const point = toppingIndex * 7 + sprinkleIndex
                const radial = radius * 0.68 * Math.sqrt((point + 0.5) / Math.max(1, count * 7))
                const sprinkleAngle = point * 2.4
                const sprinkle = new THREE.Mesh(
                  new THREE.CapsuleGeometry(0.025, 0.085, 3, 6),
                  new THREE.MeshStandardMaterial({ color: sprinkleColors[point % sprinkleColors.length], roughness: 0.48 }),
                )
                sprinkle.position.set(
                  Math.cos(sprinkleAngle) * radial,
                  topY + 0.06,
                  Math.sin(sprinkleAngle) * radial,
                )
                sprinkle.rotation.set(0.25, sprinkleAngle, (point % 3) * 0.55)
                decorationGroup.add(sprinkle)
              }
            }
          }
        })
      }
      topTierRadius = radius
      topTierHeight = height
      topTierBottom = levelY
      levelY += height
    })
    if (spec.topper_text?.trim() && topTierRadius > 0) {
      addTopInscription(cake, spec.topper_text, topTierRadius, topTierBottom + topTierHeight)
    }
    addGeneratedCharacterTopper(cake, spec.character_topper, levelY)

    const modelHeight = levelY + (spec.character_topper.enabled ? 2.5 : 0)
    const modelCenterY = modelHeight / 2 + cakeAssembly.position.y
    const maxTierRadius = Math.max(...spec.tiers.map((tier) => tier.diameter_cm / 8))
    const cameraDistance = Math.max(10.5, maxTierRadius * 3) * cameraDistanceMultiplier
    controls.target.set(0, modelCenterY, 0)
    camera.position.set(0, modelCenterY + cameraDistance * 0.57, cameraDistance)
    controls.update()

    const splitDistance = (spec.tiers[0]?.diameter_cm ?? 20) / 8 * 0.9
    let frame = 0
    let currentSplit = 0
    let lastFrameTime = performance.now()
    const animate = () => {
      frame = requestAnimationFrame(animate)
      const now = performance.now()
      const delta = Math.min((now - lastFrameTime) / 1000, 0.05)
      lastFrameTime = now
      const splitTarget = prefersReducedMotion ? 0 : Math.max(0, Math.min(1, splitProgressRef.current))
      currentSplit += (splitTarget - currentSplit) * (1 - Math.exp(-delta * 9))
      const exitTarget = prefersReducedMotion ? 0 : Math.max(0, Math.min(1, sliceExitProgressRef.current))
      cakeSlice.position.set(exitTarget * 10, 0, currentSplit * splitDistance)
      if (autoRotate && !prefersReducedMotion && splitTarget < 0.01) {
        cakeAssembly.rotation.y += delta * 0.28
      } else {
        const normalizedRotation = Math.atan2(Math.sin(cakeAssembly.rotation.y), Math.cos(cakeAssembly.rotation.y))
        cakeAssembly.rotation.y -= normalizedRotation * (1 - Math.exp(-delta * 5))
      }
      const targetCenterZ = currentSplit * splitDistance * 0.45
      const cameraDepthShift = targetCenterZ - controls.target.z
      controls.target.z = targetCenterZ
      camera.position.z += cameraDepthShift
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
  }, [autoRotate, backgroundColor, cameraDistanceMultiplier, displayStand, enableZoom, spec, transparentBackground])

  return (
    <div ref={hostRef} className={`relative ${heightClassName} w-full touch-none cursor-grab overflow-hidden ${transparentBackground ? 'bg-transparent' : 'rounded-3xl bg-[#e3ebe5]'} active:cursor-grabbing`}>
      {showHint && (
        <p className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full bg-white/85 px-3 py-1.5 text-xs font-medium text-stone-500 shadow-sm">
          {autoRotate ? 'Berputar otomatis · seret untuk melihat detail' : 'Seret untuk memutar ke segala arah'}
        </p>
      )}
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

const flavorOptions = [
  { value: 'vanilla', label: 'Vanila' },
  { value: 'chocolate', label: 'Cokelat' },
  { value: 'red velvet', label: 'Red velvet' },
  { value: 'strawberry', label: 'Stroberi' },
  { value: 'matcha', label: 'Matcha' },
]

const toppingLabels: Record<string, string> = {
  strawberry: 'Stroberi',
  macaron: 'Macaron',
  sprinkles: 'Meses warna-warni',
  drip: 'Lelehan icing',
  candle: 'Lilin',
  cherry: 'Ceri',
  sugar_pearls: 'Sprinkle mutiara',
  wafer: 'Wafer roll',
}

const toppingOptions: Array<{ type: CakeSpec['toppings'][number]['type']; label: string }> = [
  { type: 'strawberry', label: 'Stroberi' },
  { type: 'macaron', label: 'Macaron' },
  { type: 'sprinkles', label: 'Meses warna-warni' },
  { type: 'drip', label: 'Lelehan icing' },
  { type: 'candle', label: 'Lilin' },
  { type: 'cherry', label: 'Ceri' },
  { type: 'sugar_pearls', label: 'Sprinkle mutiara' },
  { type: 'wafer', label: 'Wafer roll' },
]

const allergenLabels: Record<string, string> = {
  dairy: 'Susu',
  gluten: 'Gluten',
  egg: 'Telur',
  nuts: 'Kacang',
  soy: 'Kedelai',
}

const allergenOptions = [
  { value: 'dairy', label: 'Susu' },
  { value: 'gluten', label: 'Gluten' },
  { value: 'egg', label: 'Telur' },
  { value: 'nuts', label: 'Kacang' },
  { value: 'soy', label: 'Kedelai' },
]

function createDefaultSpec(): CakeSpec {
  return {
    version: '1.0',
    title: '2-Tier Custom Cake',
    tiers: defaultTiers.slice(0, 2),
    toppings: [{ type: 'strawberry', count: 4 }, { type: 'macaron', count: 2 }],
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
    diameter_cm: current[index]?.diameter_cm ?? template.diameter_cm,
    height_cm: current[index]?.height_cm ?? template.height_cm,
    icing_color: current[index]?.icing_color ?? template.icing_color,
    flavor: current[index]?.flavor ?? template.flavor,
  }))
}

export function CustomCakePage() {
  const { config, tenant } = useTenant()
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
  const decorationCost: Record<string, number> = {
    strawberry: 12000,
    macaron: 10000,
    sprinkles: 5000,
    drip: 8000,
    candle: 6000,
    cherry: 8000,
    sugar_pearls: 5000,
    wafer: 7000,
  }
  const toppingCost = spec.toppings.reduce((total, topping) => total + topping.count * (decorationCost[topping.type] ?? 0), 0)
  const currentVolume = spec.tiers.reduce((total, tier) => total + tier.diameter_cm ** 2 * tier.height_cm, 0)
  const standardVolume = defaultTiers.slice(0, tierCountValue).reduce((total, tier) => total + tier.diameter_cm ** 2 * tier.height_cm, 0)
  const estimated = Math.round(
    ((120000 + tierCountValue * 70000) * currentVolume / standardVolume)
    + toppingCost,
  )

  const updateTier = (level: number, changes: Partial<CakeSpec['tiers'][number]>) => {
    setSpec((current) => ({
      ...current,
      tiers: current.tiers.map((tier) => tier.level === level ? { ...tier, ...changes } : tier),
    }))
  }

  const updateTopping = (type: CakeSpec['toppings'][number]['type'], count: number) => {
    const safeCount = Math.max(0, Math.min(6, Math.floor(count)))
    setSpec((current) => {
      const hasTopping = current.toppings.some((topping) => topping.type === type)
      return {
        ...current,
        toppings: safeCount === 0
          ? current.toppings.filter((topping) => topping.type !== type)
          : hasTopping
            ? current.toppings.map((topping) => topping.type === type ? { ...topping, count: safeCount } : topping)
            : [...current.toppings, { type, count: safeCount }],
      }
    })
  }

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
    <main className="min-h-screen bg-[#103d36] px-4 py-8 sm:px-6 lg:py-10">
      <div className="mx-auto max-w-[1440px]">
      <header className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">Kreasi kue 3D</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-amber-50 sm:text-4xl">Rancang Kue Impian</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/80">Ceritakan kue dan figurine yang kamu inginkan. AI akan menyusun rancangan yang bisa kamu sesuaikan.</p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,6fr)_minmax(0,4fr)]">
        <aside className="order-2 h-fit rounded-3xl border border-amber-100/70 bg-[#fffaf5] p-5 shadow-sm sm:p-6 lg:order-2">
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
              className="mt-4 w-full rounded-2xl bg-amber-300 py-3.5 font-bold text-stone-950 shadow-sm transition hover:bg-amber-200 focus:outline-none focus:ring-4 focus:ring-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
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
          <div className="mt-5 space-y-3">
            {spec.tiers.map((tier) => (
              <section key={tier.level} aria-label={`Spesifikasi tingkat ${tier.level}`} className="rounded-2xl border border-stone-200 bg-white/80 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-black text-stone-800">Tingkat {tier.level}</h3>
                    <p className="mt-1 text-xs text-stone-500">{tier.level === 1 ? 'Dasar' : tier.level === tierCountValue ? 'Puncak' : 'Tengah'}</p>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-600">
                    Icing
                    <input
                      type="color"
                      aria-label={`Warna icing tingkat ${tier.level}`}
                      value={tier.icing_color}
                      onChange={(event) => updateTier(tier.level, { icing_color: event.currentTarget.value.toUpperCase() })}
                      className="h-9 w-12 cursor-pointer rounded-lg border border-stone-200 bg-white p-1"
                    />
                  </label>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <label className="text-xs font-semibold text-stone-600">
                    Diameter (cm)
                    <input
                      type="number"
                      aria-label={`Diameter tingkat ${tier.level} (cm)`}
                      min="8"
                      max="40"
                      step="0.5"
                      value={tier.diameter_cm}
                      onChange={(event) => {
                        const value = event.currentTarget.valueAsNumber
                        if (Number.isFinite(value) && value >= 8 && value <= 40) updateTier(tier.level, { diameter_cm: value })
                      }}
                      className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm text-stone-800 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                    />
                  </label>
                  <label className="text-xs font-semibold text-stone-600">
                    Tinggi (cm)
                    <input
                      type="number"
                      aria-label={`Tinggi tingkat ${tier.level} (cm)`}
                      min="5"
                      max="25"
                      step="0.5"
                      value={tier.height_cm}
                      onChange={(event) => {
                        const value = event.currentTarget.valueAsNumber
                        if (Number.isFinite(value) && value >= 5 && value <= 25) updateTier(tier.level, { height_cm: value })
                      }}
                      className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm text-stone-800 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                    />
                  </label>
                  <label className="col-span-2 text-xs font-semibold text-stone-600 sm:col-span-1">
                    Rasa
                    <select
                      aria-label={`Rasa tingkat ${tier.level}`}
                      value={tier.flavor}
                      onChange={(event) => updateTier(tier.level, { flavor: event.currentTarget.value })}
                      className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-800 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                    >
                      {flavorOptions.map((flavor) => <option key={flavor.value} value={flavor.value}>{flavor.label}</option>)}
                    </select>
                  </label>
                </div>
              </section>
            ))}
          </div>
          <p className="mt-2 text-xs leading-5 text-stone-500">Tingkat 1 berada di bawah. Agar bentuknya bertingkat, diameter tingkat atas sebaiknya lebih kecil.</p>
          <section className="mt-5 rounded-2xl border border-stone-200 bg-white/80 p-4">
            <h3 className="text-sm font-black text-stone-800">Toping & dekorasi</h3>
            <p className="mt-1 text-xs leading-5 text-stone-500">Atur buah, macaron, meses, mutiara gula, wafer, lilin, dan lelehan icing di tiap tingkat. Maksimal 6 untuk tiap jenis.</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {toppingOptions.map((topping) => (
                <label key={topping.type} className="text-xs font-semibold text-stone-600">
                  {topping.label}
                  <input
                    type="number"
                    aria-label={`Jumlah ${topping.label}`}
                    min="0"
                    max="6"
                    step="1"
                    value={spec.toppings.find((item) => item.type === topping.type)?.count ?? 0}
                    onChange={(event) => {
                      const value = event.currentTarget.valueAsNumber
                      if (Number.isFinite(value)) updateTopping(topping.type, value)
                    }}
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm text-stone-800 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                  />
                </label>
              ))}
            </div>
          </section>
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
          <fieldset className="mt-6">
            <legend className="text-sm font-bold text-stone-700">Perhatian alergen</legend>
            <p className="mt-1 text-xs leading-5 text-stone-500">Tandai bahan yang perlu diperhatikan; toko tetap harus memverifikasi komposisi.</p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {allergenOptions.map((allergen) => (
                <label key={allergen.value} className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-700">
                  <input
                    type="checkbox"
                    checked={spec.allergen_notes.includes(allergen.value)}
                    onChange={(event) => setSpec((current) => ({
                      ...current,
                      allergen_notes: event.currentTarget.checked
                        ? [...current.allergen_notes, allergen.value]
                        : current.allergen_notes.filter((item) => item !== allergen.value),
                    }))}
                    className="accent-amber-500"
                  />
                  {allergen.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="mt-6 block text-sm font-bold text-stone-700">Budget: {currency(budget)}</label>
          <input type="range" min="0" max="2000000" step="25000" value={budget} onChange={(event) => setSpec((current) => ({ ...current, budget_limit: Number(event.target.value) }))} className="mt-3 w-full accent-amber-500" />
          </div>
          <div className="mt-6 rounded-2xl bg-[#103d36] p-5 text-white">
            <p className="text-sm text-emerald-50/75">Estimasi harga</p>
            <p className="mt-1 text-2xl font-black">{currency(estimated)}</p>
            <p className={`mt-2 text-sm ${estimated <= budget ? 'text-green-300' : 'text-red-300'}`}>{estimated <= budget ? 'Masuk dalam budget' : 'Di atas budget'}</p>
            <p className="mt-2 text-xs leading-5 text-emerald-50/70">Perkiraan awal berdasarkan ukuran dan hiasan; harga final dikonfirmasi toko.</p>
          </div>
          {config.feature_flags.custom_orders
            ? <button onClick={saveDraft} disabled={saving} className="mt-4 w-full rounded-xl bg-amber-300 py-3 font-bold text-stone-950 disabled:opacity-60">{saving ? 'Menyimpan...' : 'Simpan Draft Kue'}</button>
            : <p className="mt-4 rounded-xl bg-stone-100 p-3 text-sm text-stone-600">Penyimpanan pesanan custom sedang dinonaktifkan oleh toko.</p>}
          {draftUrl && <p className="mt-3 break-all rounded-xl bg-stone-50 p-3 text-sm text-stone-700">Link draft: {draftUrl}</p>}
          {draftId && config.feature_flags.custom_orders && appUser()?.tenant_slug === tenant.slug && appUser()?.role === 'customer' && <button onClick={submitOrder} className="mt-3 w-full rounded-xl border border-stone-300 py-3 font-bold text-stone-800">Kirim untuk Review Toko</button>}
        </aside>
        <section className="order-1 overflow-hidden rounded-3xl border border-amber-100/70 bg-[#fffaf5] p-3 shadow-sm sm:p-4 lg:sticky lg:top-24 lg:order-1 lg:self-start">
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
              {spec.tiers.map((tier) => (
                <p key={tier.level} className="mt-1">
                  Tingkat {tier.level}: <strong className="text-stone-800">{tier.diameter_cm} x {tier.height_cm} cm · {flavorLabels[tier.flavor] ?? tier.flavor}</strong>
                </p>
              ))}
              <p className="mt-1">Dekorasi: <strong className="text-stone-800">{spec.toppings.filter((topping) => topping.count > 0).map((topping) => `${toppingLabels[topping.type] ?? topping.type} (${topping.count})`).join(', ') || 'Tanpa dekorasi'}</strong></p>
              {spec.character_topper.enabled && <p className="mt-1">Figurine AI: <strong className="text-stone-800">{spec.character_topper.description}</strong></p>}
              {spec.allergen_notes.length > 0 && <p className="mt-1">Potensi alergen (perlu verifikasi): <strong className="text-stone-800">{spec.allergen_notes.map((allergen) => allergenLabels[allergen] ?? allergen).join(', ')}</strong></p>}
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-stone-400">Kue parametrik + figurine AI</p>
          </div>
        </section>
      </div>
      </div>
    </main>
  )
}

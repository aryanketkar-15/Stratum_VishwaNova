import { CAPACITY as CAP } from '../store'
// Plain three.js batching plant. Renders only while on screen and something is moving.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

// silo and bin capacities set the fill heights
const VIEWS = {
  Overview: [[9, 11, 21], [-2.5, 3, -0.5]],
  Silos: [[3, 8, 9], [-0.5, 4.5, -4]],
  Mixer: [[4, 8, 9], [-2, 4.5, 0]],
  Truck: [[7, 4, 9], [0, 2, 0]],
  Bins: [[-13, 7, 11], [-8.5, 1.5, 1]],
}
export const VIEW_NAMES = Object.keys(VIEWS)
const AWAY = 9 // how far the truck drives before it is out of the bay

export function createScene(host, onPick) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }) // throws without WebGL
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  renderer.shadowMap.enabled = true
  const canvas = renderer.domElement
  canvas.setAttribute('aria-hidden', 'true') // every figure is also in HTML
  host.appendChild(canvas)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 120)
  camera.position.set(...VIEWS.Overview[0])
  const controls = new OrbitControls(camera, canvas)
  controls.target.set(...VIEWS.Overview[1])
  controls.enableZoom = false // the wheel keeps scrolling the page
  controls.enablePan = false
  controls.maxPolarAngle = Math.PI * 0.48
  canvas.style.touchAction = 'pan-y'
  controls.update()

  scene.add(new THREE.HemisphereLight('#ffffff', '#8b95a7', 2.2))
  const sun = new THREE.DirectionalLight('#ffffff', 1.6)
  sun.position.set(6, 16, 10)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -16, right: 14, top: 14, bottom: -14 })
  scene.add(sun)

  const mats = {}
  const mat = (color, opacity = 1) => (mats[color + opacity] ??= new THREE.MeshStandardMaterial(
    { color, roughness: 0.75, metalness: 0.05, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, side: opacity < 1 ? THREE.DoubleSide : THREE.FrontSide }))
  const css = getComputedStyle(document.documentElement)
  const token = (name, fallback) => css.getPropertyValue(name).trim() || fallback
  const steel = token('--line', '#d8d4ca'), frame = token('--muted', '#5a616d'), dark = token('--ink', '#161d29'), accent = token('--accent', '#1f4fd8')
  const sandC = '#d3ad6b', stoneC = '#7b8496', cementC = '#9aa4b8'
  const grid = new THREE.GridHelper(32, 32, token('--paper-grid-major', '#e5e1d8'), token('--paper-grid', '#efece6'))
  grid.position.y = -0.02
  scene.add(grid)

  const mesh = (parent, geometry, color, x = 0, y = 0, z = 0, opacity = 1) => {
    const m = new THREE.Mesh(geometry, mat(color, opacity))
    m.position.set(x, y, z)
    m.castShadow = opacity >= 1
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
  const cyl = (top, bottom, h, open = false, seg = 28) => new THREE.CylinderGeometry(top, bottom, h, seg, 1, open)
  const v = (p) => new THREE.Vector3(...p)
  const strut = (parent, a, b, r, color) => {
    const d = v(b).sub(v(a))
    const m = mesh(parent, cyl(r, r, d.length(), false, 10), color)
    m.position.copy(v(a)).addScaledVector(d, 0.5)
    m.quaternion.setFromUnitVectors(v([0, 1, 0]), d.normalize())
    return m
  }
  const parts = {}
  const part = (id) => {
    const g = (parts[id] ??= new THREE.Group())
    g.userData.part = id
    scene.add(g)
    return g
  }
  const label = (parent, text, x, y, z) => {
    const c = document.createElement('canvas')
    c.width = 256; c.height = 64
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#fff'; ctx.strokeStyle = steel; ctx.lineWidth = 3
    ctx.beginPath(); ctx.roundRect(2, 2, 252, 60, 14); ctx.fill(); ctx.stroke()
    ctx.fillStyle = dark; ctx.font = '700 30px "DM Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(text, 128, 34)
    const texture = new THREE.CanvasTexture(c)
    texture.colorSpace = THREE.SRGBColorSpace
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }))
    s.position.set(x, y, z); s.scale.set(2.2, 0.55, 1); s.renderOrder = 2
    parent.add(s)
  }

  const ground = mesh(scene, box(24, 0.2, 14), '#eef0f4', -2, -0.1, -0.5)
  ground.castShadow = false
  mesh(scene, box(16, 0.02, 3.4), steel, 2, 0.02, 0) // truck lane

  // fills: a group at the floor of each store, scaled in y from 0 to 1
  const fills = []
  const fill = (parent, key, x, y, z) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    g.scale.y = 0.001
    parent.add(g)
    fills.push({ g, key, to: 0.001 })
    return g
  }

  const silos = part('cement')
  for (const x of [-3.4, -0.4]) {
    mesh(silos, cyl(1.25, 1.25, 5, true), steel, x, 5.3, -4, 0.28)
    mesh(silos, cyl(0.02, 1.3, 0.8), steel, x, 8.2, -4)
    mesh(silos, cyl(1.25, 0.25, 1.3, true), frame, x, 2.15, -4)
    for (const y of [2.8, 5.3, 7.8]) mesh(silos, new THREE.TorusGeometry(1.27, 0.05, 8, 36), frame, x, y, -4).rotation.x = Math.PI / 2
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) strut(silos, [x + dx * 0.95, 0, -4 + dz * 0.95], [x + dx * 0.88, 2.9, -4 + dz * 0.88], 0.09, frame)
    mesh(fill(silos, 'cement', x, 2.82, -4), cyl(1.15, 1.15, 4.9), cementC, 0, 2.45, 0)
  }
  label(silos, 'Cement silos', -1.9, 9.1, -4)

  const water = part('water')
  mesh(water, cyl(1.2, 1.2, 3.2, true), steel, 3.6, 1.9, -4, 0.28)
  mesh(water, cyl(1.28, 1.28, 0.3), frame, 3.6, 0.15, -4)
  mesh(water, new THREE.TorusGeometry(1.22, 0.06, 8, 36), frame, 3.6, 3.5, -4).rotation.x = Math.PI / 2
  mesh(fill(water, 'water', 3.6, 0.3, -4), cyl(1.12, 1.12, 3.15), accent, 0, 1.575, 0, 0.75)
  label(water, 'Water', 3.6, 4.2, -4)

  const adm = part('admixture')
  mesh(adm, cyl(0.6, 0.6, 1.7, true), steel, 6.2, 1.15, -4, 0.3)
  mesh(adm, cyl(0.66, 0.66, 0.3), frame, 6.2, 0.15, -4)
  mesh(adm, new THREE.TorusGeometry(0.61, 0.04, 8, 24), frame, 6.2, 2, -4).rotation.x = Math.PI / 2
  mesh(fill(adm, 'admixture', 6.2, 0.3, -4), cyl(0.54, 0.54, 1.65), '#12805c', 0, 0.825, 0)
  label(adm, 'Admixture', 6.2, 2.7, -4)

  for (const [key, z, color, name] of [['sand', -0.6, sandC, 'Sand'], ['aggregate', 2.9, stoneC, 'Aggregate']]) {
    const bin = part(key)
    mesh(bin, box(0.2, 1.6, 3.2), steel, -11.2, 0.8, z)
    for (const dz of [-1.6, 1.6]) mesh(bin, box(3.4, 1.6, 0.14), steel, -9.6, 0.8, z + dz)
    const heap = fill(bin, key, -9.6, 0, z)
    mesh(heap, new THREE.ConeGeometry(1.5, 2.4, key === 'sand' ? 32 : 9), color, 0, 1.2, 0)
    label(bin, name, -9.6, 3.2, z)
  }

  // conveyor, screw feeds and pipes
  const conveyor = part('conveyor')
  const belt = [[-8, 0.5, 1.15], [-2.6, 5.9, 0.2]]
  const along = v(belt[1]).sub(v(belt[0]))
  const beltMesh = mesh(conveyor, box(along.length(), 0.14, 0.9), dark)
  beltMesh.position.copy(v(belt[0])).addScaledVector(along, 0.5)
  beltMesh.quaternion.setFromUnitVectors(v([1, 0, 0]), along.clone().normalize())
  for (const dz of [-0.5, 0.5]) strut(conveyor, [belt[0][0], 0.6, belt[0][2] + dz], [belt[1][0], 6, belt[1][2] + dz], 0.06, accent)
  for (const t of [0.3, 0.65]) {
    const p = v(belt[0]).addScaledVector(along, t)
    strut(conveyor, [p.x, 0, p.z], [p.x, p.y, p.z], 0.08, frame)
  }
  const lumps = Array.from({ length: 16 }, (_, i) => mesh(conveyor, new THREE.DodecahedronGeometry(0.16), i % 2 ? sandC : stoneC))
  const placeLumps = (phase) => lumps.forEach((l, i) => l.position.copy(v(belt[0])).addScaledVector(along, (i / lumps.length + phase) % 1).add(v([0, 0.2, 0])))
  placeLumps(0)

  const mixer = part('mixer')
  const drumShell = mesh(mixer, cyl(1.15, 1.15, 1.9), accent, -1.9, 5.7, 0)
  drumShell.rotation.x = Math.PI / 2
  mesh(mixer, cyl(0.85, 0.3, 1, true), frame, -1.9, 4.3, 0)
  mesh(mixer, box(3, 0.16, 3.8), frame, -1.9, 4.75, 0).scale.set(1, 0.6, 1)
  for (const [x, z] of [[-3.3, -1.75], [-0.5, -1.75], [-3.3, 1.75], [-0.5, 1.75]]) strut(mixer, [x, 0, z], [x, 4.7, z], 0.11, frame)
  for (const x of [-3.4, -0.4]) strut(mixer, [x, 1.6, -4], [-1.9, 6.6, -0.4], 0.17, cementC)
  strut(mixer, [3.6, 3.4, -4], [3.6, 6.4, -4], 0.07, accent)
  strut(mixer, [3.6, 6.4, -4], [-1.5, 6.5, -0.3], 0.07, accent)
  strut(mixer, [6.2, 2.1, -4], [-1.3, 6.2, -0.5], 0.04, '#12805c')
  const pour = mesh(mixer, cyl(0.16, 0.22, 0.9, false, 12), cementC, -1.9, 3.4, 0)
  pour.visible = false
  label(mixer, 'Mixer', -1.9, 7.5, 0)

  // transit mixer truck, cab towards +x
  const truck = part('truck')
  mesh(truck, box(5.2, 0.28, 1.5), dark, 0.2, 0.95, 0)
  mesh(truck, box(1.35, 1.55, 2), accent, 2.35, 1.85, 0)
  mesh(truck, box(0.06, 0.6, 1.7), '#9dbbff', 3.04, 2.15, 0)
  mesh(truck, box(0.7, 0.55, 2.02), '#9dbbff', 2.55, 2.15, 0)
  for (const x of [-1.9, -0.75, 2.35]) for (const z of [-0.95, 0.95]) {
    mesh(truck, cyl(0.55, 0.55, 0.42), dark, x, 0.56, z).rotation.x = Math.PI / 2
    mesh(truck, cyl(0.22, 0.22, 0.46), steel, x, 0.56, z).rotation.x = Math.PI / 2
  }
  const pivot = new THREE.Group()
  pivot.position.set(-0.45, 2.25, 0)
  pivot.rotation.z = Math.PI / 2 - 0.22
  truck.add(pivot)
  const drum = new THREE.Group()
  pivot.add(drum)
  const profile = [[0.55, -1.8], [0.95, -1.3], [1.15, -0.3], [1.1, 0.4], [0.75, 1.3], [0.42, 1.85]].map((p) => new THREE.Vector2(...p))
  mesh(drum, new THREE.LatheGeometry(profile, 32), steel)
  const radiusAt = (y) => {
    const i = Math.max(1, profile.findIndex((p) => p.y >= y))
    const a = profile[i - 1], b = profile[i]
    return a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y))
  }
  for (const start of [0, Math.PI]) {
    const helix = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => {
      const y = -1.7 + (i / 39) * 3.4, a = start + (i / 39) * Math.PI * 2.4, r = radiusAt(y) + 0.02
      return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)
    }))
    mesh(drum, new THREE.TubeGeometry(helix, 80, 0.07, 6), accent)
  }
  mesh(truck, cyl(0.55, 0.18, 0.7, true), frame, -2.15, 3.25, 0)

  const outline = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color(accent))
  outline.visible = false
  scene.add(outline)

  // ---- loop: one pending frame at most ----
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let frameId = 0, last = 0, onScreen = false, mixing = false, running = false, inBay = true, tween = null, first = true, selected = null, phase = 0

  const kick = () => { if (!frameId && onScreen && !document.hidden) frameId = requestAnimationFrame(draw) }
  function draw(time) {
    frameId = 0
    const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016)
    last = time
    const calm = still.matches
    const k = calm ? 1 : 1 - Math.exp(-6 * dt)
    let busy = false

    for (const f of fills) {
      const d = f.to - f.g.scale.y
      f.g.scale.y += Math.abs(d) < 0.002 ? d : d * k
      if (f.g.scale.y !== f.to) busy = true
    }
    // drives forward out of the bay; the next truck appears by backing in
    const goal = inBay ? 0 : AWAY
    const dx = goal - truck.position.x
    truck.position.x += Math.abs(dx) < 0.02 ? dx : dx * (calm ? 1 : 1 - Math.exp(-2.5 * dt))
    if (truck.position.x !== goal) busy = true
    truck.visible = inBay || truck.position.x !== goal

    const active = mixing && running && !calm
    pour.visible = mixing
    if (active) {
      phase = (phase + dt * 0.22) % 1
      placeLumps(phase)
      drum.rotation.y += dt * 2.6
      pour.scale.x = pour.scale.z = 1 + Math.sin(time / 70) * 0.12
      busy = true
    }
    if (tween) {
      tween.t = calm ? 1 : Math.min(1, tween.t + dt / 0.6)
      const e = tween.t * tween.t * (3 - 2 * tween.t)
      camera.position.lerpVectors(tween.from, tween.to, e)
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e)
      controls.update()
      if (tween.t === 1) tween = null
      else busy = true
    }
    if (selected) outline.box.setFromObject(parts[selected])
    outline.visible = !!selected && parts[selected].visible
    renderer.render(scene, camera)
    if (busy) kick()
    else last = 0
  }
  controls.addEventListener('change', kick)
  controls.addEventListener('start', () => { tween = null })

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // widen the lens on narrow screens so the whole plant stays in frame
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(17)) * Math.max(1, 1.6 / camera.aspect)))
    camera.updateProjectionMatrix()
    kick()
  }
  const sizes = new ResizeObserver(resize)
  sizes.observe(host)
  const seen = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; last = 0; kick() })
  seen.observe(host)
  document.addEventListener('visibilitychange', kick)

  const ray = new THREE.Raycaster()
  let down = null
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY] })
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return
    const r = canvas.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera)
    for (const hit of ray.intersectObjects(Object.values(parts).filter((p) => p.visible), true)) {
      let o = hit.object
      while (o && !o.userData.part) o = o.parent
      if (o) return onPick(o.userData.part)
    }
  })

  return {
    update({ stock, batching, waiting, clock }) {
      for (const f of fills) f.to = Math.max(0.001, Math.min(1, stock[f.key] / CAP[f.key]))
      mixing = batching; running = clock; inBay = batching || waiting
      if (first) truck.position.x = inBay ? 0 : AWAY
      first = false
      // a new truck starts just behind the mixer rather than reversing across the whole lane
      if (inBay && truck.position.x === AWAY) truck.position.x = 3
      kick()
    },
    view(name) {
      const [p, t] = VIEWS[name]
      tween = { t: 0, from: camera.position.clone(), to: v(p), fromTarget: controls.target.clone(), toTarget: v(t) }
      kick()
    },
    select(id) { selected = id; kick() },
    dispose() {
      cancelAnimationFrame(frameId)
      sizes.disconnect(); seen.disconnect()
      document.removeEventListener('visibilitychange', kick)
      controls.dispose()
      scene.traverse((o) => {
        o.geometry?.dispose()
        o.material?.map?.dispose()
        o.material?.dispose()
      })
      sun.shadow.map?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}

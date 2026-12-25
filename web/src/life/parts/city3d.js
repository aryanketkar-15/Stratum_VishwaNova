// The 3D city: one canvas, trucks follow the store's progress, HTML labels on top.
// Renders only while on screen and something is moving.
import * as THREE from 'three'
import { buildWorld, ribbon, RIVER_LABEL } from './city-world.js'
import { car, DRUM_AT, mixerBody, mixerDrum, wheel, WHEELS } from './city-vehicles.js'
import { paint } from './city-kit.js'
import { END, GATE_D, GATE_X, LANE, POINTS, frameAt, targets } from './city-path.js'

const MAX = 6 // trucks in one pour
const CARS = 44
const FLEET = { light: [6, 9], normal: [16, 6], jam: [CARS, 0.7] } // count, speed
const VIEWS = {
  route: { at: [-8, 0, -3], az: 0, pol: 0.72, fit: [72, 30] },
  gate: { at: [GATE_X - 1, 1, 15], az: 0.75, pol: 1.02, fit: [13, 9] },
  follow: { az: null, pol: 0.95, fit: [9, 7] },
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function createCity(host, { view = 'route', onPick } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true }) // throws without WebGL
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false // only the still city casts, so the map is drawn once
  renderer.shadowMap.needsUpdate = true
  const canvas = renderer.domElement
  canvas.setAttribute('aria-hidden', 'true') // every figure is also in HTML
  host.appendChild(canvas)

  const css = getComputedStyle(document.documentElement)
  const token = (name, fallback) => css.getPropertyValue(name).trim() || fallback
  const accent = token('--accent', '#2f56d6'), ink = token('--ink', '#101828')
  const routeColour = { light: token('--ok', '#12805c'), normal: accent, jam: token('--bad', '#c8372d') }

  const scene = new THREE.Scene()
  const paper = token('--sheet', '#f7f5f0')
  scene.background = new THREE.Color(paper)
  scene.fog = new THREE.Fog(paper, 230, 520)
  const camera = new THREE.PerspectiveCamera(34, 1, 1, 600)
  scene.add(new THREE.HemisphereLight('#ffffff', '#aab2c0', 2.1))
  const sun = new THREE.DirectionalLight('#ffffff', 1.3)
  sun.position.set(-40, 70, 35)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 70, bottom: -70, near: 1, far: 220 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.05
  scene.add(sun)

  const world = buildWorld(scene, { accent, ink })

  const routeMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  const route = new THREE.Mesh(ribbon(POINTS, 1.35, 0.13), routeMat)
  scene.add(route)

  const pin = new THREE.Group()
  const pinMat = new THREE.MeshLambertMaterial({ color: token('--bad', '#c8372d') })
  const head = new THREE.Mesh(new THREE.SphereGeometry(1.1, 24, 16), pinMat)
  head.position.y = 3
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.2, 24).rotateX(Math.PI), pinMat)
  tip.position.y = 1.5
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffffff' }))
  eye.position.set(0, 3.1, 0.8)
  pin.add(head, tip, eye)
  pin.position.set(-57.5, 11, 16)
  scene.add(pin)

  const material = paint()
  const instanced = (geometry, count, m = material) => {
    const mesh = new THREE.InstancedMesh(geometry, m, count)
    mesh.frustumCulled = false
    mesh.count = 0
    scene.add(mesh)
    return mesh
  }
  const bodies = instanced(mixerBody(accent, ink), MAX)
  const drums = instanced(mixerDrum(accent), MAX)
  const wheels = instanced(wheel(ink), MAX * WHEELS.length)
  const shadows = instanced(new THREE.PlaneGeometry(4.8, 1.9).rotateX(-Math.PI / 2), MAX,
    new THREE.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0.18, depthWrite: false }))
  const cars = instanced(car(), CARS)
  const tints = ['#ffffff', '#c9d2e3', '#e8b4ae', '#9fb0c9', '#f2d9a0', '#7f8a9d']
  for (let i = 0; i < CARS; i++) cars.setColorAt(i, new THREE.Color(tints[(i * 5) % tints.length]))

  // ---- labels ----
  const layer = document.createElement('div')
  layer.className = 'city-labels'
  host.appendChild(layer)
  const tag = (kind, at) => {
    const el = document.createElement(kind)
    el.className = 'city-tag'
    if (kind === 'button') { el.type = 'button'; el.tabIndex = -1 } // the list has keyboard buttons
    else el.setAttribute('aria-hidden', 'true')
    layer.appendChild(el)
    return { el, at }
  }
  const places = [['RMC plant', [56, 12.5, -28]], ['Tower A', [-57.5, 16.5, 16]], ['Mula-Mutha river', RIVER_LABEL]].map(([text, at]) => {
    const p = tag('span', new THREE.Vector3(...at))
    p.el.textContent = text
    p.el.classList.add('place')
    return p
  })

  // ---- state ----
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const trucks = new Map() // id → {from, d, to, t, dur, side, sideTo, data, label}
  let state = { trucks: [], traffic: 'normal', tickMs: 0 }
  const cam = { az: VIEWS[view].az, pol: VIEWS[view].pol, zoom: 1, at: new THREE.Vector3(...VIEWS[view].at), dist: 0 }
  let mode = view, followed = null, frame = 0, last = 0, onScreen = false, first = true, spin = 0, drift = 0, gateOpen = 0
  let intro = still.matches || view !== 'route' ? 1 : 0

  const kick = () => { if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(draw) }

  const obj = new THREE.Object3D()
  const base = new THREE.Matrix4(), local = new THREE.Matrix4(), rot = new THREE.Matrix4()
  const screen = new THREE.Vector3(), want = new THREE.Vector3()
  const place = (mesh, i, d, side, y = 0.12) => { // on top of the road surface
    const f = frameAt(d)
    obj.position.set(f.x - f.tz * side, y, f.z + f.tx * side)
    obj.rotation.set(0, -Math.atan2(f.tz, f.tx), 0)
    obj.updateMatrix()
    mesh.setMatrixAt(i, obj.matrix)
    return obj.matrix
  }

  // a tall screen turns the whole route so that it runs up the picture
  const tall = () => mode === 'route' && camera.aspect < 1
  const aim = () => { const az = tall() ? Math.PI / 2 : VIEWS[mode].az; if (az != null) cam.azTo = az }
  function distanceFor(v) {
    const fit = tall() ? [v.fit[1] + 4, v.fit[0]] : v.fit
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    return Math.max(fit[0] / (t * camera.aspect), (fit[1] * Math.cos(v.pol) + 4) / t)
  }

  function draw(time) {
    frame = 0
    const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016)
    last = time
    const calm = still.matches
    const running = state.tickMs > 0 && !calm
    let busy = running

    // trucks
    let n = 0, passing = false
    if (running) spin += dt * 2.2
    const shown = []
    for (const [id, m] of trucks) {
      m.t = calm || !m.dur ? 1 : Math.min(1, m.t + (dt * 1000) / m.dur)
      m.d = m.from + (m.to - m.from) * m.t
      m.side += (m.sideTo - m.side) * (calm ? 1 : 1 - Math.exp(-3 * dt))
      if (Math.abs(m.sideTo - m.side) < 0.01) m.side = m.sideTo
      if (m.t < 1 || m.side !== m.sideTo) busy = true
      if (m.d > GATE_D + 0.2 && m.d < END - 1.5) passing = true
      base.copy(place(bodies, n, m.d, m.side))
      local.makeTranslation(...DRUM_AT).multiply(rot.makeRotationZ(-0.17))
      // loading and pouring turn the drum the fast way
      const fast = m.data.status === 'batching' || m.data.status === 'pumping'
      local.multiply(rot.makeRotationX(spin * (fast ? 2.4 : 1) + id))
      drums.setMatrixAt(n, local.premultiply(base))
      WHEELS.forEach((w, i) => {
        local.makeTranslation(...w).multiply(rot.makeRotationZ(-m.d / 0.38))
        wheels.setMatrixAt(n * WHEELS.length + i, local.premultiply(base))
      })
      place(shadows, n, m.d, m.side, 0.16)
      shown.push(m)
      n++
    }
    bodies.count = drums.count = shadows.count = n
    wheels.count = n * WHEELS.length
    for (const mesh of [bodies, drums, wheels, shadows]) mesh.instanceMatrix.needsUpdate = true

    // cars: oncoming lane, plus our lane when there are many, never on top of a mixer
    const [count, speed] = FLEET[state.traffic]
    if (running) drift += dt * speed
    const road = GATE_D - 14 // cars turn off before the site
    let c = 0
    for (let i = 0; i < count; i++) {
      const ours = i % 3 === 2
      const span = state.traffic === 'jam' ? road * 0.6 : road
      const offset = (i * (span / count) + (i % 3) * 0.6 + (ours ? drift : span * 4 - drift)) % span
      const d = 12 + (road - span) / 2 + offset
      if (ours && shown.some((m) => Math.abs(m.d - d) < 5)) continue
      place(cars, c++, d, ours ? LANE : -LANE)
    }
    cars.count = c
    cars.instanceMatrix.needsUpdate = true

    // barrier: up for a verified truck waiting, or one driving in
    const open = passing || state.trucks.some((t) => t.status === 'gate' && t.otpOk)
    const goal = open ? 1 : 0
    gateOpen += clamp(goal - gateOpen, calm ? -1 : -dt * 1.2, calm ? 1 : dt * 1.2)
    if (gateOpen !== goal) busy = true
    world.barrier.rotation.x = gateOpen * 1.45
    world.lamp.material.color.set(open ? routeColour.light : routeColour.jam)

    // route draws itself once, then the pin drops
    if (intro < 1) { intro = Math.min(1, intro + dt / 2.2); busy = true }
    const k = Math.min(1, intro / 0.8)
    route.geometry.setDrawRange(0, Math.floor(k * k * (3 - 2 * k) * (POINTS.length - 1)) * 6)
    const drop = clamp((intro - 0.8) / 0.2, 0, 1)
    pin.visible = drop > 0
    pin.position.y = 11 + (drop < 0.6 ? 14 * (1 - (drop / 0.6) ** 2) : 2 * Math.sin((Math.PI * (drop - 0.6)) / 0.4))

    // camera eases to whatever the view asks for
    const v = VIEWS[mode]
    const target = mode === 'follow' ? trucks.get(followed) : null
    if (target) {
      const f = frameAt(target.d)
      want.set(f.x, 1, f.z)
    } else want.set(...(v.at ?? VIEWS.route.at))
    const ease = calm || first ? 1 : 1 - Math.exp(-4 * dt)
    const dist = distanceFor(v) * cam.zoom
    if (!cam.dist) cam.dist = dist
    cam.at.lerp(want, ease)
    cam.dist += (dist - cam.dist) * ease
    cam.pol += (cam.polTo - cam.pol) * ease
    cam.az += (cam.azTo - cam.az) * ease
    if (cam.at.distanceTo(want) > 0.05 || Math.abs(dist - cam.dist) > 0.05 || Math.abs(cam.polTo - cam.pol) > 0.002 || Math.abs(cam.azTo - cam.az) > 0.002) busy = true
    camera.position.set(Math.sin(cam.pol) * Math.sin(cam.az), Math.cos(cam.pol), Math.sin(cam.pol) * Math.cos(cam.az)).multiplyScalar(cam.dist).add(cam.at)
    camera.lookAt(cam.at)
    camera.updateMatrixWorld()
    first = false

    renderer.render(scene, camera)
    drawLabels()
    if (busy) kick()
    else last = 0
  }

  function drawLabels() {
    const w = host.clientWidth, h = host.clientHeight
    const taken = []
    const put = (label, at) => {
      screen.copy(at).project(camera)
      const half = label.el.offsetWidth / 2, tall = label.el.offsetHeight
      let x = ((screen.x + 1) / 2) * w, y = ((1 - screen.y) / 2) * h
      const seen = screen.z < 1 && x > 0 && x < w && y > 0 && y < h
      label.el.style.visibility = seen ? 'visible' : 'hidden'
      if (!seen) return
      x = clamp(x, half + 4, w - half - 4)
      // stack rather than overlap, as trucks queue close together
      for (let i = 0; i < 8; i++) {
        const hit = taken.find((r) => Math.abs(r.x - x) < r.half + half && y > r.y - r.tall && y - tall < r.y)
        if (!hit) break
        y = hit.y - hit.tall - 2
      }
      taken.push({ x, y, half, tall })
      label.el.style.transform = `translate(${x - half}px, ${y - tall}px)`
    }
    for (const m of trucks.values()) {
      const f = frameAt(m.d)
      put(m.label, want.set(f.x - f.tz * m.side, 3.1, f.z + f.tx * m.side))
    }
    for (const p of places) put(p, p.at)
  }

  cam.azTo = cam.az = VIEWS[view].az
  cam.polTo = cam.pol

  // drag orbits; vertical swipes on touch screens still scroll the page
  let drag = null
  const orbit = (dx, dy) => {
    cam.azTo = cam.az = cam.az - dx * 0.008
    cam.polTo = cam.pol = clamp(cam.pol - dy * 0.006, 0.2, 1.35)
    kick()
  }
  canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId) })
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return
    orbit(e.clientX - drag[0], e.clientY - drag[1])
    drag = [e.clientX, e.clientY]
  })
  const lift = () => { drag = null }
  canvas.addEventListener('pointerup', lift)
  canvas.addEventListener('pointercancel', lift)

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    const was = tall()
    camera.updateProjectionMatrix()
    if (first || tall() !== was) { aim(); cam.az = cam.azTo }
    first = true
    kick()
  }
  const sizes = new ResizeObserver(resize)
  sizes.observe(host)
  const seen = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; last = 0; kick() })
  seen.observe(host)
  document.addEventListener('visibilitychange', kick)
  still.addEventListener('change', kick)

  return {
    // trucks: [{id, status, progress, pump, arrivedAt, otpOk, title, note}]; tickMs 0 means the clock is stopped
    update(next) {
      state = next
      const at = targets(next.trucks)
      for (const [id, m] of trucks) if (!at[id]) { m.label.el.remove(); trucks.delete(id) }
      for (const t of next.trucks) {
        const to = at[t.id]
        if (!to) continue
        let m = trucks.get(t.id)
        // a new truck, or one that went backwards (reset), is placed without driving there
        if (!m || to.d < m.d - 30) {
          m?.label.el.remove()
          const label = tag('button')
          label.el.addEventListener('click', () => onPick?.(t.id))
          m = { from: to.d, to: to.d, d: to.d, t: 1, dur: 0, side: to.side, sideTo: to.side, data: t, label }
          trucks.set(t.id, m)
        } else if (to.d !== m.to) {
          const changed = t.status !== m.data.status || t.status === 'gate'
          Object.assign(m, { from: m.d, to: to.d, t: 0, dur: changed ? Math.max(1800, next.tickMs) : next.tickMs || 600 })
        }
        m.sideTo = to.side
        m.data = t
        // only rewrite changed text, so a click is not lost between two ticks
        if (m.label.el.dataset.text !== t.title + t.note) {
          m.label.el.dataset.text = t.title + t.note
          const b = document.createElement('b'), small = document.createElement('small')
          b.textContent = t.title
          small.textContent = t.note
          m.label.el.replaceChildren(b, small)
        }
        m.label.el.className = `city-tag ${t.status}${t.on ? ' on' : ''}`
      }
      world.bays.forEach((m) => { m.visible = next.trucks.some((t) => t.bay === m.name && t.status === 'done') }) // trucks can finish out of order
      routeMat.color.set(routeColour[next.traffic])
      kick()
    },
    view(name, id = null) {
      mode = name
      followed = id
      cam.zoom = 1
      cam.polTo = VIEWS[name].pol
      aim()
      kick()
    },
    zoom(by) { cam.zoom = clamp(cam.zoom / by, 0.25, 2.2); kick() },
    orbit,
    dispose() {
      cancelAnimationFrame(frame)
      onScreen = false
      sizes.disconnect()
      seen.disconnect()
      document.removeEventListener('visibilitychange', kick)
      still.removeEventListener('change', kick)
      scene.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose()
        if (o.isInstancedMesh) o.dispose()
      })
      sun.shadow.map?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
      layer.remove()
    },
  }
}

// The 3D floor: six bays, two pumps with boom and hose, trucks at the pumps. Renders only while something moves.
import * as THREE from 'three'

const SIZE = 4 // bay edge
const DEPTH = 0.55 // fill height, exaggerated so the level can be read
export const BAY_AT = { A1: [-4.2, -2.1], A2: [-4.2, 2.1], B1: [0, -2.1], B2: [0, 2.1], C1: [4.2, -2.1], C2: [4.2, 2.1] }
export const PUMP_AT = { P1: [-2.1, 6.2], P2: [4.2, 6.2] }
const DROPS = 18
const UP = new THREE.Vector3(0, 1, 0)

export function createScene(host, { onPick, onLayout }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.domElement.setAttribute('aria-hidden', 'true') // same figures are in the buttons and table
  host.prepend(renderer.domElement)

  const css = getComputedStyle(document.documentElement)
  const colour = (name) => new THREE.Color(css.getPropertyValue(name).trim())
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c })
  const paint = {
    deck: mat(colour('--grey')), edge: mat(colour('--line')), steel: mat(colour('--muted')), dark: mat(colour('--ink')),
    pump: mat(colour('--accent')), cab: mat(colour('--panel')), concrete: mat(colour('--line').lerp(colour('--muted'), 0.6)),
  }
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a93a3, 2.2))
  const sun = new THREE.DirectionalLight(0xffffff, 1.2)
  sun.position.set(6, 12, 8)
  scene.add(sun)

  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const unitRod = new THREE.CylinderGeometry(1, 1, 1, 10)
  const add = (parent, geo, m, [x, y, z], [w, h, d]) => {
    const mesh = new THREE.Mesh(geo, m)
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    parent.add(mesh)
    return mesh
  }
  const box = (p, m, at, size) => add(p, unitBox, m, at, size)

  // architectural drafting grid beneath the slab deck
  const datum = new THREE.GridHelper(24, 24, colour('--paper-grid-major'), colour('--paper-grid'))
  datum.position.y = -2.42
  scene.add(datum)

  // floor deck on columns
  box(scene, paint.deck, [0, -0.2, 0], [13, 0.4, 8.8])
  for (const x of [-6.2, -2.1, 2.1, 6.2]) for (const z of [-4.1, 0, 4.1]) box(scene, paint.edge, [x, -1.4, z], [0.35, 2, 0.35])
  for (const x of [-6.3, -2.1, 2.1, 6.3]) box(scene, paint.steel, [x, DEPTH / 2, 0], [0.12, DEPTH, 8.4])
  for (const z of [-4.2, 0, 4.2]) box(scene, paint.steel, [0, DEPTH / 2, z], [12.7, DEPTH, 0.12])

  const bays = Object.entries(BAY_AT).map(([id, [x, z]]) => {
    const floor = box(scene, paint.edge, [x, 0.02, z], [SIZE, 0.04, SIZE])
    floor.userData.bay = id
    const fill = box(scene, paint.concrete, [x, 0, z], [SIZE, DEPTH, SIZE])
    fill.userData.bay = id
    fill.visible = false
    return { id, x, z, floor, fill, level: 0, target: 0 }
  })

  const outlineGeo = new THREE.EdgesGeometry(unitBox)
  const outline = new THREE.LineSegments(outlineGeo, new THREE.LineBasicMaterial({ color: colour('--accent') }))
  outline.scale.set(SIZE, DEPTH + 0.1, SIZE)
  outline.visible = false
  scene.add(outline)

  // a rod stretched between two points
  const span = (rod, a, b, r) => {
    const d = b.clone().sub(a)
    const len = d.length() || 1e-4
    rod.position.copy(a).addScaledVector(d, 0.5)
    rod.quaternion.setFromUnitVectors(UP, d.divideScalar(len))
    rod.scale.set(r, len, r)
  }

  const dropGeo = new THREE.SphereGeometry(0.11, 6, 5)
  const dummy = new THREE.Object3D()
  const pumps = Object.entries(PUMP_AT).map(([id, [x, z]]) => {
    box(scene, paint.pump, [x, 0.55, z], [1.5, 0.8, 1.5])
    box(scene, paint.dark, [x, 0.1, z], [1.7, 0.2, 1.7])
    const rods = [0.16, 0.12, 0.07].map((r, i) => {
      const m = add(scene, unitRod, i < 2 ? paint.pump : paint.dark, [0, 0, 0], [r, 1, r])
      m.userData.r = r
      return m
    })
    const truck = new THREE.Group()
    truck.position.set(x, 0, z + 2.4)
    box(truck, paint.dark, [0, 0.45, 0], [1.1, 0.25, 2.8])
    box(truck, paint.cab, [0, 1.05, 1], [1.2, 1, 0.8])
    const drum = add(truck, unitRod, paint.steel, [0, 1.15, -0.35], [0.65, 1.7, 0.65])
    drum.rotation.x = Math.PI / 2 - 0.18
    box(drum, paint.pump, [0, 0, 0], [2.04, 0.18, 0.5]) // stripe shows the drum turning
    for (const wx of [-0.6, 0.6]) for (const wz of [-1, -0.2, 1]) add(truck, unitRod, paint.dark, [wx, 0.32, wz], [0.32, 0.22, 0.32]).rotation.z = Math.PI / 2
    truck.visible = false
    scene.add(truck)
    const drops = new THREE.InstancedMesh(dropGeo, paint.concrete, DROPS)
    drops.visible = false
    drops.frustumCulled = false
    scene.add(drops)
    const base = new THREE.Vector3(x, 0.95, z)
    const rest = new THREE.Vector3(x, 2.2, z - 1.2)
    return { id, base, rest, tip: rest.clone(), goal: rest.clone(), rods, truck, drum, drops, bay: null }
  })

  const elbow = new THREE.Vector3()
  const end = new THREE.Vector3()
  function pose(p) {
    elbow.lerpVectors(p.base, p.tip, 0.45).y += 3.2
    const bay = bays.find((b) => b.id === p.bay)
    // hose hangs from the boom tip to the concrete surface, or folds short when idle
    end.set(p.tip.x, bay ? Math.max(0.05, bay.level * DEPTH) : p.tip.y - 0.7, p.tip.z)
    span(p.rods[0], p.base, elbow, p.rods[0].userData.r)
    span(p.rods[1], elbow, p.tip, p.rods[1].userData.r)
    span(p.rods[2], p.tip, end, p.rods[2].userData.r)
  }

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200)
  const centre = new THREE.Vector3(0, 0, 2.4)
  function resize() {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    // fit 14 units across and 12 deep, whatever the shape of the box
    const t = Math.tan((camera.fov * Math.PI) / 360)
    const dist = Math.max(7.6 / (t * camera.aspect), 6.4 / t) + 3
    camera.position.set(0, 0.82, 0.57).normalize().multiplyScalar(dist).add(centre)
    camera.lookAt(centre)
    camera.updateMatrixWorld()
    const at = (x, y, z) => {
      const v = new THREE.Vector3(x, y, z).project(camera)
      return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]
    }
    onLayout({
      ...Object.fromEntries(bays.map((b) => [b.id, at(b.x, DEPTH, b.z + 0.9)])),
      ...Object.fromEntries(pumps.map((p) => [p.id, at(p.base.x - 1.6, 0.6, p.base.z)])),
    })
    wake()
  }

  let frame = 0
  let visible = true
  let flow = false // clock running and not reduced motion
  let snap = false
  let last = 0
  let time = 0
  function tick(now) {
    frame = 0
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
    last = now
    time += dt
    const k = snap ? 1 : 1 - Math.exp(-4 * dt)
    let moving = false
    for (const b of bays) {
      b.level += (b.target - b.level) * k
      if (Math.abs(b.target - b.level) < 0.002) b.level = b.target
      else moving = true
      b.fill.visible = b.level > 0
      b.fill.scale.y = Math.max(0.001, b.level * DEPTH)
      b.fill.position.y = (b.level * DEPTH) / 2 + 0.04
    }
    for (const p of pumps) {
      p.tip.lerp(p.goal, k)
      const travelling = p.tip.distanceTo(p.goal) > 0.01
      if (!travelling) p.tip.copy(p.goal)
      else moving = true
      pose(p)
      const pouring = flow && p.bay !== null && !travelling
      p.drops.visible = pouring
      if (!pouring) continue
      moving = true
      p.drum.rotateY(dt * 2)
      for (let i = 0; i < DROPS; i++) {
        const u = (time * 1.8 + i / DROPS) % 1
        const a = i * 2.4
        dummy.position.set(end.x + Math.cos(a) * u * 0.45, end.y + Math.sin(u * Math.PI) * 0.3, end.z + Math.sin(a) * u * 0.45)
        dummy.scale.setScalar(1 - u * 0.7)
        dummy.updateMatrix()
        p.drops.setMatrixAt(i, dummy.matrix)
      }
      p.drops.instanceMatrix.needsUpdate = true
    }
    renderer.render(scene, camera)
    if (moving) wake()
    else last = 0
  }
  function wake() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick)
  }

  const ray = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const click = (e) => {
    const r = renderer.domElement.getBoundingClientRect()
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
    ray.setFromCamera(pointer, camera)
    const hit = ray.intersectObjects(bays.flatMap((b) => [b.floor, b.fill]))[0]
    if (hit) onPick(hit.object.userData.bay)
  }
  renderer.domElement.addEventListener('click', click)
  const sizes = new ResizeObserver(resize)
  sizes.observe(host)
  const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; wake() })
  seen.observe(host)
  document.addEventListener('visibilitychange', wake)
  let first = true

  return {
    // levels: {A1: 0..1}, active: {P1: bay|null}
    update({ levels, active, selected, running, reduced }) {
      snap = reduced || first
      first = false
      flow = running && !reduced
      for (const b of bays) b.target = levels[b.id]
      for (const p of pumps) {
        p.bay = active[p.id]
        const bay = bays.find((b) => b.id === p.bay)
        if (bay) p.goal.set(bay.x, 2.4, bay.z)
        else p.goal.copy(p.rest)
        p.truck.visible = !!bay
      }
      const sel = bays.find((b) => b.id === selected)
      outline.visible = !!sel
      if (sel) outline.position.set(sel.x, DEPTH / 2 + 0.05, sel.z)
      wake()
    },
    dispose() {
      cancelAnimationFrame(frame)
      visible = false
      sizes.disconnect()
      seen.disconnect()
      document.removeEventListener('visibilitychange', wake)
      renderer.domElement.removeEventListener('click', click)
      for (const g of [unitBox, unitRod, outlineGeo, dropGeo]) g.dispose()
      for (const m of [...Object.values(paint), outline.material]) m.dispose()
      for (const p of pumps) p.drops.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}

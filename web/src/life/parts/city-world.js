// The still city: streets, blocks, river, parks, RMC plant, site with the tower going up, gate.
import * as THREE from 'three'
import { bag, box, cyl, paint } from './city-kit.js'
import { GATE_X, POINTS, WAYPOINTS } from './city-path.js'

const CELL = 8, STREET = 3, BLOCK = CELL - STREET
const riverZ = (x) => -11 + 2.5 * Math.sin(x * 0.07)
const PLANT = { x0: 42, x1: 68, z0: -35, z1: -18 }
const SITE = { x0: -66, x1: GATE_X, z0: 3, z1: 29 }
const overlaps = (r, x, z) => x + BLOCK / 2 > r.x0 && x - BLOCK / 2 < r.x1 && z + BLOCK / 2 > r.z0 && z - BLOCK / 2 < r.z1
export const RIVER_LABEL = [4, 0.5, riverZ(4)]

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// flat strip following points [[x, z]]; index order follows the points, so drawRange can draw it on
export function ribbon(points, half, y) {
  const pos = [], idx = []
  points.forEach(([x, z], i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const nx = -(b[1] - a[1]) / len * half, nz = (b[0] - a[0]) / len * half
    pos.push(x + nx, y, z + nz, x - nx, y, z - nz)
    if (i) { const k = (i - 1) * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export function buildWorld(scene, { accent, ink }) {
  const rnd = seeded(11)
  const flat = bag(), solid = bag()
  const lots = [], trees = []

  flat.add(box(190, 0.4, 120), '#c9ced8', 0, -0.2, -4) // the whole ground is road; blocks sit on it
  const river = Array.from({ length: 96 }, (_, i) => [-95 + i * 2, riverZ(-95 + i * 2)])

  for (let i = -11; i < 11; i++) {
    for (let j = -7; j < 6; j++) {
      const x = i * CELL + CELL / 2, z = j * CELL + CELL / 2
      if (overlaps(PLANT, x, z) || overlaps(SITE, x, z) || Math.abs(z - riverZ(x)) < 2.4 + BLOCK / 2) continue
      const park = rnd() < 0.13
      flat.add(box(BLOCK, 0.1, BLOCK), park ? '#cfe8c2' : '#edeef0', x, 0.05, z)
      if (park) {
        for (let n = 0; n < 6; n++) trees.push([x + (rnd() - 0.5) * 3.8, z + (rnd() - 0.5) * 3.8, 0.45 + rnd() * 0.3])
        continue
      }
      const size = BLOCK / 2 - 0.45
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
        if (rnd() < 0.12) continue
        const tall = rnd() < 0.07
        lots.push([x + dx * BLOCK / 4, z + dz * BLOCK / 4, size, size, tall ? 4 + rnd() * 3 : 0.9 + rnd() * 2.2])
      }
    }
  }
  // street trees along the river bank
  for (let x = -70; x < 72; x += 5) if (Math.abs(((x % CELL) + CELL) % CELL - 4) < 2) trees.push([x, riverZ(x) + 2.9, 0.5])

  // ---- RMC plant ----
  flat.add(box(PLANT.x1 - PLANT.x0, 0.1, PLANT.z1 - PLANT.z0), '#dfe2e8', 55, 0.05, -26.5)
  for (const x of [50, 54, 58]) {
    solid.add(cyl(1.6, 1.6, 6.5, 20), '#f4f5f8', x, 6.4, -30.5)
    solid.add(cyl(0.4, 1.65, 0.9, 20), '#aeb6c6', x, 10.1, -30.5)
    solid.add(cyl(1.6, 0.4, 1.3, 20), '#525c6e', x, 2.5, -30.5)
    solid.add(cyl(1.66, 1.66, 0.35, 20), accent, x, 8.4, -30.5)
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) solid.bar([x + dx * 1.2, 0, -30.5 + dz * 1.2], [x + dx * 1.1, 3.4, -30.5 + dz * 1.1], 0.14, '#525c6e')
    solid.bar([x, 8.6, -29], [56, 6.6, -25.4], 0.22, '#9aa4b8')
  }
  // the mixer tower straddles the loading lane
  for (const x of [54.4, 57.6]) for (const z of [-27.4, -22]) solid.bar([x, 0, z], [x, 4.4, z], 0.16, '#525c6e')
  solid.add(box(3.8, 0.3, 6), '#525c6e', 56, 4.4, -24.7)
  solid.add(cyl(1.4, 1.4, 1.8, 20), accent, 56, 5.5, -24.7)
  solid.add(cyl(0.9, 0.35, 0.9), '#525c6e', 56, 3.85, -24.7)
  solid.bar([65, 0.5, -30], [57, 6.2, -25.5], 0.3, ink) // conveyor
  for (const [z, c] of [[-32, '#d3ad6b'], [-28.5, '#8b93a3'], [-21, '#b9a48a']]) {
    solid.add(cyl(0, 1.9, 2.2, 10), c, 65, 1.1, z)
    solid.add(box(0.25, 1.1, 3.4), '#aeb6c6', 67.2, 0.55, z)
  }
  solid.add(box(5, 2.4, 3), '#ffffff', 45, 1.2, -31)
  solid.add(box(5.2, 0.25, 3.2), accent, 45, 2.5, -31)
  for (let x = PLANT.x0; x <= PLANT.x1; x += 2) solid.add(box(0.1, 0.9, 0.1), '#8b95a7', x, 0.45, PLANT.z0)
  solid.add(box(PLANT.x1 - PLANT.x0, 0.1, 0.08), '#8b95a7', 55, 0.85, PLANT.z0)

  // ---- site ----
  flat.add(box(SITE.x1 - SITE.x0, 0.1, SITE.z1 - SITE.z0), '#e9dfcd', -53.75, 0.05, 16)
  flat.add(box(12, 0.02, 7), '#d9d2c3', -47.5, 0.11, 16)
  const post = (x, z) => solid.add(box(0.18, 1.3, 0.18), '#525c6e', x, 0.65, z)
  const fence = (x0, z0, x1, z1) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2))
    for (let i = 0; i <= n; i++) post(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)
    for (const y of [0.55, 1.1]) solid.bar([x0, y, z0], [x1, y, z1], 0.05, '#8b95a7')
  }
  fence(GATE_X, SITE.z0, GATE_X, 12.4)
  fence(GATE_X, 19.6, GATE_X, SITE.z1)
  fence(SITE.x0, SITE.z0, GATE_X, SITE.z0)
  fence(SITE.x0, SITE.z1, GATE_X, SITE.z1)
  fence(SITE.x0, SITE.z0, SITE.x0, SITE.z1)
  for (const z of [12.4, 19.6]) solid.add(box(0.6, 2, 0.6), accent, GATE_X, 1, z)
  // guard booth, just inside and south of the gate
  solid.add(box(1.8, 2, 1.8), '#ffffff', GATE_X - 0.6, 1, 21.2)
  solid.add(box(2.3, 0.2, 2.3), accent, GATE_X - 0.6, 2.1, 21.2)
  solid.add(box(0.05, 0.7, 1.2), '#6b7687', GATE_X + 0.32, 1.35, 21.2)

  // Tower A: four floors cast, the fifth being poured
  for (let f = 0; f <= 4; f++) {
    if (f < 4) for (const x of [-61.5, -57.5, -53.5]) for (const z of [10, 14, 18, 22]) solid.add(box(0.4, 2, 0.4), '#b7bdc9', x, 1.1 + f * 2.2, z)
    if (f) solid.add(box(9.2, 0.25, 13.2), '#d4d8e0', -57.5, f * 2.2, 16)
  }
  for (const x of [-61.5, -57.5, -53.5]) for (const z of [10, 14, 18, 22]) solid.add(box(0.2, 1, 0.2), '#a9702f', x, 9.4, z)
  // tower crane
  solid.bar([-63, 0, 6], [-63, 15, 6], 0.3, '#e2a727')
  solid.bar([-66, 14.6, 6], [-52, 14.6, 6], 0.18, '#e2a727')
  solid.bar([-54, 14.6, 6], [-54, 11.5, 6], 0.04, ink)
  solid.add(box(1.6, 1, 1), '#525c6e', -65.4, 14, 6)
  // the pump and its boom up to the slab
  solid.add(box(2.2, 1.1, 1.2), '#e2a727', -51.6, 0.9, 16)
  for (const x of [-52.4, -50.8]) solid.add(cyl(0.35, 0.35, 1.4, 10), ink, x, 0.35, 16, Math.PI / 2)
  solid.bar([-51.6, 1.4, 16], [-50.8, 12.5, 16], 0.22, '#e2a727')
  solid.bar([-50.8, 12.5, 16], [-56.5, 11.2, 16], 0.17, '#e2a727')
  solid.bar([-56.5, 11.2, 16], [-56.5, 9.2, 16], 0.1, ink)

  const group = new THREE.Group()
  const material = paint()
  const ground = new THREE.Mesh(flat.merge(), material)
  ground.receiveShadow = true
  const things = new THREE.Mesh(solid.merge(), material)
  things.castShadow = things.receiveShadow = true
  group.add(ground, things)

  const flatMesh = (geometry, color) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }))
    m.receiveShadow = true
    group.add(m)
  }
  flatMesh(ribbon(river, 2.4, 0.07), '#9fc6ee')
  // bridge deck and railings where the route crosses the water
  const bx = WAYPOINTS[1][0], bz = riverZ(bx)
  flatMesh(new THREE.BoxGeometry(STREET + 0.8, 0.1, 6.4).translate(bx, 0.08, bz), '#c9ced8')
  for (const side of [-1.9, 1.9]) flatMesh(new THREE.BoxGeometry(0.2, 0.7, 6.4).translate(bx + side, 0.45, bz), '#eef0f4')
  // lane dashes along the route
  const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.02, 0.1), new THREE.MeshBasicMaterial({ color: '#ffffff' }), Math.floor(POINTS.length / 4))
  const d = new THREE.Object3D()
  for (let i = 0; i < dashes.count; i++) {
    const a = POINTS[i * 4], b = POINTS[i * 4 + 1]
    d.position.set(a[0], 0.14, a[1])
    d.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0])
    d.updateMatrix()
    dashes.setMatrixAt(i, d.matrix)
  }
  group.add(dashes)

  const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const white = new THREE.MeshLambertMaterial()
  const buildings = new THREE.InstancedMesh(unit, white, lots.length)
  const roofs = new THREE.InstancedMesh(unit, white, lots.length)
  const colour = new THREE.Color()
  lots.forEach(([x, z, w, depth, h], i) => {
    d.rotation.set(0, 0, 0)
    d.position.set(x, 0.1, z); d.scale.set(w, h, depth); d.updateMatrix()
    buildings.setMatrixAt(i, d.matrix)
    buildings.setColorAt(i, colour.set(['#ffffff', '#f6f3ee', '#eef2f8', '#f2efe9'][Math.floor(rnd() * 4)]))
    d.position.y = 0.1 + h; d.scale.set(w * 0.55, 0.25, depth * 0.55); d.updateMatrix()
    roofs.setMatrixAt(i, d.matrix)
    roofs.setColorAt(i, colour.set('#d6dae2'))
  })
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial(), trees.length)
  trees.forEach(([x, z, r], i) => {
    d.position.set(x, r * 1.1, z); d.scale.set(r, r * 1.15, r); d.updateMatrix()
    crown.setMatrixAt(i, d.matrix)
    crown.setColorAt(i, colour.set(rnd() < 0.5 ? '#8fcd78' : '#77bb66'))
  })
  buildings.castShadow = buildings.receiveShadow = crown.castShadow = true
  group.add(buildings, roofs, crown)
  scene.add(group)

  // moving pieces: barrier, gate lamp, poured bays
  const barrier = new THREE.Group()
  barrier.position.set(GATE_X + 0.35, 1.25, 19.4)
  const arm = bag()
  for (let i = 0; i < 8; i++) arm.add(box(0.2, 0.24, 0.85), i % 2 ? '#ffffff' : '#c8372d', 0, 0, -0.45 - i * 0.85)
  const armMesh = new THREE.Mesh(arm.merge(), material)
  barrier.add(armMesh)
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshBasicMaterial())
  lamp.position.set(GATE_X - 0.6, 2.5, 21.2)
  const bayGeo = new THREE.BoxGeometry(4.2, 0.18, 4)
  const bayMat = new THREE.MeshLambertMaterial({ color: '#8b93a3' })
  const bays = [['A1', -59.6, 11.7], ['B1', -59.6, 16], ['C1', -59.6, 20.3], ['A2', -55.4, 11.7], ['B2', -55.4, 16], ['C2', -55.4, 20.3]].map(([name, x, z]) => {
    const m = new THREE.Mesh(bayGeo, bayMat)
    m.name = name
    m.position.set(x, 8.95, z)
    m.visible = false
    scene.add(m)
    return m
  })
  scene.add(barrier, lamp)
  return { barrier, lamp, bays }
}

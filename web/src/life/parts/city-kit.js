// Small geometry helpers: coloured shapes baked into one mesh, so a whole model is one draw call.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
export const cyl = (top, bottom, h, seg = 16) => new THREE.CylinderGeometry(top, bottom, h, seg)

export function bag() {
  const list = []
  const colour = new THREE.Color()
  const add = (geometry, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    if (g !== geometry) geometry.dispose()
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
    colour.set(hex)
    const n = g.attributes.position.count
    const colours = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) colour.toArray(colours, i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    list.push(g)
  }
  // a straight bar between two points
  const bar = (a, b, r, hex) => {
    const from = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(from)
    const g = cyl(r, r, d.length(), 8)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    add(g, hex, ...from.addScaledVector(d, 0.5).toArray())
  }
  const merge = () => {
    const merged = mergeGeometries(list)
    list.forEach((g) => g.dispose())
    return merged
  }
  return { add, bar, merge }
}

export const paint = () => new THREE.MeshLambertMaterial({ vertexColors: true })

// Transit mixer (body, turning drum, wheels) and a road car. Both face +x and sit on y = 0.
import * as THREE from 'three'
import { bag, box, cyl } from './city-kit.js'

const HALF = Math.PI / 2
export const DRUM_AT = [-0.65, 1.62, 0]
export const WHEELS = [-1.55, -0.7, 1.45].flatMap((x) => [[x, 0.38, -0.58], [x, 0.38, 0.58]])

export function mixerBody(accent, ink) {
  const b = bag()
  b.add(box(4.2, 0.2, 0.8), ink, -0.1, 0.68, 0) // chassis
  b.add(box(1.05, 1.2, 1.36), accent, 1.55, 1.38, 0) // cab
  b.add(box(0.95, 0.14, 1.26), accent, 1.5, 2.05, 0)
  b.add(box(0.05, 0.5, 1.16), '#bcd4ff', 2.09, 1.65, 0) // windscreen
  b.add(box(0.55, 0.42, 1.4), '#bcd4ff', 1.66, 1.65, 0) // side windows
  b.add(box(0.14, 0.26, 1.44), '#dde1e8', 2.14, 0.82, 0) // bumper
  for (const z of [-0.5, 0.5]) b.add(box(0.06, 0.14, 0.22), '#ffd66b', 2.12, 1.12, z)
  for (const z of [-0.66, 0.66]) {
    b.add(box(1.85, 0.08, 0.26), '#525c6e', -1.12, 0.84, z) // rear mudguard
    b.add(box(0.72, 0.1, 0.24), '#525c6e', 1.45, 0.84, z)
  }
  b.add(box(0.18, 0.9, 0.9), '#525c6e', 0.8, 1.15, 0) // drum pedestal
  b.add(box(0.18, 1.2, 0.8), '#525c6e', -1.85, 1.3, 0)
  b.add(cyl(0.42, 0.16, 0.5), '#525c6e', -2.3, 2.35, 0) // hopper
  b.add(box(0.8, 0.08, 0.3), '#8b95a7', -2.45, 1.35, 0, 0, 0, 0.5) // chute
  b.add(cyl(0.26, 0.26, 0.5), '#8b95a7', 0.72, 1.35, 0.42, HALF) // water tank
  return b.merge()
}

// axis along x, narrow mouth to the rear; the stripes show it turning
export function mixerDrum(accent) {
  const profile = [[0.02, -1.45], [0.4, -1.42], [0.74, -0.7], [0.82, 0.05], [0.72, 0.75], [0.45, 1.3], [0.02, 1.32]]
  const radius = (y) => {
    const i = Math.max(1, profile.findIndex((p) => p[1] >= y))
    const [a, b] = [profile[i - 1], profile[i]]
    return a[0] + (b[0] - a[0]) * ((y - a[1]) / (b[1] - a[1]))
  }
  const b = bag()
  // lathe runs mouth (+y) to the rear once turned to -x
  b.add(new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(...p)), 20), '#f1f3f7', 0, 0, 0, 0, 0, HALF)
  for (const start of [0, Math.PI]) {
    const points = Array.from({ length: 24 }, (_, i) => {
      const y = -1.35 + (i / 23) * 2.6, a = start + (i / 23) * Math.PI * 1.7, r = radius(y) + 0.015
      return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)
    })
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 40, 0.075, 5), accent, 0, 0, 0, 0, 0, HALF)
  }
  return b.merge()
}

export function wheel(ink) {
  const b = bag()
  b.add(cyl(0.38, 0.38, 0.28, 14), ink, 0, 0, 0, HALF)
  b.add(cyl(0.16, 0.16, 0.31, 8), '#dde1e8', 0, 0, 0, HALF)
  return b.merge()
}

// body is white so each car can take its own instance colour
export function car() {
  const b = bag()
  b.add(box(2, 0.45, 1), '#ffffff', 0, 0.55, 0)
  b.add(box(1.05, 0.4, 0.94), '#6b7687', -0.15, 0.97, 0)
  b.add(box(1.0, 0.06, 0.96), '#ffffff', -0.15, 1.2, 0)
  for (const x of [-0.65, 0.65]) b.add(cyl(0.27, 0.27, 1.06, 10), '#1d2433', x, 0.3, 0, HALF)
  return b.merge()
}

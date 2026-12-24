// node src/life/parts/city-build.test.mjs : every model merges, without needing WebGL
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildWorld } from './city-world.js'
import { car, mixerBody, mixerDrum, wheel } from './city-vehicles.js'

for (const g of [mixerBody('#2f56d6', '#101828'), mixerDrum('#2f56d6'), wheel('#101828'), car()]) assert.ok(g?.attributes.position.count)
const scene = new THREE.Scene()
assert.equal(buildWorld(scene, { accent: '#2f56d6', ink: '#101828' }).bays.length, 6)
let triangles = 0, draws = 0
scene.traverse((o) => {
  if (!o.isMesh) return
  assert.ok(o.geometry, 'a merge failed')
  draws++
  triangles += ((o.geometry.index ?? o.geometry.attributes.position).count / 3) * (o.isInstancedMesh ? o.count : 1)
})
console.log('city-build ok', draws, 'meshes', Math.round(triangles), 'triangles')

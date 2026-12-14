// Loads the emergency vehicles modelled in Blender (scripts/blender/responders.py)
// from public/models/responders/*.glb. Each model's material colours are baked
// into vertex colours and its parts merged, so a type draws as one instanced
// mesh like the other vehicles. Falls back to the built-in geometry if missing.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const BASE = './models/responders/'
export const RESPONDER_TYPES = ['engine', 'squad', 'ambulance', 'boat', 'crew']

/**
 * One geometry from a loaded glTF scene: every mesh's material colour baked into
 * vertex colours, parts merged. Parts whose material is named `paint` get
 * aPaint = 1, so the game can give each vehicle its own body colour.
 */
export function bakeModel(scene, paint = null) {
  const parts = []
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    g.applyMatrix4(o.matrixWorld)
    const c = o.material?.color ?? new THREE.Color(1, 1, 1)
    const painted = paint != null && o.material?.name === paint ? 1 : 0
    const n = g.attributes.position.count
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
    const out = new THREE.BufferGeometry()
    out.setAttribute('position', g.attributes.position)
    out.setAttribute('normal', g.attributes.normal)
    out.setAttribute('color', new THREE.BufferAttribute(col, 3))
    out.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(n).fill(painted), 1))
    parts.push(out)
  })
  const geo = mergeGeometries(parts)
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

let cache = null
/** Resolves to { type: geometry } for every model that loaded (possibly empty). */
export function loadResponderModels() {
  if (!cache)
    cache = (async () => {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
      const loader = new GLTFLoader()
      const out = {}
      await Promise.all(
        RESPONDER_TYPES.map(async (type) => {
          try {
            const gltf = await loader.loadAsync(`${BASE}${type}.glb`)
            out[type] = bakeModel(gltf.scene)
          } catch (e) {
            console.warn(`Responder model ${type} unavailable, using the built-in one.`, e)
          }
        }),
      )
      return out
    })()
  return cache
}

// Loads the civilian traffic modelled in Blender (scripts/blender/cars.py) from
// public/models/cars/*.glb, in the same form as the Quaternius vehicles
// (quaternius.js): { cars: { name: { geometry, length, paint } } }, each model
// facing +x, centred, standing on the ground. Body panels made of the `paint`
// material take each car's own colour. Resolves to null if none loaded, so the
// game can fall back to the Quaternius ones.
import { bakeModel } from './responderModels.js'

const BASE = './models/cars/'
export const CAR_TYPES = ['sedan', 'hatch', 'suv', 'pickup', 'van', 'taxi', 'police', 'jeepney', 'bus', 'truck']

let cache = null
export function loadCarModels() {
  if (!cache)
    cache = (async () => {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
      const loader = new GLTFLoader()
      const cars = {}
      await Promise.all(
        CAR_TYPES.map(async (name) => {
          try {
            const gltf = await loader.loadAsync(`${BASE}${name}.glb`)
            const geometry = bakeModel(gltf.scene, 'rv_paint')
            const b = geometry.boundingBox
            geometry.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2)
            geometry.computeBoundingBox()
            geometry.computeBoundingSphere()
            const paint = geometry.attributes.aPaint.array.some((v) => v > 0.5)
            cars[name] = { geometry, length: +(b.max.x - b.min.x).toFixed(2), paint }
          } catch (e) {
            console.warn(`Car model ${name} unavailable.`, e)
          }
        }),
      )
      return Object.keys(cars).length ? { cars } : null
    })()
  return cache
}

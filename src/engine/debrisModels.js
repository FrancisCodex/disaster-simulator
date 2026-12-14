// Loads the loose debris modelled in Blender (scripts/blender/debris.py) from
// public/models/debris/*.glb: broken concrete lumps, a slab piece with its
// bars, a clump of bricks, a corrugated roof sheet and a glass shard. Each
// fills the unit box [-0.5, 0.5]³, its colours light, so the game sizes and
// tints it like the plain box it replaces. Until they have loaded (or if they
// fail), debrisModel() returns null and boxes are used.
import { bakeModel } from './responderModels.js'

const BASE = './models/debris/'
export const DEBRIS_TYPES = ['rock_a', 'rock_b', 'rock_c', 'slab', 'bricks', 'sheet', 'shard']
/** The lumps a broken building or a street of rubble is mostly made of. */
export const LUMPS = ['rock_a', 'rock_b', 'rock_c', 'rock_a', 'rock_b', 'rock_c', 'slab', 'slab', 'bricks']

const models = {}
let cache = null

export function loadDebrisModels() {
  if (!cache)
    cache = (async () => {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
      const loader = new GLTFLoader()
      await Promise.all(
        DEBRIS_TYPES.map(async (name) => {
          try {
            const geo = bakeModel((await loader.loadAsync(`${BASE}${name}.glb`)).scene)
            geo.userData.model = true // shared: never disposed with a mesh that draws it
            models[name] = geo
          } catch (e) {
            console.warn(`Debris model ${name} unavailable, using boxes.`, e)
          }
        }),
      )
      return models
    })()
  return cache
}

/** The loaded geometry of a debris piece (in the unit box), or null. */
export const debrisModel = (name) => models[name] ?? null

/** A random lump, as a model name, if they have loaded. */
export const randomLump = (r = Math.random()) => (models.rock_a ? LUMPS[Math.floor(r * LUMPS.length)] : null)

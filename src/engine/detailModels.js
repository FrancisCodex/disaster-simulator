// Loads the building details modelled in Blender (scripts/blender/details.py)
// from public/models/details/*.glb: a balcony, a rooftop air-conditioning unit,
// a water tank on its stand, a chimney, a plant room, a classical column and an
// aerial mast. Each fills the unit part box (x, z across [-0.5, 0.5], y from 0
// to 1) like the building's own part shapes, and carries its colours as a
// shade (aShade) the building's tint is multiplied by. Until they have loaded
// (or if they fail), detailModel() returns null and the plain shapes are used.
import * as THREE from 'three'
import { bakeModel } from './responderModels.js'

const BASE = './models/details/'
export const DETAIL_TYPES = ['balcony', 'hvac', 'watertank', 'chimney', 'plant', 'column', 'antenna']

const models = {}
let cache = null

export function loadDetailModels() {
  if (!cache)
    cache = (async () => {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
      const loader = new GLTFLoader()
      await Promise.all(
        DETAIL_TYPES.map(async (name) => {
          try {
            const baked = bakeModel((await loader.loadAsync(`${BASE}${name}.glb`)).scene)
            const geo = new THREE.BufferGeometry()
            geo.setAttribute('position', baked.attributes.position)
            geo.setAttribute('normal', baked.attributes.normal)
            geo.setAttribute('aShade', baked.attributes.color)
            geo.userData.model = true // shared between builds: never disposed with them
            models[name] = geo
          } catch (e) {
            console.warn(`Detail model ${name} unavailable, using the plain shape.`, e)
          }
        }),
      )
      return models
    })()
  return cache
}

/** The loaded geometry of a building detail, or null. */
export const detailModel = (name) => models[name] ?? null

/** All the loaded details (name → geometry). */
export const detailModels = () => models

/** The part key to draw a detail with: its model if loaded, else the plain shape. */
export const detailKey = (name, fallback) => (models[name] ? name : fallback)

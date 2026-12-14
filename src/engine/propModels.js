// Loads the street furniture modelled in Blender (scripts/blender/props.py) from
// public/models/props/*.glb: street lamps, traffic signals, cones, barriers and
// the parks' benches, lamps, fountains, gazebos, playgrounds, goals and hoops.
// Each is baked to one vertex-coloured geometry that stands on its pivot, the
// size and orientation the game's own shapes had, so the builders can swap it
// in. A street lamp's lens is kept apart (the game lights it). Until they have
// loaded (or if they fail), propModel() returns null and the built-in shapes are used.
import * as THREE from 'three'
import { bakeModel } from './responderModels.js'

const BASE = './models/props/'
export const PROP_TYPES = ['streetlamp', 'signal', 'cone', 'barrier', 'bench', 'parklamp', 'fountain', 'gazebo', 'playground', 'goal', 'hoop']
/** Parts drawn by their own mesh, by the material they are made of. */
const SPLIT = { streetlamp: 'rv_lamp' }

const models = {}
let cache = null

/** Splits a loaded scene into the meshes made of material `name` and the rest. */
function split(scene, name) {
  const part = new THREE.Group()
  const rest = new THREE.Group()
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    if (!o.isMesh) return
    const m = new THREE.Mesh(o.geometry, o.material)
    m.matrixAutoUpdate = false
    m.matrix.copy(o.matrixWorld)
    ;(o.material?.name === name ? part : rest).add(m)
  })
  return { part, rest }
}

export function loadPropModels() {
  if (!cache)
    cache = (async () => {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
      const loader = new GLTFLoader()
      await Promise.all(
        PROP_TYPES.map(async (name) => {
          try {
            const gltf = await loader.loadAsync(`${BASE}${name}.glb`)
            if (SPLIT[name]) {
              const { part, rest } = split(gltf.scene, SPLIT[name])
              models[name] = { geometry: bakeModel(rest), lens: bakeModel(part) }
            } else models[name] = { geometry: bakeModel(gltf.scene) }
            // shared by every mesh that draws it: never disposed with one of them
            for (const g of Object.values(models[name])) g.userData.model = true
          } catch (e) {
            console.warn(`Prop model ${name} unavailable, using the built-in one.`, e)
          }
        }),
      )
      return models
    })()
  return cache
}

/** The loaded model of a prop ({ geometry, lens? }), or null. */
export const propModel = (name) => models[name] ?? null

/** The material for the vertex-coloured props. */
export const propMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 })

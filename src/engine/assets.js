// Procedural low-poly models: several vehicle types with shaped bodies,
// glazing, wheels and lights; and articulated pedestrians that walk.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

function paint(g, rgb, part = 0) {
  g = g.index ? g.toNonIndexed() : g
  const n = g.attributes.position.count
  const c = new Float32Array(n * 3)
  const p = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    c.set(rgb, i * 3)
    p[i] = part
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  g.setAttribute('aPart', new THREE.BufferAttribute(p, 1))
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'aPart'].includes(k)) g.deleteAttribute(k)
  return g
}

/** Side-profile extrusion (x forward, y up), centred across its width. */
function profile(points, width, bevel = 0.05) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 3 })
  g.translate(0, 0, -(width - bevel * 2) / 2)
  return g
}

const BODY = [1, 1, 1] // tinted by the instance colour
const GLASS = [0.07, 0.09, 0.11]
const TYRE = [0.05, 0.05, 0.055]
const RIM = [0.55, 0.56, 0.58]
const TRIM = [0.12, 0.12, 0.13]
const HEAD = [1.6, 1.55, 1.35]
const TAIL = [1.3, 0.12, 0.08]

function wheels(xs, r, w, track) {
  const parts = []
  for (const x of xs)
    for (const side of [-1, 1]) {
      const tyre = new THREE.CylinderGeometry(r, r, w, 10, 1, false).rotateX(Math.PI / 2).translate(x, r, (side * track) / 2)
      const rim = new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 6).rotateX(Math.PI / 2).translate(x, r, (side * track) / 2)
      parts.push(paint(tyre, TYRE), paint(rim, RIM))
    }
  return parts
}

function lights(front, rear, y, half, h = 0.16) {
  return [
    paint(new THREE.BoxGeometry(0.06, h, 0.32).translate(front, y, half - 0.25), HEAD),
    paint(new THREE.BoxGeometry(0.06, h, 0.32).translate(front, y, -half + 0.25), HEAD),
    paint(new THREE.BoxGeometry(0.06, h, 0.36).translate(rear, y + 0.05, half - 0.22), TAIL),
    paint(new THREE.BoxGeometry(0.06, h, 0.36).translate(rear, y + 0.05, -half + 0.22), TAIL),
  ]
}

export const VEHICLE_TYPES = ['sedan', 'hatch', 'suv', 'van', 'bus', 'truck']

export function vehicleGeometry(type) {
  const parts = []
  if (type === 'sedan') {
    parts.push(paint(profile([[-2.3, 0.32], [2.3, 0.32], [2.32, 0.7], [2.15, 0.88], [1.25, 0.98], [0.6, 1.42], [-0.75, 1.44], [-1.35, 1.02], [-2.25, 0.96], [-2.33, 0.7]], 1.8), BODY))
    parts.push(paint(profile([[1.18, 0.98], [0.6, 1.38], [-0.72, 1.4], [-1.28, 1.0]], 1.84, 0.02), GLASS))
    parts.push(...wheels([1.4, -1.4], 0.33, 0.24, 1.6), ...lights(2.3, -2.32, 0.72, 0.9))
  } else if (type === 'hatch') {
    parts.push(paint(profile([[-1.95, 0.32], [1.95, 0.32], [1.97, 0.72], [1.75, 0.9], [0.95, 1.0], [0.35, 1.45], [-1.7, 1.47], [-1.95, 1.1]], 1.72), BODY))
    parts.push(paint(profile([[0.9, 1.0], [0.35, 1.41], [-1.62, 1.43], [-1.86, 1.08]], 1.76, 0.02), GLASS))
    parts.push(...wheels([1.25, -1.25], 0.31, 0.22, 1.52), ...lights(1.95, -1.95, 0.76, 0.86))
  } else if (type === 'suv') {
    parts.push(paint(profile([[-2.35, 0.42], [2.35, 0.42], [2.37, 0.95], [2.15, 1.1], [1.3, 1.18], [0.85, 1.78], [-2.2, 1.8], [-2.37, 1.3]], 1.92), BODY))
    parts.push(paint(profile([[1.25, 1.18], [0.85, 1.72], [-2.1, 1.74], [-2.28, 1.3]], 1.96, 0.02), GLASS))
    parts.push(paint(new THREE.BoxGeometry(4.6, 0.12, 1.4).translate(-0.4, 1.84, 0), TRIM)) // roof rails
    parts.push(...wheels([1.45, -1.45], 0.4, 0.28, 1.68), ...lights(2.35, -2.37, 0.95, 0.96))
  } else if (type === 'van') {
    parts.push(paint(profile([[-2.5, 0.38], [2.5, 0.38], [2.52, 1.0], [2.2, 1.25], [1.7, 2.05], [-2.48, 2.1], [-2.52, 1.0]], 1.95), BODY))
    parts.push(paint(profile([[2.15, 1.27], [1.7, 1.98], [1.1, 1.98], [1.1, 1.27]], 1.99, 0.02), GLASS))
    parts.push(paint(new THREE.BoxGeometry(2.4, 0.5, 2.0).translate(-0.3, 1.6, 0), GLASS))
    parts.push(...wheels([1.7, -1.7], 0.38, 0.26, 1.72), ...lights(2.5, -2.52, 1.0, 0.97))
  } else if (type === 'bus') {
    parts.push(paint(new THREE.BoxGeometry(11.5, 2.6, 2.5).translate(0, 1.75, 0), BODY))
    parts.push(paint(new THREE.BoxGeometry(10.6, 0.95, 2.54).translate(-0.2, 2.25, 0), GLASS))
    parts.push(paint(new THREE.BoxGeometry(0.06, 1.3, 2.3).translate(5.76, 2.0, 0), GLASS))
    parts.push(paint(new THREE.BoxGeometry(11.5, 0.12, 2.4).translate(0, 3.1, 0), TRIM))
    parts.push(...wheels([3.8, -3.6], 0.5, 0.32, 2.2), ...lights(5.76, -5.76, 0.85, 1.25))
  } else {
    // box truck: cab + cargo box
    parts.push(paint(profile([[1.6, 0.5], [3.4, 0.5], [3.42, 1.4], [3.2, 2.5], [1.6, 2.6]], 2.3), BODY))
    parts.push(paint(profile([[3.22, 1.6], [3.05, 2.4], [2.3, 2.45], [2.3, 1.6]], 2.34, 0.02), GLASS))
    parts.push(paint(new THREE.BoxGeometry(5.0, 2.7, 2.2).translate(-1.0, 1.95, 0), [0.92, 0.92, 0.9]))
    parts.push(paint(new THREE.BoxGeometry(6.8, 0.25, 1.0).translate(0, 0.55, 0), TRIM))
    parts.push(...wheels([2.6, -1.8, -2.9], 0.48, 0.32, 2.0), ...lights(3.42, -3.52, 0.9, 1.15))
  }
  const g = mergeGeometries(parts)
  g.computeVertexNormals()
  return g
}

export const VEHICLE_LENGTH = { sedan: 4.6, hatch: 3.9, suv: 4.7, van: 5.0, bus: 11.5, truck: 7.0 }

// ------------------------------------------------------------ response units
const RED = [0.78, 0.08, 0.06]
const WHITE = [0.94, 0.94, 0.92]
const STEEL = [0.62, 0.64, 0.66]
const BAR = [0.85, 0.85, 0.9] // the light bar's lenses (the beacons glow over it)
const ORANGE = [0.95, 0.42, 0.08]
const HULL = [0.28, 0.3, 0.33]
const YELLOW = [0.95, 0.7, 0.06]

/**
 * Emergency vehicles, x forward like the cars: 'engine' (a red fire engine
 * with a ladder on the roof), 'squad' (a heavy rescue truck), 'ambulance' (a
 * box ambulance, for when the detailed models aren't loaded) and 'boat' (an
 * inflatable rescue boat with an outboard) and 'crew' (a yellow road-clearing
 * truck with a dozer blade). Colours are baked in.
 */
export function responderGeometry(type) {
  const parts = []
  if (type === 'engine') {
    parts.push(paint(profile([[2.4, 0.55], [4.1, 0.55], [4.12, 1.5], [3.95, 2.75], [2.4, 2.85]], 2.4), RED)) // cab
    parts.push(paint(profile([[3.97, 1.75], [3.84, 2.6], [3.1, 2.65], [3.1, 1.75]], 2.44, 0.02), GLASS))
    parts.push(paint(new THREE.BoxGeometry(6.4, 2.3, 2.44).translate(-0.85, 1.75, 0), RED)) // equipment body
    parts.push(paint(new THREE.BoxGeometry(6.4, 0.18, 2.48).translate(-0.85, 1.25, 0), WHITE)) // stripe
    for (const x of [-3, -1.6, -0.2]) parts.push(paint(new THREE.BoxGeometry(1.2, 1.3, 0.04).translate(x, 1.95, 1.23), STEEL), paint(new THREE.BoxGeometry(1.2, 1.3, 0.04).translate(x, 1.95, -1.23), STEEL)) // lockers
    // the ladder along the roof
    for (const z of [-0.45, 0.45]) parts.push(paint(new THREE.BoxGeometry(7.2, 0.1, 0.08).translate(-0.6, 3.05, z), STEEL))
    for (let x = -4; x <= 2.8; x += 0.55) parts.push(paint(new THREE.BoxGeometry(0.05, 0.08, 0.9).translate(x, 3.05, 0), STEEL))
    parts.push(paint(new THREE.BoxGeometry(0.3, 0.12, 1.5).translate(3.2, 2.92, 0), BAR))
    parts.push(paint(new THREE.BoxGeometry(8.2, 0.25, 1.1).translate(0, 0.6, 0), TRIM))
    parts.push(...wheels([3.1, -2.3, -3.4], 0.52, 0.34, 2.05), ...lights(4.12, -4.06, 1.0, 1.2))
  } else if (type === 'squad') {
    parts.push(paint(profile([[1.9, 0.5], [3.6, 0.5], [3.62, 1.45], [3.45, 2.65], [1.9, 2.75]], 2.35), RED))
    parts.push(paint(profile([[3.47, 1.7], [3.33, 2.5], [2.6, 2.55], [2.6, 1.7]], 2.39, 0.02), GLASS))
    parts.push(paint(new THREE.BoxGeometry(5.4, 2.6, 2.4).translate(-0.8, 1.85, 0), WHITE)) // rescue body
    parts.push(paint(new THREE.BoxGeometry(5.44, 0.35, 2.44).translate(-0.8, 1.35, 0), RED)) // band
    for (const x of [-2.6, -0.8, 1.0]) parts.push(paint(new THREE.BoxGeometry(1.5, 1.2, 0.04).translate(x, 2.25, 1.21), STEEL), paint(new THREE.BoxGeometry(1.5, 1.2, 0.04).translate(x, 2.25, -1.21), STEEL))
    parts.push(paint(new THREE.BoxGeometry(0.3, 0.12, 1.5).translate(2.7, 2.81, 0), BAR))
    parts.push(paint(new THREE.BoxGeometry(7.0, 0.25, 1.0).translate(0, 0.55, 0), TRIM))
    parts.push(...wheels([2.7, -2.1, -3.1], 0.5, 0.34, 2.0), ...lights(3.62, -3.52, 0.95, 1.18))
  } else if (type === 'ambulance') {
    parts.push(paint(profile([[1.4, 0.4], [2.75, 0.4], [2.77, 1.1], [2.5, 1.35], [2.05, 2.1], [1.4, 2.15]], 2.0), WHITE))
    parts.push(paint(profile([[2.45, 1.37], [2.05, 2.02], [1.6, 2.02], [1.6, 1.37]], 2.04, 0.02), GLASS))
    parts.push(paint(new THREE.BoxGeometry(4.0, 2.3, 2.1).translate(-0.6, 1.55, 0), WHITE))
    parts.push(paint(new THREE.BoxGeometry(5.4, 0.22, 2.14).translate(0.1, 1.2, 0), RED))
    parts.push(paint(new THREE.BoxGeometry(0.3, 0.12, 1.4).translate(1.6, 2.74, 0), BAR))
    parts.push(...wheels([1.85, -1.75], 0.4, 0.28, 1.78), ...lights(2.77, -2.62, 1.0, 1.0))
  } else if (type === 'crew') {
    parts.push(paint(profile([[1.6, 0.55], [3.3, 0.55], [3.32, 1.45], [3.15, 2.55], [1.6, 2.65]], 2.3), YELLOW))
    parts.push(paint(profile([[3.17, 1.65], [3.03, 2.45], [2.3, 2.5], [2.3, 1.65]], 2.34, 0.02), GLASS))
    parts.push(paint(new THREE.BoxGeometry(4.0, 1.0, 2.3).translate(-0.6, 1.5, 0), YELLOW)) // tipper body
    parts.push(paint(new THREE.BoxGeometry(0.25, 0.9, 2.8).rotateZ(-0.2).translate(3.85, 0.7, 0), STEEL)) // blade
    parts.push(paint(new THREE.BoxGeometry(0.3, 0.12, 1.4).translate(2.5, 2.71, 0), [1, 0.6, 0.1]))
    parts.push(paint(new THREE.BoxGeometry(6.6, 0.25, 1.0).translate(0, 0.55, 0), TRIM))
    parts.push(...wheels([2.4, -1.6, -2.6], 0.48, 0.32, 2.0), ...lights(3.32, -2.62, 0.9, 1.15))
  } else {
    // inflatable rescue boat: two tubes, a hard hull, a console and an outboard
    for (const z of [-0.75, 0.75]) {
      parts.push(paint(new THREE.CylinderGeometry(0.28, 0.28, 3.6, 10).rotateZ(Math.PI / 2).translate(-0.2, 0.42, z), ORANGE))
      parts.push(paint(new THREE.SphereGeometry(0.28, 10, 6).translate(1.6, 0.42, z * 0.85), ORANGE))
    }
    parts.push(paint(new THREE.BoxGeometry(3.6, 0.3, 1.3).translate(-0.1, 0.25, 0), HULL))
    parts.push(paint(new THREE.BoxGeometry(0.5, 0.6, 0.5).translate(0.2, 0.75, 0), WHITE))
    parts.push(paint(new THREE.BoxGeometry(0.35, 0.8, 0.3).translate(-2.15, 0.6, 0), TRIM))
  }
  const g = mergeGeometries(parts)
  g.computeVertexNormals()
  return g
}

export const RESPONDER_LENGTH = { engine: 8.3, squad: 7.2, ambulance: 5.5, boat: 4.2, crew: 7.0 }
/** Where the beacons sit on each responder (height, how far forward). */
export const BEACON = { engine: [3.35, 3.2], squad: [3.1, 2.7], ambulance: [3.0, 1.6], boat: [1.45, 0.2], crew: [2.9, 2.5] }

/** Per-instance opacity (attribute aFade, 0..1) so cars can fade in and out instead of shrinking. */
export function addInstanceFade(m, sh) {
  m.transparent = true
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aFade;\nvarying float vFade;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;')
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vFade;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade;')
}

/** Shadow-pass material that dithers a car's shadow away with its opacity. */
export function fadeDepthMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFade;\nvarying float vFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('void main() {', 'void main() {\n  if (vFade < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;')
  }
  return m
}

/** Vehicle material: glass/tyre colours stay dark, the body takes the instance colour. */
export function vehicleMaterial(envMap) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.5, envMap, envMapIntensity: 0.9 })
  m.onBeforeCompile = (sh) => {
    addInstanceFade(m, sh)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPart;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nif (abs(color.r - 1.0) > 0.01 || abs(color.g - 1.0) > 0.01 || abs(color.b - 1.0) > 0.01) vColor.rgb = color.rgb;\n#endif')
  }
  return m
}

// ----------------------------------------------------------------- people
// parts: 0 torso, 1 skin, 2 hair, 3 left leg, 4 right leg, 5 left arm, 6 right arm, 7 shoes
export function personGeometry() {
  const parts = []
  const leg = (side, part) => {
    const x = side * 0.1
    parts.push(paint(new THREE.CylinderGeometry(0.075, 0.065, 0.84, 5).translate(x, 0.5, 0), [1, 1, 1], part))
    parts.push(paint(new THREE.BoxGeometry(0.12, 0.08, 0.26).translate(x, 0.04, 0.04), [0.1, 0.09, 0.08], part))
  }
  leg(-1, 3)
  leg(1, 4)
  parts.push(paint(new THREE.CylinderGeometry(0.15, 0.13, 0.15, 8).translate(0, 0.95, 0), [1, 1, 1], 8)) // hips (pants)
  parts.push(paint(new THREE.CylinderGeometry(0.19, 0.15, 0.58, 8).translate(0, 1.29, 0), [1, 1, 1], 0))
  parts.push(paint(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 6).translate(0, 1.61, 0), [1, 1, 1], 1)) // neck
  parts.push(paint(new THREE.SphereGeometry(0.115, 7, 5).scale(1, 1.15, 1.05).translate(0, 1.74, 0.01), [1, 1, 1], 1))
  parts.push(paint(new THREE.SphereGeometry(0.12, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 1.77, -0.01), [1, 1, 1], 2))
  for (const side of [-1, 1]) {
    const part = side < 0 ? 5 : 6
    parts.push(paint(new THREE.CylinderGeometry(0.055, 0.045, 0.58, 4).translate(side * 0.24, 1.25, 0), [1, 1, 1], part))
    parts.push(paint(new THREE.SphereGeometry(0.05, 4, 2).translate(side * 0.24, 0.94, 0), [1, 1, 1], part + 10)) // hands (skin)
  }
  const g = mergeGeometries(parts)
  g.computeVertexNormals()
  return g
}

/**
 * Instanced people: aLook = (shirt rgb) via instanceColor, aPants (rgb),
 * aSkin (rgb), aHair (rgb); aWalk = (phase, stride) animates the limbs.
 */
export function personMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPart;\nattribute vec3 aPants;\nattribute vec3 aSkin;\nattribute vec3 aHair;\nattribute vec2 aWalk;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float sw = sin(aWalk.x) * aWalk.y;
          float ang = 0.0; float py = 0.0;
          if (aPart == 3.0) { ang = sw; py = 0.92; }
          else if (aPart == 4.0) { ang = -sw; py = 0.92; }
          else if (aPart == 5.0 || aPart == 15.0) { ang = -sw * 0.8; py = 1.52; }
          else if (aPart == 6.0 || aPart == 16.0) { ang = sw * 0.8; py = 1.52; }
          if (ang != 0.0) {
            float c = cos(ang); float s = sin(ang);
            vec3 p = transformed - vec3(0.0, py, 0.0);
            transformed = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c) + vec3(0.0, py, 0.0);
          }
        }`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        {
          vec3 shirt = vec3(1.0);
          #ifdef USE_INSTANCING_COLOR
            shirt = instanceColor.rgb;
          #endif
          if (aPart == 0.0 || aPart == 5.0 || aPart == 6.0) vColor.rgb = shirt;
          else if (aPart == 3.0 || aPart == 4.0 || aPart == 8.0) vColor.rgb = color.r < 0.5 ? color.rgb : aPants;
          else if (aPart == 1.0 || aPart == 15.0 || aPart == 16.0) vColor.rgb = aSkin;
          else if (aPart == 2.0) vColor.rgb = aHair;
          else vColor.rgb = color.rgb;
        }`,
      )
  }
  return m
}

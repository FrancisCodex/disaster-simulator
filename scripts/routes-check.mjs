// Headless check of the response routing (src/engine/routing.js).
//   node scripts/routes-check.mjs [cityType] [seed]
// Prints, for each fire station: its ways out, the worst travel time across
// the district and the time to the nearest hospital, with all streets open,
// after every bridge is closed, and after the strongest earthquake (6 h).
// Then boxes one station in with rubble (it must show as cut off), floods the
// low ground to compare a fire engine with a boat, and times help from
// outside the district.

import { generateCity } from '../src/engine/cityGen.js'
import { RoadState, RUBBLE } from '../src/engine/roadState.js'
import { Router } from '../src/engine/routing.js'
import { QuakeSim, withGeometry, quakeAzimuth } from '../src/engine/quakeSim.js'
import { QUAKE_LEVELS, GRID } from '../src/engine/config.js'
import { Rng } from '../src/engine/math.js'

const type = process.argv[2] || 'metropolis'
const seed = Number(process.argv[3] || 12345)
const city = generateCity(type, seed, {})
const stations = city.buildings.filter((b) => b.type === 'fire')
const hospitals = city.buildings.filter((b) => b.type === 'hospital')
const fmt = (s) => (s === Infinity ? '  cut off' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`.padStart(9))

function table(title, router) {
  console.log(`\n${title}`)
  console.log('  station  ways out  reach   worst    hospital  from outside')
  for (const s of stations) {
    const f = router.fieldFrom('road', s)
    let worst = 0
    for (let k = 0; k < f.time.length; k++) if (f.time[k] < Infinity && router.roads.road[k]) worst = Math.max(worst, f.time[k])
    const hosp = Math.min(...hospitals.map((h) => router.toBuilding(f, h).time))
    const a = router.access('road', s)
    const out = router.toBuilding(router.fieldFromEdges('road'), s).time
    console.log(`  #${String(s.id).padEnd(6)} ${String(a.doors).padStart(8)}  ${(a.reach * 100).toFixed(0).padStart(4)}%  ${fmt(worst)} ${fmt(hosp)} ${fmt(out)}`)
  }
  console.log(`  open edge roads: ${router.openEdges('road').length} of ${router.edgeCells().length}`)
}

console.log(`${city.name} (${type}, seed ${seed}): ${stations.length} fire stations, ${hospitals.length} hospitals, ${(city.bridgeSpans || []).length} bridge decks`)

// 1. all streets open
const roads = new RoadState(city, seed)
const router = new Router(city, roads)
const t0 = performance.now()
table('All streets open', router)
console.log(`  (${((performance.now() - t0) / (stations.length * 3)).toFixed(1)} ms per field)`)

// 2. every bridge closed
for (const sp of city.bridgeSpans || []) roads.closeBridge(sp)
table('Every bridge closed', router)

// 3. the strongest earthquake: its own closures after 6 h
{
  const qc = generateCity(type, seed, {})
  const lvl = QUAKE_LEVELS.length - 1
  const ev0 = { mech: 'strike', strike: 90, rupture: 'bilateral', ...QUAKE_LEVELS[lvl], mode: 'tier', bearing: null, variability: true, aftershocks: true, freq: null, soil: 'map' }
  const az = quakeAzimuth(ev0, new Rng((seed ^ 0x5bd1e995) >>> 0).float(0, Math.PI * 2))
  const q = new QuakeSim(qc, withGeometry({ ...ev0, az }), { startHour: 10, rng: new Rng((seed ^ 0x5bd1e995) >>> 0), seed })
  for (let t = 0; t < 6 * 3600; t += 60) q.update(60)
  const qr = new Router(qc, q.roads)
  const qs = stations.map((s) => qc.byId.get(s.id))
  console.log(`\nAfter "${QUAKE_LEVELS[lvl].name}" (6 h): ${q.roads.count()} road cells closed`)
  for (const s of qs) {
    const st = q.st.get(s.id)
    const a = qr.access('road', s)
    const f = qr.fieldFrom('road', s)
    const hosp = Math.min(...hospitals.map((h) => qr.toBuilding(f, qc.byId.get(h.id)).time))
    console.log(`  #${String(s.id).padEnd(6)} ${st?.collapsed ? 'collapsed' : `damage ${st?.ds ?? 0}`.padEnd(9)}  ways out ${a.doors}  reach ${(a.reach * 100).toFixed(0)}%  hospital ${fmt(hosp).trim()}  outside help ${a.outside ? 'can reach it' : 'cut off'}`)
  }
}

// 4. one station boxed in by rubble
{
  const r2 = new RoadState(city, seed)
  const ro = new Router(city, r2)
  const s = stations[0]
  for (const k of ro.doorCells('road', s)) r2.close(k, RUBBLE)
  const a = ro.access('road', s)
  console.log(`\nStation #${s.id} boxed in by rubble: ways out ${a.doors}, reach ${(a.reach * 100).toFixed(0)}% → ${a.doors === 0 ? 'cut off (as expected)' : 'NOT cut off (wrong)'}`)
}

// 5. a flood: the lowest third of the ground under 1 m of water
{
  const r3 = new RoadState(city, seed)
  const depth = new Float32Array(GRID * GRID)
  const zs = [...city.z].sort((a, b) => a - b)
  const low = zs[Math.floor(zs.length / 3)]
  for (let k = 0; k < depth.length; k++) if (city.z[k] <= low) depth[k] = 1
  const ro = new Router(city, r3, { depth })
  // a house in the water, as far from the first station as possible
  const s = stations[0]
  const wet = city.buildings.filter((b) => b.type === 'house' && depth[b.y * GRID + b.x] > 0)
  const engine = ro.fieldFrom('road', s)
  const boat = ro.fieldFrom('boat', s)
  let target = null
  for (const b of wet) if (ro.toBuilding(boat, b).time < Infinity && (!target || ro.toBuilding(boat, b).time > ro.toBuilding(boat, target).time)) target = b
  console.log(`\nFlood (lowest third of the ground under 1 m): ${wet.length} houses in the water`)
  if (target) console.log(`  house #${target.id} from station #${s.id}: fire engine ${fmt(ro.toBuilding(engine, target).time).trim()}, boat ${fmt(ro.toBuilding(boat, target).time).trim()} (${ro.route(boat, ro.toBuilding(boat, target).cell).length} cells)`)
  else console.log('  no flooded house a boat can reach from that station')
}

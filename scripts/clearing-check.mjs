// Headless check of the road crews (phase 5.3): a street closed by rubble is
// opened by a crew and the short way round comes back; then how much the
// crews clear after a strong quake.
//
// usage: node scripts/clearing-check.mjs
import { generateCity } from '../src/engine/cityGen.js'
import { GRID } from '../src/engine/config.js'
import { Rng } from '../src/engine/math.js'
import { RoadState, RUBBLE } from '../src/engine/roadState.js'
import { Operations, CLEAR_HOURS } from '../src/engine/operations.js'
import { QuakeSim, withGeometry, quakeAzimuth } from '../src/engine/quakeSim.js'
import { quakeEventFrom } from '../src/engine/game.js'

let fails = 0
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) fails++
}

// 1. a street closed for three cells: the crew opens it, the detour goes
{
  const city = generateCity('metropolis', 12345, {})
  const roads = new RoadState(city, 12345)
  const ops = new Operations(city, roads)
  const station = city.buildings.find((b) => b.type === 'fire')
  ops.addUnit('crew', station)
  // a straight run of 5 street cells (not junctions) east–west, 6+ cells from the station
  let run = null
  for (let j = 30; j < GRID - 30 && !run; j++)
    for (let i = 30; i < GRID - 30 && !run; i++) {
      const ks = [0, 1, 2, 3, 4].map((d) => j * GRID + i + d)
      if (ks.every((k) => roads.road[k] && !roads.junction[k] && roads.axis[k] === 1) && Math.abs(i - station.x) + Math.abs(j - station.y) > 12) run = ks
    }
  const [a, , , , b] = run
  const time = () => ops.router.field('road', [a]).time[b]
  const open = time()
  for (const k of run.slice(1, 4)) roads.close(k, RUBBLE)
  const shut = time()
  console.log(`     ${open.toFixed(0)} s along the street open; ${shut === Infinity ? 'no way' : shut.toFixed(0) + ' s'} round with it closed`)
  check(shut > open * 1.5, 'closing it forces a detour')
  let t = 0
  for (; t < 48 * 3600 && run.slice(1, 4).some((k) => roads.closed[k]); t += 60) ops.update(t, [])
  for (let s = 0; s < 10; s++, t += 60) ops.update(t, [])
  const cleared = time()
  console.log(`     cleared after ${(t / 3600).toFixed(1)} h (3 cells × ${CLEAR_HOURS[RUBBLE]} h, plus the drive); ${cleared.toFixed(0)} s along it now`)
  check(!run.slice(1, 4).some((k) => roads.closed[k]), 'the crew opened all three cells')
  check(run.slice(1, 4).every((k) => roads.narrow[k]), 'one lane left: the rubble is pushed aside')
  check(cleared < shut / 2, 'the short way is back (slower: single file through one lane)')
  check(ops.units[0].state === 'return' || ops.units[0].state === 'idle', `the crew goes home (${ops.units[0].state})`)
}

// 2. after a Severe quake: what the crews clear in a day
{
  const seed = 12345
  const city = generateCity('metropolis', seed, {})
  const ev = quakeEventFrom({ level: 4 })
  const az = quakeAzimuth(ev, new Rng((seed ^ 0x5bd1e995) >>> 0).float(0, Math.PI * 2))
  const q = new QuakeSim(city, withGeometry({ ...ev, az }), { startHour: 10, rng: new Rng((seed ^ 0x5bd1e995) >>> 0), seed })
  const closed = () => q.roads.closed.reduce((n, c) => n + (c ? 1 : 0), 0)
  let peak = 0
  for (let t = 0; t < 24 * 3600; t += 60) {
    q.update(60)
    peak = Math.max(peak, closed())
  }
  const ops = q.ops
  const crews = ops.units.filter((u) => u.type === 'crew')
  console.log(`     ${crews.length} crews (${crews.filter((u) => u.lost).length} lost); ${ops.sections.length} clearing jobs; ${ops.stats.cleared} cells opened in 24 h; closed cells ${peak} at most, ${closed()} now`)
  check(ops.stats.cleared > 0, 'the crews opened streets')
}
console.log(fails ? `${fails} failed` : 'all passed')
process.exit(fails ? 1 : 0)

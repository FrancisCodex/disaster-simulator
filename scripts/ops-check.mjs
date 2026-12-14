// Headless check of the emergency response: the reference scenarios of the
// operations update (docs/operations-update-plan.md, phase 3.5), with deaths,
// rescues and fires, so a change to the response can be compared before and
// after. Also checks that a run repeats exactly for its seed.
//
// usage: node scripts/ops-check.mjs [all|quake|typhoon|boxed] [--json]
import { generateCity } from '../src/engine/cityGen.js'
import { QUAKE_LEVELS, HISTORICAL_TYPHOONS } from '../src/engine/config.js'
import { Rng } from '../src/engine/math.js'
import { QuakeSim, withGeometry, quakeAzimuth } from '../src/engine/quakeSim.js'
import { StormRun } from '../src/engine/stormRun.js'
import { quakeEventFrom, typhoonScenarioFrom, stormCityCoast } from '../src/engine/game.js'
import { Router } from '../src/engine/routing.js'
import { RUBBLE } from '../src/engine/roadState.js'

const which = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'all'
const json = process.argv.includes('--json')

/** Fixed quake scenarios: [city type, seed, level, hours]. */
export const QUAKE_REFS = [
  ['metropolis', 12345, 3, 24],
  ['metropolis', 12345, 4, 24],
  ['metropolis', 777, 4, 24],
  ['rural', 7, 3, 24],
  ['rural', 7, 4, 24],
  ['megacity', 2024, 4, 24],
]
/** Historical typhoons on the cities phase 5b used: [city type, seed, storm id, hours]. */
export const TYPHOON_REFS = [
  ['metropolis', 12345, 'haiyan2013', 36],
  ['metropolis', 12345, 'ketsana2009', 48],
]

/** boxIn: rubble closes every street at the fire stations' doors at the main shock. */
function quake(type, seed, lvl, hours, { boxIn = false } = {}) {
  const city = generateCity(type, seed, {})
  const ev = quakeEventFrom({ level: lvl })
  const az = quakeAzimuth(ev, new Rng((seed ^ 0x5bd1e995) >>> 0).float(0, Math.PI * 2))
  const q = new QuakeSim(city, withGeometry({ ...ev, az }), { startHour: 10, rng: new Rng((seed ^ 0x5bd1e995) >>> 0), seed })
  if (boxIn) {
    const setup = q.setupOps.bind(q)
    q.setupOps = () => {
      const R = new Router(city, q.roads)
      for (const b of city.buildings) if (b.type === 'fire') for (const k of R.doorCells('road', b)) q.roads.close(k, RUBBLE)
      setup()
    }
  }
  for (let t = 0; t < hours * 3600; t += 60) q.update(60)
  const T = q.totals()
  const c = q.deathsByCause
  const out = {
    scenario: `${type} ${seed} quake ${QUAKE_LEVELS[lvl].name} ${hours} h${boxIn ? ', station boxed in' : ''}`,
    dead: Math.round(T.dead),
    collapse: Math.round(c.collapse + c.damage),
    trapped: Math.round(c.trapped),
    injuries: Math.round(c.injuries),
    fire: Math.round(c.fire),
    rescued: Math.round(T.rescued),
    stillTrapped: Math.round(T.trapped),
    treated: Math.round(T.treated),
    waiting: Math.round(T.critUntreated),
    fires: q.fires,
    burntOut: q.burnouts || 0,
  }
  if (q.ops) Object.assign(out, opsLine(q.ops))
  return { out, sig: signature(q) }
}

function storm(type, seed, id, hours) {
  const settings = { typhoon: { mode: 'historical', id }, coast: stormCityCoast(id) }
  const city = generateCity(type, seed, settings.coast ? { coast: { shelf: settings.coast.shelf } } : {})
  const run = new StormRun(city, typhoonScenarioFrom(settings), { startHour: 8, seed })
  const end = hours * 3600
  while (run.time < end - 1) run.advance(Math.min(60, end - run.time), 1e9)
  const T = run.totals ? run.totals() : run.impact.totals()
  const out = {
    scenario: `${type} ${seed} ${HISTORICAL_TYPHOONS.find((h) => h.id === id).name} ${hours} h`,
    dead: Math.round(T.dead),
    rescued: Math.round(run.impact.rescued),
    evacuated: Math.round(T.evacuated ?? 0),
    fires: run.storms.fires,
  }
  if (run.ops) Object.assign(out, opsLine(run.ops))
  return { out, sig: [T.dead, run.impact.rescued].map((v) => v.toFixed(6)).join() }
}

function opsLine(ops) {
  const s = ops.summary()
  const m = (v) => (v == null ? '-' : `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`)
  return { units: ops.units.length, sent: s.dispatched, firstOnScene: `median ${m(s.median)}, 90% ${m(s.p90)}, worst ${m(s.worst)}`, neverReached: s.neverReached, unitsLost: s.lost }
}

function signature(q) {
  let a = 0
  for (const s of q.st.values()) a += s.dead * 1.0001 + s.trapped * 3.7 + (s.burning ? 1 : 0)
  return [a, q.rescued, q.treated].map((v) => v.toFixed(6)).join()
}

const rows = []
const t0 = Date.now()
if (which !== 'typhoon' && which !== 'boxed')
  for (const [type, seed, lvl, h] of QUAKE_REFS) {
    const a = quake(type, seed, lvl, h)
    const b = type === 'metropolis' && seed === 12345 && lvl === 4 ? quake(type, seed, lvl, h) : null
    if (b) a.out.repeatable = a.sig === b.sig
    rows.push(a.out)
    if (!json) console.log(a.out)
  }
if (which === 'all' || which === 'boxed') {
  // the plan's check: a city whose fire stations are cut off by rubble does visibly worse
  for (const [type, seed, lvl, h] of [['rural', 7, 4, 24], ['metropolis', 12345, 4, 24]]) {
    const name = `${type} ${seed} quake ${QUAKE_LEVELS[lvl].name} ${h} h`
    const open = rows.find((r) => r.scenario === name) ?? quake(type, seed, lvl, h).out
    const boxed = quake(type, seed, lvl, h, { boxIn: true }).out
    if (!rows.includes(open)) rows.push(open)
    rows.push(boxed)
    if (!json) console.log(boxed, `boxed in: ${boxed.dead} dead against ${open.dead}, ${boxed.rescued} rescued against ${open.rescued}`)
  }
}
if (which !== 'quake' && which !== 'boxed')
  for (const [type, seed, id, h] of TYPHOON_REFS) {
    const a = storm(type, seed, id, h)
    rows.push(a.out)
    if (!json) console.log(a.out)
  }
if (json) console.log(JSON.stringify(rows))
else console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`)

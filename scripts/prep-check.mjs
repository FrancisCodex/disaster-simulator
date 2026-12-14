// Headless check of the response preparations (docs/operations-update-plan.md,
// phase 6.1): the same quake and typhoon with and without each one, so what
// each buys can be compared. Deaths, the deaths the response can change
// (trapped, untreated injuries, fire), people dug out by crews, response times.
//
// usage: node scripts/prep-check.mjs [quake|typhoon]
import { generateCity } from '../src/engine/cityGen.js'
import { GRID, CELL_ROAD, responsePrep } from '../src/engine/config.js'
import { Rng } from '../src/engine/math.js'
import { QuakeSim, withGeometry, quakeAzimuth } from '../src/engine/quakeSim.js'
import { StormRun } from '../src/engine/stormRun.js'
import { quakeEventFrom, typhoonScenarioFrom, stormCityCoast } from '../src/engine/game.js'

const which = process.argv[2] ?? 'all'
const m = (v) => (v == null ? '-' : `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`)

/** A street cell near the middle of the city, for the staging point. */
function middleStreet(city) {
  let best = null
  let bd = Infinity
  for (let j = 0; j < GRID; j++)
    for (let i = 0; i < GRID; i++) {
      const k = j * GRID + i
      if (city.cellType[k] !== CELL_ROAD || city.bridge?.[k]) continue
      const d = (i - GRID / 2) ** 2 + (j - GRID / 2) ** 2
      if (d < bd) {
        bd = d
        best = { i, j }
      }
    }
  return best
}

function quake(type, seed, lvl, upgrades = {}, staging = false) {
  const city = generateCity(type, seed, {})
  if (staging) city.staging = middleStreet(city)
  const ev = quakeEventFrom({ level: lvl })
  const az = quakeAzimuth(ev, new Rng((seed ^ 0x5bd1e995) >>> 0).float(0, Math.PI * 2))
  const q = new QuakeSim(city, withGeometry({ ...ev, az }), { startHour: 10, rng: new Rng((seed ^ 0x5bd1e995) >>> 0), seed, response: responsePrep(upgrades, city) })
  for (let t = 0; t < 24 * 3600; t += 60) q.update(60)
  const T = q.totals()
  const c = q.deathsByCause
  const s = q.ops.summary()
  return {
    dead: Math.round(T.dead),
    trapped: Math.round(c.trapped),
    injuries: Math.round(c.injuries),
    fire: Math.round(c.fire),
    dugOut: Math.round(q.crewRescued),
    carried: Math.round(q.carried),
    units: Object.entries(s.units).map(([k, n]) => `${n} ${k}`).join(', '),
    first: `median ${m(s.median)}, worst ${m(s.worst)}`,
    never: s.neverReached,
    cleared: s.cleared,
    cut: s.cut.map((x) => `${x.type} ${x.hours.toFixed(1)} h`).join(', ') || 'none',
  }
}

function storm(type, seed, id, upgrades = {}) {
  const settings = { typhoon: { mode: 'historical', id }, coast: stormCityCoast(id) }
  const city = generateCity(type, seed, settings.coast ? { coast: { shelf: settings.coast.shelf } } : {})
  const run = new StormRun(city, typhoonScenarioFrom(settings), { startHour: 8, seed, upgrades })
  const end = 36 * 3600
  while (run.time < end - 1) run.advance(Math.min(60, end - run.time), 1e9)
  const S = run.summary()
  const r = S.response
  return { dead: Math.round(S.dead), drowned: Math.round(S.causes.drowning || 0), boatRescues: Math.round(S.rescued), units: Object.entries(r.units).map(([k, n]) => `${n} ${k}`).join(', '), first: `median ${m(r.median)}, worst ${m(r.worst)}`, never: r.neverReached, cleared: r.cleared, cut: r.cut.map((x) => `${x.type} ${x.hours.toFixed(1)} h`).join(', ') || 'none' }
}

const t0 = Date.now()
if (which !== 'typhoon') {
  const cases = [
    ['none', {}],
    ['more engines ×2', { extraEngines: 2 }],
    ['USAR team', { usarTeam: true }],
    ['water tanks', { waterTanks: true }],
    ['more crews', { extraCrews: true }],
    ['staging point', {}, true],
    ['all of them', { extraEngines: 2, usarTeam: true, waterTanks: true, extraCrews: true }, true],
  ]
  for (const [type, seed, lvl] of [['metropolis', 12345, 4], ['rural', 7, 4]]) {
    console.log(`\n${type} ${seed}, quake level ${lvl}, 24 h`)
    for (const [name, U, st] of cases) console.log(name.padEnd(16), JSON.stringify(quake(type, seed, lvl, U, st)))
  }
}
if (which !== 'quake') {
  console.log('\nmetropolis 12345, Ketsana, 36 h')
  for (const [name, U] of [['none', {}], ['boats ×2', { extraBoats: 2 }], ['engines + crews', { extraEngines: 1, extraCrews: true }]]) console.log(name.padEnd(16), JSON.stringify(storm('metropolis', 12345, 'ketsana2009', U)))
}
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`)

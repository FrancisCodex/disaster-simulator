// Headless check of the player's orders (phase 5.2): a unit sent by hand goes
// where it was sent and stays there; a held incident gets no new units from
// the dispatcher; a priority incident is served first.
//
// usage: node scripts/orders-check.mjs
import { generateCity } from '../src/engine/cityGen.js'
import { Rng } from '../src/engine/math.js'
import { QuakeSim, withGeometry, quakeAzimuth } from '../src/engine/quakeSim.js'
import { quakeEventFrom } from '../src/engine/game.js'

function quake(seed = 12345, lvl = 4) {
  const city = generateCity('metropolis', seed, {})
  const ev = quakeEventFrom({ level: lvl })
  const az = quakeAzimuth(ev, new Rng((seed ^ 0x5bd1e995) >>> 0).float(0, Math.PI * 2))
  return new QuakeSim(city, withGeometry({ ...ev, az }), { startHour: 10, rng: new Rng((seed ^ 0x5bd1e995) >>> 0), seed })
}
const step = (q, s) => {
  for (let t = 0; t < s; t += 60) q.update(60)
}
let fails = 0
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) fails++
}

// 1. sending by hand overrides auto-dispatch
{
  const q = quake()
  while (!q.ops) q.update(60)
  step(q, 600)
  const ops = q.ops
  const u = ops.units.find((x) => x.type === 'engine' && x.job)
  // the biggest collapse it isn't working at: open for hours
  const away = [...ops.incidents.values()].filter((i) => i.kind === 'rescue' && i !== u.job).sort((a, b) => b.people - a.people)[0]
  const why = ops.assign(u, away.key)
  check(why === '', `engine ${u.id} sent by hand to ${away.key} (${why || 'accepted'})`)
  step(q, 300)
  check(ops.incidents.has(away.key) && u.job === away, `it is still on ${away.key} after 5 min (${u.state})`)
  const amb = ops.units.find((x) => x.type === 'ambulance' && x.load > 0)
  if (amb) check(ops.assign(amb, away.key) !== '', 'an ambulance carrying patients is refused')
  check(ops.assign(ops.units.find((x) => x.type === 'ambulance'), [...ops.incidents.values()].find((i) => i.kind === 'fire')?.key ?? away.key) !== '', 'an ambulance is refused at a fire')
}

// 2. hold: no new units; priority: served first (against the same run without orders)
{
  const run = (orders) => {
    const q = quake()
    while (!q.ops) q.update(60)
    const ops = q.ops
    // the main shock's incidents before anyone is sent: the most and the least urgent collapse
    const list = [...ops.incidents.values()].filter((i) => i.kind === 'rescue').sort((a, b) => b.priority - a.priority)
    const top = list[0]
    // the least urgent collapse engines can work at too (the city's one rescue truck is rarely free)
    const low = list.filter((i) => i.need.engine).pop()
    if (orders) {
      ops.setOrder(top.key, { hold: true })
      ops.setOrder(low.key, { urgent: true })
    }
    const before = new Set([...top.units]) // sent in the same step the response started, before any order
    const sentTop = new Set()
    let lowFirst = null
    for (let t = 0; t < 6 * 3600; t += 60) {
      q.update(60)
      for (const u of top.units) if (!before.has(u)) sentTop.add(u)
      if (lowFirst == null && [...low.units].length) lowFirst = t
    }
    return { top: top.key, low: low.key, sentTop: sentTop.size, lowFirst }
  }
  const a = run(false)
  const b = run(true)
  console.log('     without orders:', a)
  console.log('     with orders:   ', b)
  check(b.sentTop === 0 && a.sentTop > 0, `held ${b.top}: ${a.sentTop} units sent without the hold, ${b.sentTop} with it`)
  check(b.lowFirst != null && (a.lowFirst == null || b.lowFirst < a.lowFirst), `priority ${b.low}: first unit sent at ${b.lowFirst} s with the order, ${a.lowFirst ?? 'never'} without`)
}
console.log(fails ? `${fails} failed` : 'all passed')
process.exit(fails ? 1 : 0)

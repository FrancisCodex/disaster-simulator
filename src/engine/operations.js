// The emergency response: fire engines, rescue squads, ambulances and rescue
// boats as units that leave their base, drive the streets the simulation has
// left open (Router over RoadState) and work at a particular incident.
// Headless, like the rest of the simulation: QuakeSim and StormRun each own
// one, so the quake's "without preparations" run and the typhoon's report
// workers respond the same way the player watched.
//
// Each step the simulation hands over its incidents ({ key, kind, b, need,
// priority }: a building on fire, a collapse with people trapped, injured
// people waiting for an ambulance, people in danger in a flood), and asks back
// which units are working where. Units move on a continuous clock: a unit
// knows the cells of its route and when it reaches each one, so the picture
// can draw it anywhere along the way.
//
// Travel times are symmetric (Router averages the two cells' speeds), so the
// field from an incident gives every unit's time to it, and following the
// field's `from` pointers from a unit's cell is the unit's route there.
//
// Times and capacities are first estimates; see docs/operations-update-plan.md §4.

import { Router } from './routing.js'
import { GRID, CELL } from './config.js'
import { cellToWorld } from './cityGen.js'
import { RUBBLE, SLIDE, BRIDGE, TREE, POLE } from './roadState.js'

/** Seconds from the call to rolling out of the station: NFPA 1710 (80 s for fire calls, 60 s for medical); a boat has to be launched. */
export const TURNOUT = { engine: 80, squad: 80, ambulance: 60, boat: 300, crew: 300 }
/** How each kind of unit gets about. */
const MODE = { engine: 'road', squad: 'road', ambulance: 'road', boat: 'boat', crew: 'road' }
/** People a unit carries: critically injured patients in an ambulance, evacuees in a rescue boat (verify). */
export const CARRY = { ambulance: 2, boat: 4 }
/** Seconds to load and to hand over at the far end. */
export const LOAD = { ambulance: 300, boat: 240 }
export const HANDOVER = { ambulance: 600, boat: 180 }
/** The kinds of unit that can work an incident of each kind (the player can send any of them, needed or not). */
export const KIND_TYPES = { fire: ['engine'], rescue: ['squad', 'engine'], casualty: ['ambulance'], flood: ['boat'], road: ['crew'] }

/**
 * Hours a road crew (a loader and a chainsaw team) takes to open a closed road
 * cell (10 m), by what closed it. Through rubble and landslide debris it pushes
 * one lane open and the street stays narrowed; a fallen tree or pole is cut up
 * and cleared away. A fallen bridge can't be cleared. First estimates (verify):
 * Japan opened one lane on its coastal routes from the day after the 2011
 * quake; typhoon clearing crews report a few fallen trees a day each.
 */
export const CLEAR_HOURS = { [TREE]: 4, [POLE]: 4, [RUBBLE]: 8, [SLIDE]: 12 }
/** The most closed cells one clearing job takes on: a longer blockage is split into jobs this long. */
export const SECTION_CELLS = 6
/** Cleared rubble or slide pushed to one side: the share of the carriageway it still covers (one lane left). */
const PUSHED_ASIDE = 0.4

/** Hours to open cell k, or 0 if a crew can't (a bridge, or open already). */
export function clearHours(closed) {
  if (!closed || closed & BRIDGE) return 0
  let h = 0
  for (const bit of [RUBBLE, SLIDE, TREE, POLE]) if (closed & bit) h = Math.max(h, CLEAR_HOURS[bit])
  return h
}

/**
 * The city's own fleet, by what it has to keep it (real vehicles; rough figures
 * for the Philippines and similar cities, verify):
 *   stationMax: the most engines one station keeps; squads: rescue trucks in
 *   the city, at its largest stations; govAmbulances: a government EMS fleet
 *   (the city's disaster office) based at the city hall, on top of the hospitals'.
 * A rural town: 1 engine a station, 1–2 ambulances a hospital. A metropolis:
 * 4–7 engines, 10–15 ambulances. A megacity: 10–15 engines, 20–30 ambulances.
 */
export const FLEET = {
  rural: { stationMax: 1, squads: 0, govAmbulances: 0 },
  metropolis: { stationMax: 3, squads: 1, govAmbulances: 4 },
  megacity: { stationMax: 3, squads: 2, govAmbulances: 6 },
}
/** How much faster a squad trained and equipped for collapsed buildings (USAR, medium team) digs people out (verify). */
export const USAR_RATE = 2
/** The buildings whose road access the report follows: where units are based, where people are taken. */
const FACILITIES = new Set(['fire', 'hospital', 'shelter'])
/** Hospital beds for each ambulance a hospital runs (at least one). */
export const BEDS_PER_AMBULANCE = 25

/** Floor area of a station (m²). */
const stationArea = (b) => b.area ?? b.w * b.d * 100 * (b.floors ?? 1)

/**
 * The vehicles each building keeps, as [building, type][]: engines by the
 * size of the station (one, a second over 600 m² of floor, a third over
 * 1,200 m², up to the city's limit; its headquarters, the largest, keeps at
 * least two where it can), rescue trucks at the largest stations, ambulances
 * by hospital beds, the government's ambulances at the city hall, and a
 * road-clearing crew at every station.
 * types: the vehicle types the run uses (a typhoon has no rescue trucks or ambulances of its own).
 * extra: what the player added before the disaster (the Response upgrades):
 *   engines, crews: more of each at every station (above the city's own limit);
 *   usar: the rescue squads are trained for collapses, and a city without one gets one at its main station.
 */
export function fleetFor(city, types = ['engine', 'squad', 'ambulance', 'crew'], extra = {}) {
  const F = FLEET[city.type] ?? FLEET.metropolis
  const live = city.buildings.filter((b) => !b.removed)
  const stations = live.filter((b) => b.type === 'fire').sort((a, b) => stationArea(b) - stationArea(a))
  const out = []
  stations.forEach((b, q) => {
    const a = stationArea(b)
    let n = Math.min(F.stationMax, 1 + (a >= 600 ? 1 : 0) + (a >= 1200 ? 1 : 0))
    if (q === 0) n = Math.max(n, Math.min(2, F.stationMax))
    n += extra.engines ?? 0
    if (types.includes('engine')) for (let k = 0; k < n; k++) out.push([b, 'engine'])
    if (types.includes('squad') && (q < F.squads || (q === 0 && extra.usar))) out.push([b, 'squad'])
    if (types.includes('crew')) for (let k = 0; k < 1 + (extra.crews ?? 0); k++) out.push([b, 'crew'])
  })
  if (types.includes('ambulance')) {
    for (const b of live) if (b.type === 'hospital') for (let k = 0; k < Math.max(1, Math.round((b.beds ?? 0) / BEDS_PER_AMBULANCE)); k++) out.push([b, 'ambulance'])
    const hall = live.find((b) => b.type === 'civic')
    if (hall) for (let k = 0; k < F.govAmbulances; k++) out.push([hall, 'ambulance'])
  }
  return out
}

/**
 * How urgent an incident is, for the dispatcher: lives at risk first (people
 * trapped, in a burning building, in danger in the water, casualties waiting),
 * then how likely a fire is to spread (0–1: burning neighbours close by,
 * downwind), then the property at stake.
 */
export function priority({ lives = 0, spread = 0, value = 0 }) {
  return 1000 * Math.min(lives, 50) + 100 * Math.min(1, spread) + Math.min(99, value / 1e6)
}

/**
 * Hours before crews from neighbouring towns get to the district's edge after
 * they are called: about an hour when only this district was hit, and up to
 * three when the neighbours are dealing with the same disaster (regional,
 * 0–1). Specialist heavy-rescue (USAR) teams from further away take longer
 * (FEMA task forces mobilise within 6 h, then travel) (verify).
 */
export function aidDelay(regional, kind = 'neighbours') {
  const r = Math.max(0, Math.min(1, regional))
  return kind === 'usar' ? 8 + 4 * r : 1 + 2 * r
}

export class Operations {
  /**
   * roads: the run's RoadState. depth: FloodSim.h, or null. hooks, all optional:
   *   board(kind, b, max) → n   people taken on at building b (ambulance, boat)
   *   land(kind, n, dest, from) n people from building `from` delivered to dest (a hospital,
   *                             a shelter), or left at `from` (dest null) when there is nowhere to go
   *   destinations(kind, u) → [b] where an ambulance or boat takes its people (u: the unit, or
   *                             none when the dispatcher only asks whether there is anywhere)
   *   canOperate(t) → bool      whether crews go out at all (not in a typhoon's worst winds)
   *   canOperate(t) → bool      whether crews can drive at all (not in a typhoon's worst winds)
   */
  constructor(city, roads, { depth = null, hooks = {}, staging = -1 } = {}) {
    this.city = city
    this.roads = roads
    this.router = new Router(city, roads, { depth })
    this.hooks = hooks
    this.units = []
    this.incidents = new Map()
    this.time = 0
    this.version = -1
    this.stats = { dispatched: 0, responses: [], unreached: 0, lost: 0, aid: 0 }
    this.log = [] // { t, text, level } for the game's feed
    this.orders = new Map() // incident key → { hold, urgent }: the player's orders, kept while the incident is open
    // road clearing: closed cells grouped into jobs (sections) as they close
    this.sectionOf = new Int32Array(GRID * GRID).fill(-1) // cell → section id, -1 if none
    this.sections = [] // { id, key, cells: number[], done: hours worked on the cell being opened, b }
    this.roadVersion = -1
    this.stats.cleared = 0
    // a staging point the city set up beforehand: crews from outside report there, not at the district's edge
    this.staging = staging
    // facilities cut off: no open way to their doors, or none from outside the district
    this.cut = new Map() // building id → { b, since, total, first, why }
    this.cutKey = ''
  }

  /** A unit of `type` based at building `home` (a station or hospital; null for crews from outside, at the edge). */
  addUnit(type, home, { aid = false, rate = 1 } = {}) {
    const u = { id: this.units.length, type, home, aid, rate, state: aid ? 'outside' : 'idle', job: null, cell: -1, route: null, load: 0, dest: null, until: 0, lost: false }
    // at its base's door: an open one if there is one (a base boxed in by rubble keeps its units in)
    if (home) u.cell = this.router.doorCells(MODE[type], home)[0] ?? this.router.doorCells('road', home)[0] ?? this.router.streetDoors(home)[0] ?? -1
    this.units.push(u)
    if (aid) this.stats.aid++
    return u
  }

  /** Unit u is out of action (its station collapsed or flooded with it inside). */
  loseUnit(u) {
    if (u.lost) return
    this.release(u)
    u.lost = true
    u.state = 'lost'
    u.route = null
    this.stats.lost++
  }

  /**
   * Station or hospital b is wrecked or flooded: the units waiting in it (of
   * the given types, or all) are lost; those out on a job carry on. Returns how many.
   */
  baseLost(b, types = null) {
    let n = 0
    for (const u of this.units)
      if (u.home === b && !u.lost && u.state === 'idle' && (!types || types.includes(u.type))) {
        this.loseUnit(u)
        n++
      }
    return n
  }

  /** The units at work on incident `key` now, as a work rate per type ({ engine: 2, squad: 1 }: each unit's rate summed). */
  crews(key) {
    const out = {}
    const inc = this.incidents.get(key)
    if (inc) for (const u of inc.units) if (u.state === 'onscene') out[u.type] = (out[u.type] ?? 0) + u.rate
    return out
  }

  /** Unit u has a new base (boats moved to a shelter before the flood): it goes there when it has nothing else to do. */
  rehome(u, b) {
    u.home = b
    u.homeCell = this.router.doorCells(MODE[u.type], b)[0] ?? this.router.doorCells('road', b)[0] ?? this.router.streetDoors(b)[0] ?? u.cell
    if (u.state === 'idle' && !this.go(u, b, this.time, 'return')) u.cell = u.homeCell
  }

  /** Send unit u to incident inc now; false if it can't get there. */
  send(u, inc) {
    if (u.job) u.job.units.delete(u)
    u.job = null
    if (!this.go(u, inc.b, this.time, 'enroute')) return false
    u.job = inc
    inc.units.add(u)
    this.stats.dispatched++
    return true
  }

  /**
   * Bring the response up to time t (s). incidents: the simulation's current
   * list; one that has gone (put out, everyone out) is closed and its units sent
   * on. Then free units are sent to the incidents still short of them.
   */
  update(t, incidents) {
    this.router.setTime(t)
    const ok = this.hooks.canOperate ? this.hooks.canOperate(t) : true
    if (ok) this.clearRoads(t)
    incidents = this.units.some((u) => u.type === 'crew') ? incidents.concat(this.roadIncidents(incidents)) : incidents
    // incidents: open the new, close the finished
    const seen = new Set()
    for (const x of incidents) {
      seen.add(x.key)
      let inc = this.incidents.get(x.key)
      if (!inc) this.incidents.set(x.key, (inc = { ...x, opened: t, units: new Set(), first: null }))
      inc.need = x.need
      inc.priority = x.priority
      inc.people = x.people ?? 0
      if (x.rank) inc.rank = x.rank
      const o = this.orders.get(x.key)
      inc.hold = !!o?.hold
      inc.urgent = !!o?.urgent
    }
    for (const [key, inc] of this.incidents) {
      if (seen.has(key)) continue
      for (const u of [...inc.units]) this.release(u)
      if (inc.first == null && inc.kind !== 'road') this.stats.unreached++
      this.incidents.delete(key)
      this.orders.delete(key)
    }
    // the streets changed: units on the move take the new best way
    const rerouted = this.roads.version !== this.version
    this.version = this.roads.version
    for (const u of this.units) this.advance(u, t, rerouted)
    this.time = t
    this.watchAccess(t)
    if (ok) this.dispatch(t)
  }

  /**
   * Follow the stations, hospitals and shelters that are cut off: no open
   * street at their doors, or none that links them to the roads into the
   * district. Worked out again when the streets change (and, in a flood, when
   * the router refreshes the water).
   */
  watchAccess(t) {
    const R = this.router
    const key = `${this.roads.version}:${R.stamp}`
    if (key === this.cutKey) return
    this.cutKey = key
    const f = R.fieldFromEdges('road')
    for (const b of this.city.buildings) {
      if (b.removed || !FACILITIES.has(b.type)) continue
      const doors = R.doorCells('road', b)
      // 'doors': every street at its doors is closed or under water; 'outside': open there, but in a pocket the roads into the district don't reach
      const why = !doors.length ? 'doors' : R.toBuilding(f, b).time < Infinity ? null : 'outside'
      let c = this.cut.get(b.id)
      if (why) {
        if (!c) this.cut.set(b.id, (c = { b, since: null, total: 0, first: t, why }))
        if (c.since == null) {
          c.since = t
          c.why = why
        }
      } else if (c && c.since != null) {
        c.total += t - c.since
        c.since = null
      }
    }
  }

  /** The facilities that were cut off, longest first: { b, hours, first, still, why }. */
  cutOff(t = this.time) {
    return [...this.cut.values()]
      .map((c) => ({ b: c.b, hours: (c.total + (c.since != null ? t - c.since : 0)) / 3600, first: c.first, still: c.since != null, why: c.why }))
      .filter((c) => c.hours > 0)
      .sort((a, b) => b.hours - a.hours)
  }

  // ------------------------------------------------------------------ moving

  /** Where unit u is at time t: the cell of its route it has reached. */
  cellAt(u, t) {
    const R = u.route
    if (!R) return u.cell
    let i = 0
    while (i + 1 < R.cells.length && R.times[i + 1] <= t) i++
    return R.cells[i]
  }

  /**
   * A route from unit u's cell at time t to wherever field f leads (its source):
   * { cells, times } with the time each cell is reached, or null if f can't
   * reach the unit. A unit standing at a building starts from that building's
   * best door; one outside the district from the best open edge road.
   */
  routeTo(u, f, t, depart = t) {
    const R = this.router
    let c = u.cell
    if (u.state !== 'outside' && c < 0) return null
    if (u.state === 'outside' && this.staged(f)) c = this.staging
    else if (u.state === 'outside') {
      let best = Infinity
      c = -1
      for (const e of R.openEdges(f.mode === 'crew' ? 'road' : f.mode))
        if (f.time[e] < best) {
          best = f.time[e]
          c = e
        }
    } else if (!(f.time[c] < Infinity) && u.home && u.state === 'idle') c = R.toBuilding(f, u.home).cell
    if (c < 0 || !(f.time[c] < Infinity)) return null
    const T = f.time[c]
    const cells = []
    const times = []
    for (let k = c; k >= 0; k = f.from[k]) {
      cells.push(k)
      times.push(depart + (T - f.time[k]))
    }
    return { cells, times }
  }

  /** Seconds unit u needs to reach the source of field f from where it is now (turnout included). */
  eta(u, f) {
    const R = this.router
    const turnout = u.state === 'idle' && !u.aid && u.cell === this.homeCell(u) ? TURNOUT[u.type] : 0
    if (u.state === 'outside' && this.staged(f)) return f.time[this.staging] + turnout + (f.walk ?? 0)
    if (u.state === 'outside') {
      let best = Infinity
      for (const e of R.openEdges(f.mode === 'crew' ? 'road' : f.mode)) best = Math.min(best, f.time[e])
      return best + turnout + (f.walk ?? 0)
    }
    let c = u.cell
    let T = c >= 0 ? f.time[c] : Infinity
    if (!(T < Infinity) && u.home && u.state === 'idle') T = R.toBuilding(f, u.home).time
    return T + turnout + (f.walk ?? 0)
  }

  /** Do crews from outside leave from the staging point for field f? (it is set, open, and f reaches it) */
  staged(f) {
    const k = this.staging
    return k >= 0 && !this.roads.closed[k] && f.time[k] < Infinity
  }

  homeCell(u) {
    return u.homeCell ?? (u.homeCell = u.cell)
  }

  /**
   * The field a unit follows to building b: home by its own doors, to a job
   * or a hospital as close as the streets allow, walking the rest (f.walk).
   */
  fieldFor(type, b, state) {
    if (state === 'return') return this.router.fieldFrom(MODE[type], b)
    // to a job an engine or rescue crew may finish on foot over a closed street's rubble
    // (an ambulance has to get to its patients: those carried out by hand are the simulation's;
    // a road crew's loader can't climb rubble: it clears its way from the open end)
    return this.router.fieldTo(state === 'enroute' && MODE[type] === 'road' && !CARRY[type] && type !== 'crew' ? 'crew' : MODE[type], b)
  }

  /** Where unit u's vehicle stops on route R: the last cell before it would have to leave the open streets. */
  parkCell(R) {
    let k = R.cells[0]
    for (const c of R.cells) {
      if (this.roads.closed[c]) break
      k = c
    }
    return k
  }

  /** Send unit u to building b, leaving at t (after turnout if it's waiting at its station). */
  go(u, b, t, state) {
    const f = this.fieldFor(u.type, b, state)
    const turnout = u.state === 'idle' && !u.aid && u.cell === this.homeCell(u) ? TURNOUT[u.type] : 0
    const r = this.routeTo(u, f, t, t + turnout)
    if (!r) return false
    if (u.state === 'outside') u.entered = t
    u.route = r
    u.target = b
    u.state = state
    u.until = r.times[r.times.length - 1] + (f.walk ?? 0)
    return true
  }

  /** Unit u has no job any more: back to base (aid crews wait where they are). */
  release(u) {
    if (u.job) u.job.units.delete(u)
    u.job = null
    if (u.lost) return
    if (u.load > 0) return // still carrying people: it finishes the trip
    if (u.aid || !u.home) {
      u.state = 'idle'
      u.route = null
      return
    }
    if (!this.go(u, u.home, this.time, 'return')) {
      u.state = 'idle'
      u.route = null
    }
  }

  /** Run unit u's clock forward to t. */
  advance(u, t, rerouted) {
    for (let guard = 0; guard < 8; guard++) {
      if (u.state === 'lost' || u.state === 'outside') return
      if (u.route) u.cell = this.cellAt(u, Math.min(t, u.until))
      if (rerouted && u.route && u.target && u.until > t) {
        // the best way to the same place on the streets as they are now, from where the unit is
        const f = this.fieldFor(u.type, u.target, u.state)
        const r = this.routeTo(u, f, t, Math.max(t, u.route.times[0]))
        if (r) {
          u.route = r
          u.until = r.times[r.times.length - 1] + (f.walk ?? 0)
        } else if (u.state !== 'transport') {
          // cut off on the way: it drops this job
          const inc = u.job
          this.release(u)
          if (inc) inc.blocked = t
        }
        rerouted = false
      }
      if (u.until > t) return
      const at = u.until
      switch (u.state) {
        case 'enroute': {
          if (u.route) u.cell = this.parkCell(u.route)
          u.route = null
          const inc = u.job
          if (!inc) {
            this.release(u)
            break
          }
          if (inc.first == null) {
            inc.first = at
            if (inc.kind !== 'road') this.stats.responses.push(at - inc.opened)
          }
          if (CARRY[u.type]) {
            const n = this.hooks.board ? this.hooks.board(u.type, inc.b, CARRY[u.type]) : 0
            if (n > 0) {
              u.load = n
              u.state = 'loading'
              u.until = at + LOAD[u.type]
            } else this.release(u)
          } else {
            u.state = 'onscene'
            u.until = Infinity
          }
          break
        }
        case 'loading': {
          // off to the nearest place that takes them
          const f = this.nearestDestination(u)
          if (!f || !this.go(u, f.b, at, 'transport')) {
            // nowhere to take them: they stay where they are (dest null)
            this.hooks.land?.(u.type, u.load, null, u.job?.b)
            u.load = 0
            this.release(u)
            break
          }
          u.dest = f.b
          break
        }
        case 'transport': {
          u.route = null
          u.state = 'handover'
          u.until = at + HANDOVER[u.type]
          break
        }
        case 'handover': {
          this.hooks.land?.(u.type, u.load, u.dest, u.job?.b)
          u.load = 0
          u.dest = null
          // straight back for more if the incident is still open and short of help
          const inc = u.job
          if (inc && this.incidents.has(inc.key) && this.go(u, inc.b, at, 'enroute')) break
          this.release(u)
          break
        }
        case 'return': {
          u.route = null
          u.state = 'idle'
          u.until = 0
          u.cell = this.homeCell(u)
          return
        }
        default:
          return
      }
    }
  }

  /** The closest place unit u can take its people: { b, field } or null. */
  nearestDestination(u) {
    const list = this.hooks.destinations ? this.hooks.destinations(u.type, u) : []
    let best = null
    let bt = Infinity
    for (const b of list) {
      const f = this.fieldFor(u.type, b, 'transport')
      const T = u.cell >= 0 ? f.time[u.cell] + f.walk : Infinity
      if (T < bt) {
        bt = T
        best = { b }
      }
    }
    return best
  }

  // ---------------------------------------------------------------- dispatch

  /** Free units go to the open incidents still short of them, most urgent first, nearest unit first. */
  dispatch(t) {
    const free = this.units.filter((u) => !u.job && !u.lost && (u.state === 'idle' || u.state === 'return' || u.state === 'outside') && (u.state !== 'outside' || u.arrives <= t))
    if (!free.length) return
    const types = new Set(free.map((u) => u.type))
    for (const type of types) {
      // an ambulance or boat is no use with nowhere to take people
      if (CARRY[type] && this.hooks.destinations && !this.hooks.destinations(type).length) continue
      // each kind of unit ranks the incidents its own way (inc.rank[type]), else by inc.priority
      // the player's priority incidents first; held ones get nobody new
      const rank = (inc) => (inc.urgent ? 1e7 : 0) + (inc.rank?.[type] ?? inc.priority)
      const list = [...this.incidents.values()].filter((inc) => inc.need[type] && !inc.hold).sort((a, b) => rank(b) - rank(a))
      let left = free.filter((u) => u.type === type)
      for (const inc of list) {
        if (!left.length) break
        let have = 0
        for (const u of inc.units) if (u.type === type) have++
        while (have < inc.need[type] && left.length) {
          const f = this.fieldFor(type, inc.b, 'enroute')
          let best = null
          let bt = Infinity
          for (const u of left) {
            const T = this.eta(u, f)
            if (T < bt) {
              bt = T
              best = u
            }
          }
          if (!best || !this.send(best, inc)) break
          left = left.filter((u) => u !== best)
          have++
        }
      }
    }
  }

  // ------------------------------------------------------------ road clearing

  /**
   * The road-clearing jobs: every closed cell a crew can open belongs to one
   * section of up to SECTION_CELLS neighbouring closed cells, made as the
   * cells close and kept until they are open (so a crew's progress stays with
   * its job). Most urgent: a section at a station's, hospital's or shelter's
   * doors, then one near incidents with people waiting (more people, more
   * urgent), then the rest. `incidents`: the simulation's list this step.
   */
  roadIncidents(incidents) {
    const R = this.roads
    if (R.version !== this.roadVersion) {
      this.roadVersion = R.version
      for (let k = 0; k < GRID * GRID; k++) if (clearHours(R.closed[k]) && this.sectionOf[k] < 0) this.addToSection(k)
    }
    const bases = new Set()
    for (const u of this.units) if (u.home) bases.add(u.home)
    for (const b of this.hooks.destinations?.('ambulance') ?? []) bases.add(b)
    const near = (b, x, r) => x.x - r <= b.x + b.w - 1 && b.x - r <= x.x + x.w - 1 && x.y - r <= b.y + b.d - 1 && b.y - r <= x.y + x.d - 1
    const out = []
    for (const S of this.sections) {
      if (!S.cells.length) continue
      let p = 1
      for (const b of bases) if (near(S.b, b, 2)) p += 20000
      for (const x of incidents) if (near(S.b, x.b, 8)) p += 10 * Math.min(x.people ?? 0, 50) + (this.incidents.get(x.key)?.blocked ? 500 : 0)
      out.push({ key: S.key, kind: 'road', b: S.b, people: 0, need: { crew: 1 }, priority: p, section: S })
    }
    return out
  }

  /** Closed cell k joins the section of a closed neighbour that has room, or starts a new one. */
  addToSection(k) {
    const i = k % GRID
    const j = (k - i) / GRID
    let S = null
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di
      const jj = j + dj
      if (ii < 0 || jj < 0 || ii >= GRID || jj >= GRID) continue
      const s = this.sectionOf[jj * GRID + ii]
      if (s >= 0 && this.sections[s].cells.length && this.sections[s].cells.length < SECTION_CELLS && !this.sections[s].started) {
        S = this.sections[s]
        break
      }
    }
    if (!S) {
      const id = this.sections.length
      S = { id, key: `road:${id}`, cells: [], done: 0, started: false, b: { id: `road:${id}`, type: 'road', x: i, y: j, w: 1, d: 1, floors: 1, cx: cellToWorld(i), cz: cellToWorld(j) } }
      this.sections.push(S)
    }
    S.cells.push(k)
    this.sectionOf[k] = S.id
    // the job's footprint: the box round its cells (crews pull up at its edge)
    const b = S.b
    const x0 = Math.min(b.x, i)
    const y0 = Math.min(b.y, j)
    b.w = Math.max(b.x + b.w - 1, i) - x0 + 1
    b.d = Math.max(b.y + b.d - 1, j) - y0 + 1
    b.x = x0
    b.y = y0
    b.cx = cellToWorld(x0) + ((b.w - 1) * CELL) / 2
    b.cz = cellToWorld(y0) + ((b.d - 1) * CELL) / 2
  }

  /**
   * Crews at work open their section a cell at a time, nearest the open
   * street first: rubble and slide debris pushed aside to leave one lane, a
   * tree or pole cleared away.
   */
  clearRoads(t) {
    const dt = t - this.time
    if (!(dt > 0)) return
    const R = this.roads
    for (const inc of this.incidents.values()) {
      if (inc.kind !== 'road') continue
      const S = inc.section
      let rate = 0
      for (const u of inc.units) if (u.state === 'onscene') rate += u.rate
      if (!rate) continue
      S.started = true
      S.done += (dt / 3600) * rate
      for (let guard = 0; guard < SECTION_CELLS && S.cells.length; guard++) {
        // the cell to open next: one beside an open street, if any
        S.cells = S.cells.filter((k) => clearHours(R.closed[k]))
        if (!S.cells.length) break
        const k = S.cells.find((c) => this.besideOpen(c)) ?? S.cells[0]
        const h = clearHours(R.closed[k])
        if (S.done < h) break
        S.done -= h
        const pushed = R.closed[k] & (RUBBLE | SLIDE)
        R.clear(k, TREE | POLE)
        if (pushed) R.openLane(k, PUSHED_ASIDE)
        S.cells = S.cells.filter((c) => c !== k)
        this.sectionOf[k] = -1
        this.stats.cleared++
      }
    }
  }

  /** Is closed cell k next to an open street? */
  besideOpen(k) {
    const R = this.roads
    const i = k % GRID
    const j = (k - i) / GRID
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di
      const jj = j + dj
      if (ii < 0 || jj < 0 || ii >= GRID || jj >= GRID) continue
      const n = jj * GRID + ii
      if (R.road[n] && !R.closed[n]) return true
    }
    return false
  }

  // ------------------------------------------------------- the player's orders

  /** Hold an incident (no more units sent by the dispatcher) or make it a priority: patch { hold, urgent }. */
  setOrder(key, patch) {
    const inc = this.incidents.get(key)
    if (!inc) return false
    const o = { ...(this.orders.get(key) ?? {}), ...patch }
    this.orders.set(key, o)
    inc.hold = !!o.hold
    inc.urgent = !!o.urgent
    return true
  }

  /**
   * The player sends unit u to incident `key` now, whatever it was doing (it
   * stops other work, but finishes a trip with people on board). Auto-dispatch
   * then leaves it there. Returns '' when sent, or why it couldn't go.
   */
  assign(u, key) {
    const inc = this.incidents.get(key)
    if (!inc) return 'that incident is over'
    if (!u || u.lost) return 'that unit is out of action'
    if (u.state === 'outside' && !(u.arrives <= this.time)) return 'it has not reached the district yet'
    if (u.load > 0) return 'it is carrying people: it goes once they are handed over'
    const ok = KIND_TYPES[inc.kind] ?? Object.keys(inc.need)
    if (!ok.includes(u.type)) return `a ${u.type} can't help there`
    if (u.job === inc) return ''
    const prev = u.job
    const state = u.state
    if (u.state === 'onscene' || u.state === 'loading') u.state = 'idle' // leaves where it was working
    if (!this.send(u, inc)) {
      u.state = state
      if (prev && u.job == null) {
        u.job = prev
        prev.units.add(u)
      }
      return 'no way there on the open streets'
    }
    u.manual = true
    return ''
  }

  /** The player sends unit u back to its base (it finishes a trip with people on board first). */
  recall(u) {
    if (!u || u.lost || u.state === 'outside' || u.load > 0) return false
    if (u.state === 'onscene') u.state = 'idle'
    this.release(u)
    return true
  }

  /**
   * Crews from outside the district: n units of type, ready at the district's
   * edge from time `at` (s), coming in by whichever road is open and nearest
   * the job they are given. Once in, they stay to help until the end.
   */
  mutualAid(type, n, at, opts = {}) {
    for (let q = 0; q < n; q++) {
      const u = this.addUnit(type, null, { aid: true, ...opts })
      u.arrives = at
    }
  }

  /**
   * What the operations panel shows: the open incidents, most urgent first
   * ({ key, kind, b, people, waiting s, need, have, reached }), and every unit
   * ({ id, type, state, home, job key, eta s, cell }).
   */
  view(t = this.time) {
    const incidents = [...this.incidents.values()]
      .map((inc) => {
        const have = {}
        for (const u of inc.units) have[u.type] = (have[u.type] ?? 0) + 1
        return { key: inc.key, kind: inc.kind, b: inc.b, people: inc.people ?? 0, opened: inc.opened, waiting: t - inc.opened, reached: inc.first != null, need: inc.need, have, priority: inc.priority, hold: !!inc.hold, urgent: !!inc.urgent, types: KIND_TYPES[inc.kind] ?? Object.keys(inc.need), section: inc.section ?? null }
      })
      .sort((a, b) => b.urgent - a.urgent || b.priority - a.priority)
    const units = this.units.map((u) => ({ id: u.id, type: u.type, state: u.state, home: u.home, aid: u.aid, job: u.job?.key ?? null, target: u.target ?? null, eta: u.until > t && u.until < Infinity ? u.until - t : null, cell: u.route ? this.cellAt(u, t) : u.cell, load: u.load }))
    return { incidents, units }
  }

  /** For the report: response times and what the response couldn't do. */
  summary() {
    const r = [...this.stats.responses].sort((a, b) => a - b)
    const pct = (p) => (r.length ? r[Math.min(r.length - 1, Math.floor(p * r.length))] : null)
    let open = 0
    for (const inc of this.incidents.values()) if (inc.first == null) open++
    for (const inc of this.incidents.values()) if (inc.first == null && inc.kind === 'road') open--
    const cut = this.cutOff().map((c) => ({ id: c.b.id, type: c.b.type, hours: c.hours, first: c.first, still: c.still, why: c.why }))
    const units = {}
    for (const u of this.units) if (!u.aid) units[u.type] = (units[u.type] ?? 0) + 1
    return { dispatched: this.stats.dispatched, reached: r.length, median: pct(0.5), p90: pct(0.9), worst: r.length ? r[r.length - 1] : null, neverReached: this.stats.unreached + open, lost: this.stats.lost, aid: this.stats.aid, cleared: this.stats.cleared, cut, units }
  }
}

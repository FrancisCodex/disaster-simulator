// Travel times for the response: how long a fire engine, an ambulance or a
// rescue boat takes to get from its base to any cell, over the streets the
// simulation has left open (RoadState) and through the floodwater. Headless,
// like the rest of the response: the live run, the quake's shadow and the
// typhoon's report workers route the same way.
//
// Each source (a station, a hospital, the district's edge) gets one Dijkstra
// field over the 100 × 100 grid: the time to reach every cell, and the cell it
// was reached from, so a route can be read back. A field is kept until the
// streets change (RoadState.version) or, in a flood, until the water has had
// time to change (DEPTH_REFRESH of simulation time).
//
// Speeds and depth limits are first estimates, marked (verify) in
// docs/operations-update-plan.md §4.

import { GRID, CELL } from './config.js'
import { idx } from './cityGen.js'
import { analyzeRoads, DIRS, AVENUE, JUNCTION, BEND } from './roadNet.js'
import { BRIDGE } from './roadState.js'

/** Emergency driving speeds (m/s) by kind of road cell: lights on, but a city grid. (verify) */
export const ROAD_SPEED = { avenue: 13, street: 9, junction: 6 }
/** A rescue boat in an urban flood, among cars, wires and debris (m/s). (verify) */
export const BOAT_SPEED = 2.5
/** Water a boat needs to float with a load (m); a fire engine or ambulance can't go deeper than DRIVE_DEPTH (m). (verify) */
export const BOAT_DEPTH = 0.5
export const DRIVE_DEPTH = 0.5
/** Simulation seconds before a flood route is worked out again on the new water. */
export const DEPTH_REFRESH = 300
/** Speed through a narrowed street (one lane left, taking turns), as a share of free flow. (verify) */
export const NARROW_SLOW = 0.4
/** How far (cells) a building may stand back from the street across its own lot. */
export const LOT_DEPTH = 4
/** How far (cells) a crew will carry its gear on foot from where it has to leave the vehicle, and how fast (m/s). */
export const WALK_CELLS = 6
export const WALK_SPEED = 1
/** A crew climbing a closed street's rubble on foot with its gear (m/s) (verify). */
export const CLIMB_SPEED = 0.3

/** How much shallow water slows a truck: none below 15 cm, crawling near DRIVE_DEPTH. */
function wading(d) {
  if (d < 0.15) return 1
  if (d < 0.3) return 0.5
  if (d < DRIVE_DEPTH) return 0.25
  return 0
}

class MinHeap {
  constructor(n) {
    this.k = new Int32Array(n)
    this.v = new Float32Array(n)
    this.n = 0
  }
  push(k, v) {
    let i = this.n++
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.v[p] <= v) break
      this.k[i] = this.k[p]
      this.v[i] = this.v[p]
      i = p
    }
    this.k[i] = k
    this.v[i] = v
  }
  /** The key with the smallest value; that value is left in this.top. */
  pop() {
    const top = this.k[0]
    this.top = this.v[0]
    const k = this.k[--this.n]
    const v = this.v[this.n]
    let i = 0
    for (;;) {
      let c = 2 * i + 1
      if (c >= this.n) break
      if (c + 1 < this.n && this.v[c + 1] < this.v[c]) c++
      if (this.v[c] >= v) break
      this.k[i] = this.k[c]
      this.v[i] = this.v[c]
      i = c
    }
    this.k[i] = k
    this.v[i] = v
    return top
  }
}

export class Router {
  /**
   * roads: the run's RoadState. depth: a per-cell water depth array (FloodSim.h)
   * read live, or null where nothing floods (the earthquake).
   */
  constructor(city, roads, { depth = null } = {}) {
    this.city = city
    this.roads = roads
    this.depth = depth
    const net = (this.net = analyzeRoads(city))
    // free-flow speed (m/s) of each road cell
    const N = GRID * GRID
    this.base = new Float32Array(N)
    for (let k = 0; k < N; k++) {
      if (!roads.road[k]) continue
      const kind = net.kind[k]
      this.base[k] = kind === AVENUE ? ROAD_SPEED.avenue : kind === JUNCTION || kind === BEND ? ROAD_SPEED.junction : ROAD_SPEED.street
    }
    this.heap = new MinHeap(N * 4)
    this.cache = new Map()
    this.time = 0
    this.stamp = 0 // the water stamp the cached fields were worked out on
  }

  /** Tell the router the simulation time (s): in a flood, routes are refreshed every DEPTH_REFRESH. */
  setTime(t) {
    this.time = t
    if (this.depth && t - this.stamp >= DEPTH_REFRESH) {
      this.stamp = t
      this.cache.clear()
    }
  }

  /**
   * Speed (m/s) through cell k for 'road' (engines, ambulances), 'boat' (towed
   * by road, then afloat), or 'crew': a road crew going to a job, who leave the
   * vehicle where a street is closed and climb on over the rubble (not over a
   * fallen bridge); 0 where it can't go.
   */
  speed(mode, k) {
    const d = this.depth ? this.depth[k] : 0
    if (mode === 'boat' && d >= BOAT_DEPTH && this.city.buildingAt[k] < 0) return BOAT_SPEED
    if (!this.roads.road[k]) return 0
    if (this.roads.closed[k]) return mode === 'crew' && !(this.roads.closed[k] & BRIDGE) && d < DRIVE_DEPTH ? CLIMB_SPEED : 0
    return this.base[k] * wading(d) * (this.roads.narrow[k] ? NARROW_SLOW : 1)
  }

  /** Can mode pass through cell k at all? */
  passable(mode, k) {
    return this.speed(mode, k) > 0
  }

  /**
   * The cells next to building b's footprint that mode can use: where a crew
   * leaves its station, or pulls up at a building. Some buildings stand back
   * from the street across their own lot, so the search widens ring by ring
   * (up to LOT_DEPTH cells) to the first ring that has any street in it, open
   * or not: a station whose own streets are closed is cut off, it can't cut
   * across the next block. A boat can also leave or arrive from deep water.
   */
  doorCells(mode, b) {
    for (let r = 1; r <= LOT_DEPTH; r++) {
      const out = []
      let any = false
      for (let j = b.y - r; j <= b.y + b.d - 1 + r; j++)
        for (let i = b.x - r; i <= b.x + b.w - 1 + r; i++) {
          if (i < 0 || j < 0 || i >= GRID || j >= GRID) continue
          if (i > b.x - r && i < b.x + b.w - 1 + r && j > b.y - r && j < b.y + b.d - 1 + r) continue // inside the ring
          const k = idx(i, j)
          const afloat = mode === 'boat' && this.depth && this.depth[k] >= BOAT_DEPTH && this.city.buildingAt[k] < 0
          if (this.roads.road[k] || afloat) any = true
          if (this.passable(mode, k)) out.push(k)
        }
      if (any) return out
    }
    return []
  }

  /**
   * A travel-time field from the source cells: { time, from, mode } where
   * time[k] is seconds from the nearest source (Infinity if out of reach) and
   * from[k] the cell before k on the way (-1 at a source). key names the source
   * for the cache; omit it for a one-off field.
   */
  field(mode, sources, key = null) {
    const ck = key == null ? null : `${mode}:${key}`
    const hit = ck && this.cache.get(ck)
    if (hit && hit.version === this.roads.version) return hit
    const N = GRID * GRID
    const time = new Float32Array(N).fill(Infinity)
    const from = new Int32Array(N).fill(-1)
    const sp = new Float32Array(N).fill(-1)
    const speedOf = (k) => (sp[k] >= 0 ? sp[k] : (sp[k] = this.speed(mode, k)))
    const H = this.heap
    H.n = 0
    // a crew climbs rubble only on the last stretch to the job: worked out from
    // the job outward, no step from an open street back onto a closed one
    const closed = mode === 'crew' ? this.roads.closed : null
    for (const k of sources) {
      if (!speedOf(k) || time[k] === 0) continue
      time[k] = 0
      H.push(k, 0)
    }
    while (H.n) {
      const k = H.pop()
      const t = time[k]
      if (H.top > t) continue // a stale entry: k was reached faster since
      const i = k % GRID
      const j = (k - i) / GRID
      const s0 = speedOf(k)
      for (let d = 0; d < 4; d++) {
        const ii = i + DIRS[d][0]
        const jj = j + DIRS[d][1]
        if (ii < 0 || jj < 0 || ii >= GRID || jj >= GRID) continue
        const nk = idx(ii, jj)
        const s1 = speedOf(nk)
        if (!s1) continue
        if (closed && !closed[k] && closed[nk]) continue
        // half a cell at each cell's own speed
        const nt = t + 0.5 * CELL * (1 / s0 + 1 / s1)
        if (nt < time[nk]) {
          time[nk] = nt
          from[nk] = k
          H.push(nk, nt)
        }
      }
    }
    const f = { mode, time, from, version: this.roads.version }
    if (ck) {
      if (this.cache.size >= 256) this.cache.clear() // fields are 120 kB each: keep the ones in use
      this.cache.set(ck, f)
    }
    return f
  }

  /** The street cells at building b's doors, open or not (the first ring of its lot that has any street). */
  streetDoors(b) {
    for (let r = 1; r <= LOT_DEPTH; r++) {
      const out = []
      for (let j = b.y - r; j <= b.y + b.d - 1 + r; j++)
        for (let i = b.x - r; i <= b.x + b.w - 1 + r; i++) {
          if (i < 0 || j < 0 || i >= GRID || j >= GRID) continue
          if (i > b.x - r && i < b.x + b.w - 1 + r && j > b.y - r && j < b.y + b.d - 1 + r) continue
          if (this.roads.road[idx(i, j)]) out.push(idx(i, j))
        }
      if (out.length) return out
    }
    return []
  }

  /**
   * Where a crew going to building b can stop: its door cells if any are
   * open, else the nearest open cells within WALK_CELLS of the building, from
   * which the crew walks in over the rubble. { cells, walk } with the walk in
   * seconds.
   */
  approach(mode, b) {
    const door = this.doorCells(mode, b)
    if (door.length) return { cells: door, walk: 0 }
    for (let r = 1; r <= LOT_DEPTH + WALK_CELLS; r++) {
      const out = []
      for (let j = b.y - r; j <= b.y + b.d - 1 + r; j++)
        for (let i = b.x - r; i <= b.x + b.w - 1 + r; i++) {
          if (i < 0 || j < 0 || i >= GRID || j >= GRID) continue
          if (i > b.x - r && i < b.x + b.w - 1 + r && j > b.y - r && j < b.y + b.d - 1 + r) continue
          const k = idx(i, j)
          if (this.passable(mode, k)) out.push(k)
        }
      if (out.length) return { cells: out, walk: (r * CELL) / WALK_SPEED }
    }
    return { cells: [], walk: 0 }
  }

  /** The field toward building b for a crew going there (see approach), cached by its id; f.walk is the last stretch on foot (s). */
  fieldTo(mode, b) {
    const a = this.approach(mode, b)
    const f = this.field(mode, a.cells, `a${b.id}`)
    f.walk = a.walk
    return f
  }

  /** The field from building b (a station, a hospital, a shelter), cached by its id. */
  fieldFrom(mode, b) {
    return this.field(mode, this.doorCells(mode, b), `b${b.id}`)
  }

  /**
   * The road cells on the district's edge where a road runs on off the map:
   * where crews from neighbouring towns (mutual aid) come in. A road running
   * along the edge doesn't lead out; nor does a bridge deck (the river leaves
   * the map, not the road).
   */
  edgeCells() {
    if (!this._edges) {
      const { net } = this
      const out = new Set()
      for (let q = 0; q < GRID; q++)
        for (const [i, j, d] of [
          [q, 0, 3],
          [q, GRID - 1, 1],
          [0, q, 2],
          [GRID - 1, q, 0],
        ]) {
          const k = idx(i, j)
          if (!this.roads.road[k] || this.city.bridge?.[k]) continue
          const kind = net.kind[k]
          // the road's own axis points off the map (1: east–west, 2: north–south), or a junction opens that way
          if (kind === JUNCTION || kind === BEND || net.axis[k] === (d % 2 === 0 ? 1 : 2)) out.add(k)
        }
      this._edges = [...out]
    }
    return this._edges
  }

  /** The edge cells mode can come in by now (open and, in a flood, not too deep). */
  openEdges(mode) {
    return this.edgeCells().filter((k) => this.passable(mode, k))
  }

  /** The field from outside the district: from every edge road that is still open. */
  fieldFromEdges(mode) {
    return this.field(mode, this.edgeCells(), 'edge')
  }

  /** Seconds from the field's source to building b (its nearest usable door cell), and that cell; Infinity, -1 if it can't be reached. */
  toBuilding(f, b) {
    let best = Infinity
    let at = -1
    for (const k of this.doorCells(f.mode, b))
      if (f.time[k] < best) {
        best = f.time[k]
        at = k
      }
    return { time: best, cell: at }
  }

  /** The cells from the field's source to cell k, in order (empty if k is out of reach). */
  route(f, k) {
    if (k < 0 || f.time[k] === Infinity) return []
    const out = []
    for (let c = k; c >= 0; c = f.from[c]) out.push(c)
    return out.reverse()
  }

  /**
   * How cut off building b is: how many ways out mode has, the share of the
   * district's open road cells it can reach, and whether help from outside
   * the district can get to it.
   */
  access(mode, b) {
    const doors = this.doorCells(mode, b)
    if (!doors.length) return { doors: 0, reach: 0, outside: false }
    const f = this.fieldFrom(mode, b)
    let open = 0
    let got = 0
    for (let k = 0; k < f.time.length; k++) {
      if (!this.roads.road[k] || this.roads.closed[k]) continue
      open++
      if (f.time[k] < Infinity) got++
    }
    return { doors: doors.length, reach: open ? got / open : 0, outside: this.toBuilding(this.fieldFromEdges(mode), b).time < Infinity }
  }
}

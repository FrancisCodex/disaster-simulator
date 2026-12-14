// Which streets are closed, and why: owned by the simulation, not the picture.
// The quake (QuakeSim) and the storm (StormRun) close road cells as they
// decide what fails: rubble spilling from a collapse, a landslide, a closed
// bridge, a fallen tree or pole. The same code runs headless (the quake's
// "without preparations" run, the typhoon's report workers), so every run sees
// the same blocked streets for the same seed. The street traffic (CityLife)
// reads this and shows a closure once the picture has caught up with it.
//
// Each building's rubble draws from its own seed (its id), not a shared
// stream, so a change elsewhere in the city doesn't move this building's
// rubble (common random numbers, as in WindDamage).

import { GRID, CELL_ROAD } from './config.js'
import { idx } from './cityGen.js'
import { Rng } from './math.js'

// why a cell is closed (bits: a cell can be closed for more than one reason)
export const RUBBLE = 1 // walls and debris from a collapsed building
export const SLIDE = 2 // landslide debris
export const BRIDGE = 4 // a closed or fallen bridge deck
export const TREE = 8 // a fallen tree across the carriageway
export const POLE = 16 // a fallen utility pole
export const REASONS = { [RUBBLE]: 'rubble', [SLIDE]: 'landslide', [BRIDGE]: 'bridge', [TREE]: 'tree', [POLE]: 'pole' }

/** Share of the road cells around a collapsed building its rubble closes. */
const SPILL = 0.6

export class RoadState {
  constructor(city, seed = 0) {
    this.city = city
    this.seed = seed >>> 0
    const N = GRID * GRID
    this.road = new Uint8Array(N)
    for (let k = 0; k < N; k++) this.road[k] = city.cellType[k] === CELL_ROAD || city.bridge?.[k] ? 1 : 0
    this.closed = new Uint8Array(N) // REASONS bits; 0 = open
    this.cause = new Map() // building id → the road cells its rubble closed
    this.version = 0 // bumped on every change (routes are cached against it)
  }

  isRoad(k) {
    return this.road[k] === 1
  }

  isClosed(k) {
    return this.closed[k] !== 0
  }

  /** Close road cell k for `reason`. True if the cell was open before. */
  close(k, reason) {
    if (!this.road[k] || this.closed[k] & reason) return false
    const was = this.closed[k]
    this.closed[k] |= reason
    this.version++
    return was === 0
  }

  /** Reopen road cell k from `reason` (all reasons if omitted), e.g. once a crew has cleared it. */
  clear(k, reason = 0xff) {
    if (!(this.closed[k] & reason)) return false
    this.closed[k] &= ~reason
    this.version++
    return true
  }

  /** Walls and debris from collapsed building b spill into the streets around it. Returns the cells closed. */
  rubbleAround(b) {
    if (this.cause.has(b.id)) return this.cause.get(b.id)
    const r = new Rng((this.seed ^ Math.imul(b.id + 1, 0x9e3779b1)) >>> 0)
    const cells = []
    for (let j = b.y - 1; j <= b.y + b.d; j++)
      for (let i = b.x - 1; i <= b.x + b.w; i++) {
        if (i < 0 || j < 0 || i >= GRID || j >= GRID) continue
        const k = idx(i, j)
        if (!this.road[k]) continue
        // draw for every road cell, closed or not, so each cell's luck doesn't depend on the others
        const hit = r.next() < SPILL
        if (hit) {
          this.close(k, RUBBLE)
          cells.push(k)
        }
      }
    this.cause.set(b.id, cells)
    return cells
  }

  /** A badly damaged or fallen bridge span (city.bridgeSpans entry) is closed along its deck. */
  closeBridge(sp) {
    for (let i = sp.i0 + 1; i < sp.i1; i++) this.close(idx(i, sp.j), BRIDGE)
  }

  /** Landslide debris (GroundFailure slide) cuts the roads it crosses. */
  closeSlide(sl) {
    for (const k of sl.cells) this.close(k, SLIDE)
    for (const d of sl.dep) this.close(d.k, SLIDE)
  }

  /** Road cells closed for any of the `reasons` bits (all reasons if omitted). */
  count(reasons = 0xff) {
    let n = 0
    for (let k = 0; k < this.closed.length; k++) if (this.closed[k] & reasons) n++
    return n
  }

  /** The closed cells as a bitset (1 bit per cell), for the replay. */
  bits() {
    const out = new Uint8Array(Math.ceil(this.closed.length / 8))
    for (let k = 0; k < this.closed.length; k++) if (this.closed[k]) out[k >> 3] |= 1 << (k & 7)
    return out
  }
}

/** Is cell k set in a bitset made by RoadState.bits()? */
export const bitAt = (bits, k) => (bits[k >> 3] >> (k & 7)) & 1

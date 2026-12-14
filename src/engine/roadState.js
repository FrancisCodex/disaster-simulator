// Which streets are closed or narrowed, and why: owned by the simulation, not
// the picture. The quake (QuakeSim) and the storm (StormRun) obstruct road
// cells as they decide what fails: rubble spilling from a collapse, a
// landslide, a closed bridge, a fallen tree or pole. The same code runs
// headless (the quake's "without preparations" run, the typhoon's report
// workers), so every run sees the same streets for the same seed. The street
// traffic (CityLife) reads this and shows an obstruction once the picture has
// caught up with it.
//
// An obstruction covers a share of a cell's carriageway, from one side. With
// most of it covered the cell is closed; with part of it covered one lane is
// left and the cell is narrowed (single file, taking turns); a sliver is
// nothing to stop for.
//
// Each building's rubble draws from its own seed (its id), not a shared
// stream, so a change elsewhere in the city doesn't move this building's
// rubble (common random numbers, as in WindDamage).

import { GRID, CELL, CELL_ROAD } from './config.js'
import { idx, cellToWorld } from './cityGen.js'
import { Rng, clamp } from './math.js'
import { analyzeRoads, JUNCTION, BEND } from './roadNet.js'

// why a cell is obstructed (bits: there can be more than one reason)
export const RUBBLE = 1 // walls and debris from a collapsed building
export const SLIDE = 2 // landslide debris
export const BRIDGE = 4 // a closed or fallen bridge deck
export const TREE = 8 // a fallen tree across the carriageway
export const POLE = 16 // a fallen utility pole
export const REASONS = { [RUBBLE]: 'rubble', [SLIDE]: 'landslide', [BRIDGE]: 'bridge', [TREE]: 'tree', [POLE]: 'pole' }

/** Width (m) of a street's carriageway between the kerbs: two 2.8 m lanes. */
export const CARRIAGEWAY = 5.6
/** Covered share of the carriageway that closes a cell: under ~2.2 m is left, too narrow for a car. (verify) */
export const CLOSE_COVER = 0.6
/** Covered share below which drivers just steer round it. */
export const NARROW_COVER = 0.15
/** How far rubble reaches from a collapsed building, as a share of its height: drawn per building between these. (verify) */
export const REACH = [0.3, 0.6]

export class RoadState {
  constructor(city, seed = 0) {
    this.city = city
    this.seed = seed >>> 0
    const N = GRID * GRID
    this.road = new Uint8Array(N)
    for (let k = 0; k < N; k++) this.road[k] = city.cellType[k] === CELL_ROAD || city.bridge?.[k] ? 1 : 0
    const net = analyzeRoads(city)
    this.axis = net.axis // 1 east–west, 2 north–south, per road cell
    this.junction = new Uint8Array(N)
    for (let k = 0; k < N; k++) this.junction[k] = net.kind[k] === JUNCTION || net.kind[k] === BEND ? 1 : 0
    this.closed = new Uint8Array(N) // REASONS bits; 0 = open
    this.narrow = new Uint8Array(N) // REASONS bits of an obstruction that leaves one lane
    this.cover = new Float32Array(N) // share of the carriageway covered (0..1)
    this.side = new Int8Array(N).fill(-1) // DIRS index pointing from the cell toward what covers it (the clear lane is opposite)
    this.cause = new Map() // building id → the road cells its rubble reached
    this.version = 0 // bumped on every change (routes are cached against it)
  }

  isRoad(k) {
    return this.road[k] === 1
  }

  isClosed(k) {
    return this.closed[k] !== 0
  }

  isNarrow(k) {
    return this.closed[k] === 0 && this.narrow[k] !== 0
  }

  /** Close road cell k for `reason`. True if the cell was open before. */
  close(k, reason) {
    if (!this.road[k] || this.closed[k] & reason) return false
    const was = this.closed[k]
    this.closed[k] |= reason
    this.cover[k] = 1
    this.version++
    return was === 0
  }

  /**
   * Something covers a share `frac` of road cell k's carriageway, coming from
   * direction `side` (DIRS index from the cell toward it). Obstructions from
   * opposite sides add up; from the same side the larger counts. True if this
   * closed a cell that was open.
   */
  obstruct(k, reason, frac, side) {
    if (!this.road[k] || frac < NARROW_COVER * 0.5) return false
    const s0 = this.side[k]
    const cover = s0 >= 0 && s0 !== side && (s0 + 2) % 4 === side ? this.cover[k] + frac : Math.max(this.cover[k], frac)
    if (s0 < 0 || frac > this.cover[k]) this.side[k] = side
    this.cover[k] = Math.min(1, cover)
    if (cover >= CLOSE_COVER) return this.close(k, reason)
    if (cover >= NARROW_COVER && !(this.narrow[k] & reason)) {
      this.narrow[k] |= reason
      this.version++
    }
    return false
  }

  /** Reopen road cell k from `reason` (all reasons if omitted), e.g. once a crew has cleared it. */
  clear(k, reason = 0xff) {
    if (!((this.closed[k] | this.narrow[k]) & reason)) return false
    this.closed[k] &= ~reason
    this.narrow[k] &= ~reason
    if (!this.closed[k] && !this.narrow[k]) {
      this.cover[k] = 0
      this.side[k] = -1
    }
    this.version++
    return true
  }

  /**
   * A crew has pushed what closes cell k to one side: one lane open, the
   * debris still covering `cover` of the carriageway (the cell is narrowed).
   */
  openLane(k, cover) {
    const bits = this.closed[k] & ~BRIDGE
    if (!bits) return false
    this.closed[k] &= BRIDGE
    this.narrow[k] |= bits
    this.cover[k] = Math.min(this.cover[k], cover)
    if (this.side[k] < 0) this.side[k] = 0
    this.version++
    return true
  }

  /**
   * Walls and debris from collapsed building b spill into the streets around
   * it, as far as REACH × its height from its walls, thinning out past its
   * corners. A street beside it is narrowed or closed by how much of the
   * carriageway that covers; a street running straight at it is closed where
   * the pile lies across it. Returns the road cells it reached.
   */
  rubbleAround(b) {
    if (this.cause.has(b.id)) return this.cause.get(b.id)
    const r = new Rng((this.seed ^ Math.imul(b.id + 1, 0x9e3779b1)) >>> 0)
    const reach = b.height * (REACH[0] + (REACH[1] - REACH[0]) * r.next())
    const x0 = b.cx - b.fw / 2
    const x1 = b.cx + b.fw / 2
    const z0 = b.cz - b.fd / 2
    const z1 = b.cz + b.fd / 2
    const R = Math.ceil((reach + CELL) / CELL)
    const cells = []
    for (let j = b.y - R; j <= b.y + b.d - 1 + R; j++)
      for (let i = b.x - R; i <= b.x + b.w - 1 + R; i++) {
        if (i < 0 || j < 0 || i >= GRID || j >= GRID) continue
        const k = idx(i, j)
        if (!this.road[k]) continue
        const cx = cellToWorld(i)
        const cz = cellToWorld(j)
        // from the nearest point of the walls to the middle of the cell
        const dx = cx - clamp(cx, x0, x1)
        const dz = cz - clamp(cz, z0, z1)
        const ew = Math.abs(dx) >= Math.abs(dz) // the debris comes in along x
        const across = ew ? Math.abs(dx) : Math.abs(dz) // out from the wall
        const along = ew ? Math.abs(dz) : Math.abs(dx) // past the corner
        if (across <= 0) continue
        const side = ew ? (dx > 0 ? 2 : 0) : dz > 0 ? 3 : 1
        // past a corner the pile thins out
        const fan = along <= CELL / 2 ? 1 : clamp(1 - (along - CELL / 2) / (reach * 0.5), 0, 1)
        if (fan <= 0) continue
        let frac
        if (this.junction[k] || this.axis[k] === (ew ? 1 : 2)) {
          // the street runs toward the building (or it's a junction): the pile lies right across it
          frac = reach * fan > across - CELL / 2 + 2 ? 1 : 0
        } else {
          const kerb = across - CARRIAGEWAY / 2 // the near kerb
          frac = clamp((reach * fan - kerb) / CARRIAGEWAY, 0, 1)
        }
        if (frac < NARROW_COVER) continue
        this.obstruct(k, RUBBLE, frac, side)
        cells.push(k)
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

  /** Road cells narrowed (not closed) for any of the `reasons` bits. */
  countNarrow(reasons = 0xff) {
    let n = 0
    for (let k = 0; k < this.narrow.length; k++) if (!this.closed[k] && this.narrow[k] & reasons) n++
    return n
  }
}

/** Is cell k set in a bitset (1 bit per cell)? */
export const bitAt = (bits, k) => (bits[k >> 3] >> (k & 7)) & 1

// The response's part of the disaster report (docs/operations-update-plan.md,
// phase 6.2): how fast units got to the calls, what they couldn't reach, the
// vehicles lost, the stations, hospitals and shelters cut off and for how
// long, and what the crews did, next to the same disaster on the unprepared
// city where there is one (the quake's shadow run, the typhoon's `none` run).
//
// Built from plain data: Operations.summary() plus a few counts from the
// simulation, so the typhoon's worker summaries work the same way.

import { BUILDING_TYPES } from './config.js'
import { fmtInt, fmtPeople, people } from './math.js'

/** A time in seconds as "4 min" or "2 h 10 min". */
export function dur(s) {
  if (s == null) return '–'
  if (s < 90) return `${Math.round(s)} s`
  const min = Math.round(s / 60)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

const hoursText = (h) => (h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(h < 10 ? 1 : 0)} h`)
const plural = (n, w) => `${fmtInt(n)} ${w}${n === 1 ? '' : 's'}`
const typeName = (t) => (BUILDING_TYPES[t]?.name ?? t).toLowerCase()

/**
 * real, without: { ops: Operations.summary(), rescued (people dug out by crews, or taken out by boat),
 * carried (patients taken to hospital; quake), avoidable (deaths the response can change: trapped,
 * untreated, fire; quake) }; without is null when there is no unprepared run, undefined while it is
 * still running. disaster: 'quake' | 'typhoon'. stations: the fire stations in the city.
 */
export function responseReport({ disaster, real, without, stations = 0 }) {
  const R = real.ops
  const A = without?.ops ?? null
  const rows = []
  const row = (label, you, them, fmt, lower = true) => rows.push({ label, you, without: A ? them : null, text: fmt(you), withoutText: A ? fmt(them) : null, lower })
  row('First unit on scene (median)', R.median, A?.median, dur)
  row('Longest wait for a first unit', R.worst, A?.worst, dur)
  row('Calls no unit reached', R.neverReached, A?.neverReached, fmtInt)
  if (disaster === 'quake') {
    row('People dug out by rescue crews', real.rescued, without?.rescued, fmtPeople, false)
    row('Patients taken to hospital', real.carried, without?.carried, fmtPeople, false)
    row('Died trapped, untreated or in fires', real.avoidable, without?.avoidable, fmtPeople)
  } else row('People taken out by boat', real.rescued, without?.rescued, fmtPeople, false)
  row('Vehicles lost in their stations', R.lost, A?.lost, fmtInt)
  row('Blocked road cells reopened', R.cleared, A?.cleared, fmtInt, false)
  const cutHours = (S) => S.cut.reduce((s, c) => s + c.hours, 0)
  row('Hours facilities were cut off', cutHours(R), A ? cutHours(A) : null, (h) => (h ? hoursText(h) : 'none'))

  const cut = R.cut.filter((c) => c.hours >= 0.25).map((c) => ({ ...c, name: BUILDING_TYPES[c.type]?.name ?? c.type }))
  const lessons = []
  const blocked = disaster === 'quake' ? 'rubble' : 'floodwater and fallen trees'
  for (const c of cut.slice(0, 2)) {
    const only = c.type === 'fire' && stations === 1 ? 'The only fire station' : `A ${typeName(c.type)}`
    const doors = c.why === 'doors'
    const how = doors ? `by ${blocked} in the streets at its doors` : `by ${blocked} from the rest of the district`
    const after =
      c.type === 'fire'
        ? doors
          ? ': its units could not get out'
          : ': its units could reach only the streets around it'
        : c.type === 'hospital'
          ? doors
            ? ': ambulances could not get patients to it'
            : ': only patients from the streets around it could reach it'
          : doors
            ? ': people could not get to it'
            : ': only people nearby could get to it'
    lessons.push(`${only} was cut off ${how} for ${hoursText(c.hours)}${c.still ? ', and still is' : ''}${after}. Sending road crews to open a way to it first, or giving it a second way in, keeps it working.`)
  }
  if (R.lost) lessons.push(`${plural(R.lost, 'vehicle')} ${R.lost === 1 ? 'was' : 'were'} lost in stations and hospitals that ${disaster === 'quake' ? 'collapsed or were badly damaged' : 'flooded'}. ${disaster === 'quake' ? 'Fire stations and hospitals built to high seismic code keep their vehicles in action.' : 'Stations on high ground, or walled against the water, keep their boats and engines in action.'}`)
  if (R.worst != null && R.worst >= 3600) lessons.push(`The longest wait for a first unit was ${dur(R.worst)}. ${disaster === 'quake' ? 'More engines, a trained rescue team or a staging point for help from outside shorten the queue.' : 'More boats and engines shorten the queue; crews stand down in the worst winds.'}`)
  if (R.neverReached >= 3) lessons.push(`${plural(R.neverReached, 'call')} never got a unit before ${disaster === 'quake' ? 'the fire burnt out or the people died or were dug out by neighbours' : 'the danger passed or people got out on their own'}.`)
  if (A && disaster === 'quake' && people(without.avoidable - real.avoidable) >= 1) lessons.push(`Against the unprepared city, ${fmtPeople(without.avoidable - real.avoidable)} fewer people died trapped, of untreated injuries or in fires: the preparations and the response together.`)
  return { rows, cut, lessons, pending: without === undefined, compared: !!A }
}

import { useState } from 'react'
import { fmtPeople } from '../engine/math.js'

const UNIT_LABEL = { engine: 'Engine', squad: 'Rescue truck', ambulance: 'Ambulance', boat: 'Rescue boat', crew: 'Road crew' }
const UNIT_ICON = { engine: '🚒', squad: '🛻', ambulance: '🚑', boat: '🚤', crew: '🚜' }
const KIND = {
  fire: { icon: '🔥', label: 'Fire' },
  rescue: { icon: '🧱', label: 'People trapped' },
  casualty: { icon: '🩹', label: 'Casualties' },
  flood: { icon: '🌊', label: 'Stranded by water' },
  road: { icon: '🚧', label: 'Blocked' },
}
const STATE = {
  idle: 'At base',
  enroute: 'On the way',
  onscene: 'Working',
  loading: 'Loading people',
  transport: 'Taking people',
  handover: 'Handing over',
  return: 'Going back',
  lost: 'Lost',
  outside: 'Not here yet',
}
/** States in which a unit can be sent somewhere else (a crew carrying people finishes the trip first). */
const SENDABLE = new Set(['idle', 'enroute', 'onscene', 'return'])

/** Seconds as "45 s", "12 min" or "2 h 05". */
function dur(s) {
  if (s == null) return ''
  if (s < 60) return `${Math.round(s)} s`
  if (s < 3600) return `${Math.round(s / 60)} min`
  const m = Math.round(s / 60)
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}

const unitName = (u) => `${UNIT_LABEL[u.type] ?? u.type} ${u.id + 1}`

/**
 * The response: open incidents (most urgent first) and the units. Clicking
 * one moves the camera to it. To send a unit by hand, press Send on it, then
 * Send here on an incident; Hold stops the dispatcher sending more units to
 * an incident, Priority puts it first.
 */
export default function OpsPanel({ s, game, onClose }) {
  const [tab, setTab] = useState('incidents')
  const [pick, setPick] = useState(null) // id of the unit being sent
  const ops = s.sim.ops
  if (!ops) return null
  const live = s.phase === 'sim'
  const roads = ops.incidents.filter((i) => i.kind === 'road')
  const calls = ops.incidents.filter((i) => i.kind !== 'road')
  const busy = ops.units.filter((u) => !['idle', 'lost', 'outside'].includes(u.state)).length
  const free = ops.units.filter((u) => u.state === 'idle').length
  const picked = pick != null ? ops.units.find((u) => u.id === pick) : null
  const tabBtn = (k, label) => (
    <button onClick={() => setTab(k)} className={`rounded px-2 py-1 text-xs ${tab === k ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
      {label}
    </button>
  )
  return (
    <div className="panel fadein p-3">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm font-bold text-white">Response</span>
        {onClose && (
          <button onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Close the response panel">
            ✕
          </button>
        )}
      </div>
      <div className="mb-2 text-[11px] text-slate-400">
        {busy} out · {free} at base · {calls.length} open incident{calls.length === 1 ? '' : 's'}
        {roads.length > 0 && ` · ${roads.length} blocked road${roads.length === 1 ? '' : 's'}`}
      </div>
      {picked && (
        <div className="mb-2 flex items-center gap-2 rounded-md bg-sky-500/15 px-2 py-1.5 text-[12px] text-sky-100 ring-1 ring-sky-400/50">
          <span>
            Where should {UNIT_ICON[picked.type]} {unitName(picked)} go? Pick an incident.
          </span>
          <button onClick={() => setPick(null)} className="ml-auto text-sky-200 hover:text-white" aria-label="Cancel sending">
            ✕
          </button>
        </div>
      )}
      <div className="mb-2 flex gap-1">
        {tabBtn('incidents', `Incidents (${calls.length})`)}
        {roads.length > 0 && tabBtn('roads', `Roads (${roads.length})`)}
        {tabBtn('units', `Units (${ops.units.length})`)}
      </div>
      {tab === 'incidents' || tab === 'roads' ? (
        <Incidents
          list={tab === 'roads' ? roads : calls}
          game={game}
          live={live}
          picked={picked}
          onSent={(key) => {
            if (game.assignUnit(picked.id, key)) setPick(null)
          }}
        />
      ) : (
        <Units
          ops={ops}
          game={game}
          live={live}
          onPick={(id) => {
            setPick(id)
            setTab(ops.units.find((u) => u.id === id)?.type === 'crew' ? 'roads' : 'incidents')
          }}
        />
      )}
    </div>
  )
}

function Incidents({ list, game, live, picked, onSent }) {
  if (!list.length) return <div className="text-[12px] text-slate-400">Nothing open.</div>
  const chip = (on, tone) => `rounded px-1.5 py-0.5 text-[10px] ${on ? tone : 'bg-slate-700/60 text-slate-300 hover:bg-slate-600/70'}`
  return (
    <ul className="space-y-1">
      {list.map((i) => {
        const k = KIND[i.kind] ?? { icon: '❗', label: i.kind }
        const canTake = picked && i.types.includes(picked.type)
        return (
          <li key={i.key} className={`rounded-md bg-slate-800/60 ${i.urgent ? 'ring-1 ring-red-400/70' : ''} ${i.hold ? 'opacity-70' : ''}`}>
            <button
              onClick={() => {
                game.lookAt(i.x, i.z)
                if (i.bid != null) game.select(i.bid)
              }}
              className="w-full rounded-md px-2 pt-1.5 pb-1 text-left hover:bg-slate-700/70"
            >
              <div className="flex items-baseline justify-between gap-2 text-[12px]">
                <span className="truncate text-slate-100">
                  {k.icon} {k.label} · {i.name}
                </span>
                <span className="font-mono whitespace-nowrap text-slate-300">{i.kind === 'road' ? `${Math.ceil(i.workHours)} h work` : fmtPeople(i.people)}</span>
              </div>
              <div className="flex items-baseline justify-between gap-2 text-[11px]">
                <span className={i.reached ? 'text-emerald-300' : 'text-orange-300'}>{i.kind === 'road' ? (i.reached ? 'crew clearing it' : `closed ${dur(i.waiting)}`) : i.reached ? `help there · open ${dur(i.waiting)}` : `waiting ${dur(i.waiting)}`}</span>
                <span className="whitespace-nowrap text-slate-400">
                  {Object.entries(i.need)
                    .filter(([, n]) => n > 0)
                    .map(([t, n]) => `${UNIT_ICON[t] ?? ''} ${i.have[t] ?? 0}/${n}`)
                    .join('  ')}
                </span>
              </div>
            </button>
            {live && (
              <div className="flex items-center gap-1 px-2 pb-1.5">
                <button onClick={() => game.setIncidentOrder(i.key, { urgent: !i.urgent })} title="Send units here before anywhere else" className={chip(i.urgent, 'bg-red-500/30 text-red-100')}>
                  ⬆ Priority
                </button>
                <button onClick={() => game.setIncidentOrder(i.key, { hold: !i.hold })} title="Send no more units here automatically" className={chip(i.hold, 'bg-amber-500/30 text-amber-100')}>
                  ✋ Hold
                </button>
                {canTake && (
                  <button onClick={() => onSent(i.key)} className="ml-auto rounded bg-sky-500/80 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-sky-400">
                    Send here
                  </button>
                )}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Units({ ops, game, live, onPick }) {
  const order = { enroute: 0, onscene: 1, loading: 2, transport: 3, handover: 4, return: 5, idle: 6, outside: 7, lost: 8 }
  const list = [...ops.units].sort((a, b) => (order[a.state] ?? 9) - (order[b.state] ?? 9) || a.id - b.id)
  const btn = 'rounded bg-slate-700/60 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-600/70'
  return (
    <ul className="space-y-1">
      {list.map((u) => (
        <li key={u.id} className="rounded-md bg-slate-800/60">
          <button onClick={() => game.lookAt(u.x, u.z)} disabled={u.x == null} className="w-full rounded-md px-2 pt-1.5 pb-1 text-left hover:bg-slate-700/70 disabled:opacity-60">
            <div className="flex items-baseline justify-between gap-2 text-[12px]">
              <span className="truncate text-slate-100">
                {UNIT_ICON[u.type]} {unitName(u)}
              </span>
              <span className={`whitespace-nowrap ${u.state === 'lost' ? 'text-red-300' : u.state === 'idle' ? 'text-slate-400' : 'text-sky-300'}`}>{STATE[u.state] ?? u.state}</span>
            </div>
            <div className="flex items-baseline justify-between gap-2 text-[11px] text-slate-400">
              <span className="truncate">
                {u.aid ? 'Help from outside' : u.home}
                {u.target && u.state !== 'idle' && u.state !== 'return' ? ` → ${u.target}` : ''}
              </span>
              {u.eta != null && <span className="whitespace-nowrap">in {dur(u.eta)}</span>}
            </div>
          </button>
          {live && SENDABLE.has(u.state) && !(u.load > 0) && (
            <div className="flex items-center gap-1 px-2 pb-1.5">
              <button onClick={() => onPick(u.id)} className={btn}>
                ➤ Send
              </button>
              {!u.aid && u.state !== 'idle' && u.state !== 'return' && (
                <button onClick={() => game.recallUnit(u.id)} className={btn}>
                  ↩ Recall
                </button>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

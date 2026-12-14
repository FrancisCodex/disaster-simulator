import { useState } from 'react'
import { CITY_TYPES } from '../engine/config.js'
import { START_TIMES, stormCityCoast } from '../engine/game.js'
import { SHELVES } from '../engine/typhoonPhysics.js'
import { QuakePicker } from './QuakeScenario.jsx'
import { TyphoonPicker } from './TyphoonScenario.jsx'
import { GitHubMark } from './RepoCredit.jsx'
import { REPO_URL, ISSUES_URL } from './links.js'

// real people (each simulated person stands for PEOPLE_SCALE = 100)
const CITY_META = {
  rural: { icon: '🏡', pop: '~90–120 thousand', density: 'Low' },
  metropolis: { icon: '🏙️', pop: '~1.1–1.4 million', density: 'High' },
  megacity: { icon: '🌆', pop: '~5–6 million', density: 'Extreme' },
}

function Step({ n, title, children }) {
  return (
    <section className="mb-5">
      <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-sky-500/20 text-[11px] text-sky-300">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  )
}

/** Inland river city or coastal city, and the kind of coast. */
function CoastPicker({ coast, setCoast, disaster }) {
  const opt = (on, icon, name, sub) => (
    <button
      onClick={() => setCoast({ ...coast, on })}
      className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition ${coast.on === on ? 'border-sky-400 bg-sky-500/15' : 'border-slate-700 bg-slate-800/40 hover:border-slate-500'}`}
    >
      <span className="text-lg">{icon}</span>
      <span>
        <span className="block text-sm font-semibold text-white">{name}</span>
        <span className="block text-[11px] leading-tight text-slate-400">{sub}</span>
      </span>
    </button>
  )
  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2">
        {opt(false, '🏞️', 'Inland', 'On a river, away from the sea')}
        {opt(true, '🏖️', 'Coastal', 'On the sea, at the river mouth')}
      </div>
      {coast.on && (
        <>
          <div className="mt-2 grid grid-cols-3 gap-1">
            {Object.values(SHELVES).map((sh) => (
              <button key={sh.key} onClick={() => setCoast({ ...coast, shelf: sh.key })} title={sh.desc} className={`rounded-md border px-1.5 py-1 text-[11px] ${coast.shelf === sh.key ? 'border-sky-400 bg-sky-500/15 text-white' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}>
                {sh.name}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-400">
            {SHELVES[coast.shelf]?.desc} {disaster === 'typhoon' ? 'Typhoons bring a storm surge here.' : 'Tsunamis after offshore earthquakes are planned for a later update.'}
          </p>
        </>
      )}
    </div>
  )
}

export default function Menu({ onStart }) {
  const [cityType, setCityType] = useState('metropolis')
  const [disaster, setDisaster] = useState('typhoon')
  const [level, setLevel] = useState(4)
  const [startHour, setStartHour] = useState(8)
  const [quake, setQuake] = useState({ mode: 'tier', aftershocks: true, variability: true })
  const [typhoon, setTyphoon] = useState({ mode: 'historical', id: 'haiyan2013' })
  // the city's coastline (any disaster): the default storm, Haiyan, struck a coastal city on a bay
  const [coast, setCoast] = useState(() => stormCityCoast('haiyan2013') ?? { on: false, shelf: 'open' })
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 999999))

  const pickDisaster = (d) => {
    setDisaster(d)
    setLevel(d === 'quake' ? 3 : 4)
  }

  return (
    <div className="menu-backdrop pointer-events-none absolute inset-0 flex md:items-center md:justify-center">
      <div className="panel menu-card scroll-thin pointer-events-auto m-4 flex w-[440px] max-w-[calc(100vw-2rem)] flex-col overflow-y-auto p-6 md:max-h-[calc(100vh-2rem)] md:w-[920px] md:p-8">
        <div className="mb-6 md:grid md:grid-cols-2 md:items-start md:gap-x-8">
          <div>
          <div className="flex items-center gap-3">
            <img src="./favicon.svg" alt="" className="h-10 w-10" />
            <div>
              <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-white">
                <span>
                  Metro<span className="text-sky-400">Risk</span>
                </span>
                <span className="rounded-md border border-violet-400/60 bg-violet-500/20 px-1.5 py-0.5 text-[11px] font-bold tracking-wider text-violet-200" title="Still being built: expect bugs and changes">
                  BETA
                </span>
              </h1>
              <p className="text-sm text-slate-400">3D city disaster management simulator</p>
            </div>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Generate a city, choose a natural disaster, then strengthen, rebuild and protect the city before it strikes. Every life counts.
          </p>
          </div>
          <div className="mt-3 rounded-md md:mt-0 border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-[12px] leading-relaxed text-violet-100/90">
            <span className="font-semibold text-violet-200">🚧 Beta: a work in progress.</span> MetroRisk is still being built. Features change often, the numbers are still being tuned, and you may
            run into bugs, odd results or slow performance, especially on phones and older computers. If something breaks,{' '}
            <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-sky-300 underline-offset-2 hover:text-sky-200 hover:underline">
              please report it on GitHub
            </a>
            .
          </div>
        </div>

        <div className="md:grid md:grid-cols-2 md:gap-x-8">
        <div>
        <Step n="1" title="City">
          <div className="grid grid-cols-3 gap-2">
            {Object.values(CITY_TYPES).map((c) => (
              <button
                key={c.key}
                onClick={() => setCityType(c.key)}
                className={`rounded-lg border p-2.5 text-left transition ${cityType === c.key ? 'border-sky-400 bg-sky-500/15' : 'border-slate-700 bg-slate-800/40 hover:border-slate-500'}`}
              >
                <div className="text-2xl">{CITY_META[c.key].icon}</div>
                <div className="mt-1 text-sm font-semibold text-white">{c.name}</div>
                <div className="text-[11px] text-slate-400">Density: {CITY_META[c.key].density}</div>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            {CITY_TYPES[cityType].blurb} Population {CITY_META[cityType].pop}. Budget ${CITY_TYPES[cityType].budget}M.
          </p>
          <CoastPicker coast={coast} setCoast={setCoast} disaster={disaster} />
        </Step>

        <Step n="2" title="Disaster">
          <div className="grid grid-cols-2 gap-2">
            {[
              ['typhoon', '🌀', 'Typhoon / cyclone', 'Wind, rain bands, eye passage, river floods, storm surge'],
              ['quake', '🌋', 'Earthquake', 'Ground shaking, collapses, fires, aftershocks'],
            ].map(([k, icon, name, sub]) => (
              <button
                key={k}
                onClick={() => pickDisaster(k)}
                className={`rounded-lg border p-3 text-left transition ${disaster === k ? 'border-amber-400 bg-amber-500/15' : 'border-slate-700 bg-slate-800/40 hover:border-slate-500'}`}
              >
                <div className="text-2xl">{icon}</div>
                <div className="mt-1 text-sm font-semibold text-white">{name}</div>
                <div className="text-[11px] leading-tight text-slate-400">{sub}</div>
              </button>
            ))}
          </div>
        </Step>

        <Step n="3" title="Time of day">
          <div className="grid grid-cols-4 gap-1.5">
            {START_TIMES.map((t) => (
              <button
                key={t.hour}
                onClick={() => setStartHour(t.hour)}
                title={t.sub}
                className={`rounded-md border px-2 py-1.5 text-xs transition ${startHour === t.hour ? 'border-sky-400 bg-sky-500/15 text-white' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-400">{START_TIMES.find((t) => t.hour === startHour)?.sub}</p>
        </Step>
        </div>
        <div>
        <Step n="4" title={disaster === 'quake' ? 'Earthquake' : 'Typhoon'}>
          {disaster === 'quake' ? (
            <QuakePicker quake={quake} setQuake={setQuake} level={level} setLevel={setLevel} />
          ) : (
            <TyphoonPicker typhoon={typhoon} setTyphoon={setTyphoon} level={level} setLevel={setLevel} coast={coast} setCityCoast={setCoast} />
          )}
        </Step>

        <Step n="5" title="Map seed">
          <div className="flex gap-2">
            <input
              value={seed}
              onChange={(e) => setSeed(Math.abs(parseInt(e.target.value.replace(/\D/g, '') || '0', 10)))}
              className="w-full rounded-md border border-slate-700 bg-slate-900/60 px-3 py-1.5 font-mono text-sm text-white outline-none focus:border-sky-400"
            />
            <button onClick={() => setSeed(Math.floor(Math.random() * 999999))} className="rounded-md border border-slate-700 px-3 hover:border-slate-500" title="Random seed">
              🎲
            </button>
          </div>
        </Step>
        </div>
        </div>

        <button
          onClick={() => onStart({ cityType, disaster, level, startHour, seed, quake, typhoon, coast })}
          className="mt-auto shrink-0 rounded-lg bg-sky-500 py-3 md:sticky md:bottom-0 md:z-10 text-base font-bold text-white shadow-lg shadow-sky-900/40 transition hover:bg-sky-400"
        >
          Generate city →
        </button>
        <p className="mt-3 rounded-md border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-100/80">
          <span className="font-semibold text-amber-200">This is a simulation.</span> It uses simplified models from published engineering and earthquake research, but real
          disasters depend on many things it can't capture. Results are illustrations, not predictions. It has not yet been validated for engineering design or official safety and
          planning decisions — use it to learn and to explore scenarios.
        </p>
        <p className="mt-3 text-center text-[11px] text-slate-500">
          Made by{' '}
          <a href="https://github.com/FrancisCodex" target="_blank" rel="noopener noreferrer" className="font-semibold text-sky-300 hover:text-sky-200">
            FrancisCodex
          </a>{' '}
          ·{' '}
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-sky-300 hover:text-sky-200">
            <GitHubMark className="h-3 w-3" />
            Source on GitHub
          </a>{' '}
          · runs entirely in your browser
        </p>
      </div>
    </div>
  )
}

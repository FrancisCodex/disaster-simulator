# AGENTS.md

Guidance for AI coding agents (Codex, Claude Code, Cursor, Gemini, Copilot and others) working in this repository. Human contributors may find it useful too. `CLAUDE.md` only points here, so keep everything in this one file.

## What this is

**MetroRisk**: a 3D city disaster management simulator that runs entirely in the browser (React 19 + Three.js + Rapier physics, built with Vite, styled with Tailwind 4). There is no server, no backend and no test framework (headless check scripts instead, below): the simulation lives in `src/engine/`, the HUD in `src/ui/`. The player generates a city, picks an earthquake or typhoon, prepares, runs the disaster and reviews the results.

Read `README.md` first for what the game does and the science behind it. The research and design docs are in `docs/`:

- `docs/typhoon-physics-research.md`, `docs/typhoon-prep-research.md`: the typhoon update (done).
- `docs/earthquake-prevention-research.md`: earthquake preparation research.
- `docs/operations-update-plan.md`: the operations update (response units on the map; done). Each plan doc records what was actually built under each phase.

## Commands

Node.js 18+.

```bash
npm install
npm run dev        # Vite dev server, http://localhost:5173
npm run build      # static site in dist/ (relative paths)
npm run lint       # ESLint
npm run preview    # serve the built dist/
```

Headless checks (plain Node, no browser). Run the ones that touch what you changed, and compare the numbers before and after:

```bash
node scripts/ops-check.mjs [all|quake|typhoon|boxed] [--json]   # reference response scenarios; also checks a run repeats exactly for its seed
node scripts/routes-check.mjs [cityType] [seed]                 # routing: ways out, travel times, cut-off stations
node scripts/orders-check.mjs                                   # player orders: send, hold, priority
node scripts/clearing-check.mjs                                 # road crews clearing rubble
node scripts/prep-check.mjs [quake|typhoon]                     # what each response preparation buys
```

3D models are built by Blender scripts in `scripts/blender/` (`responders.py`, `cars.py`, `props.py`, `debris.py`, `details.py`; shared helpers in `kit.py`). Each exports `.glb` files into `public/models/<kind>/`:

```bash
blender --background --python scripts/blender/cars.py -- [--preview out.png] [--only sedan,van] [--no-export]
```

`scripts/convert-quaternius.mjs` converts the CC0 Quaternius FBX packs into `public/models/quaternius/`.

## Code map

- `src/engine/config.js`: all tunable data (structures, fragility, levels, costs, fleet sizes, response preparations).
- `src/engine/cityGen.js`: procedural terrain, river, roads, lots and buildings.
- Earthquake: `quakePhysics.js`, `quakeSim.js`, `groundFailure.js`, `fireSim.js`.
- Typhoon: `typhoonPhysics.js`, `typhoonSim.js`, `stormRun.js` (one storm on one city, shared by the game and the background report runs), `windDamage.js`, `floodSim.js`, `floodImpact.js`, `stormReport.js`, `stormWorker.js`, `stormShadow.js`, `evacPlan.js`.
- Response operations: `roadState.js` (engine-owned road closures), `routing.js` (Router), `operations.js` (units, dispatch, road crews), `responseReport.js`.
- Rendering: `world.js` (Three.js scene), `effects.js`, `cityLife.js` (traffic and pedestrians), `*Models.js` (load the Blender/Quaternius models).
- `src/engine/game.js`: phases, tools, budget, clock, results; glues engine and UI.
- `src/ui/`: React HUD components.

## Rules that matter here

**Simulation**
- Outcomes must be deterministic for a seed. Use the seeded `Rng` from `src/engine/math.js` for anything that affects the simulation (deaths, damage, closures, dispatch); never `Math.random()` there. The background "shadow" runs that compare against the unprepared city depend on this. `ops-check.mjs` verifies it.
- State that decides outcomes belongs in the engine, not the renderer (for example, road blockages live in `RoadState`, and the 3D layer only draws them).
- Keep the science honest: cite a source in a comment when you add or change a model constant. If no published figure exists, say the number is an estimate.

**Road closures and traffic** (a design rule from play-testing)
- Every closure needs a visible cause in the picture: rubble, a fallen tree or pole lying across the carriageway. No closures or barriers without one.
- Barriers go where a real closure is signed, at the junction entries of the closed block, not on every closed cell.
- Traffic must never be trapped: no car may be sent into a stretch it cannot get through, and partly blocked streets run single file rather than close.
- Apply the same to any new hazard marker or restriction (crews, cordons): tie it to a simulated, drawn cause and check traffic still has a way round.

**Models**
- Blender models are original, low-poly, flat-coloured designs (no real make or model copied); x forward, z up, ground at z = 0. Match the size and pivot the game already uses so a model drops in without changing game logic.
- Show the owner final preview renders for review rather than asking them to inspect a live Blender session.

## Git workflow

- `main` is the release branch. Each feature update gets one branch for the whole update (e.g. `feat/typhoon-update`, `feat/operations-update`); do not open a new branch per phase.
- One commit per numbered plan step (1.1, 1.2, ...) so each change can be reviewed on its own.
- Commit messages: one plain imperative sentence, capitalised, no prefix, no trailing period. Examples: `Send road crews to clear blocked streets`, `Model the debris in Blender`.
- Do not push and do not open pull requests unless the owner asks; the owner opens PRs.
- Never commit `node_modules/`, `dist/` or `.claude/` (all gitignored).

## Current status

As of 2026-12-15: the typhoon update and the operations update are both complete (operations work is on `feat/operations-update`, cut from `feat/ui-rework`, neither merged to `main` yet). Recent commits replaced procedural models with Blender-built ones (traffic, street furniture, debris, building details). Ask the owner what comes next; README's "Ideas for the future" lists candidates.

Known open points: the Nargis surge peaks at about 3.2 m against a target of 4 m or more; wind deaths still outnumber surge deaths in Haiyan runs.

When you finish a significant piece of work, update this section and the relevant plan doc in `docs/`, so the next agent, whichever tool it is, starts from the truth.

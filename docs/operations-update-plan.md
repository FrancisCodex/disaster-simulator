# Operations update: plan

✅ **Done.** All six phases are built; what changed from the plan is under each phase, and the benchmarks used are in §6.

The response to a disaster becomes something you can see and steer: fire engines, rescue squads, ambulances and boats leave their stations, drive the real streets, get held up by rubble and floodwater, and work at a specific fire or collapse. This covers the earthquake and the typhoon.

Branch: `feat/operations-update`, cut from `feat/ui-rework` (the HUD and replay rework this update builds on). One commit per step below, so each change can be reviewed on its own.

---

## 1. What the game has now

The response is **a formula, not units.** Nothing drives anywhere.

| What | Where | How it works today |
|---|---|---|
| Firefighting (quake) | `quakeSim.js` `ext(b)` | Each burning building is put out with a chance per hour. The chance grows with the number of working stations within 500 m (straight line) and with the water supply. The code says "until crews are modelled on the map". |
| Search & rescue (quake) | `quakeSim.js` `dynamics` | Neighbours (5%/h of the trapped, 1.5%/h after 12 h), plus ~6 people/h per station. The rescue is spread over every collapse at once. |
| Hospital surge (quake) | `quakeSim.js` | Throughput and beds per working hospital. The injured reach it instantly. |
| Boat rescue (typhoon) | `floodImpact.js` | ~25 people/h per station that isn't flooded (or every station, with the "pre-position boats" plan step). Most endangered first, anywhere in the city. |
| Typhoon fires | `stormRun.js` `stepTyFire` | Put out by the rain alone (`0.4 + rain/5` per hour). Fire stations play no part. |
| Emergency vehicles | `cityLife.js` | Police cars and ambulances are random traffic and respond to nothing. |

**Road blockages live only in the 3D layer.** `CityLife.block()` is called from the renderer (`world.js` collapse heaps, settled debris), from `game.js` (landslides, closed bridges) and from `WindDamage` (trees, poles). Collapse rubble uses `Math.random()`. So:
* the simulation that decides deaths can't see a blocked street;
* the quake shadow run (`this.shadow`) and the typhoon worker runs have no blockages at all;
* blockages aren't deterministic for a seed, and the replay can't show them.

This has to be fixed first, or crews would be routed on roads the outcome model doesn't know about.

## 2. Design rules

1. **The response is simulated headless.** Units, routes and work rates live in the engine (like `StormRun`), so the live run, the quake shadow and the typhoon workers run the same code. `CityLife` only draws what the engine reports.
2. **Deterministic for a seed.** Every random draw goes through the sim's `Rng`, per unit or per incident, in the spirit of the common random numbers from phase 5b. A change to one station shouldn't reshuffle every later fire.
3. **Calibrate against today.** With auto-dispatch and today's stations, the totals for the reference scenarios should stay close to the current numbers unless there's a reason they shouldn't. Before/after numbers go in this doc for each step.
4. **Auto first, player second.** Auto-dispatch is the default and is good enough to play without touching it. Manual control is an override.
5. **Real benchmarks, flagged.** Rates come from published sources where possible. Anything not yet checked is marked **(verify)**.

## 3. Phases

Each numbered item is one commit.

### Phase 1: roads the simulation can see

1.1 **`roadState.js`: road state owned by the engine.** One headless class per run holds each road cell's state: open, rubble (closed until cleared), tree/pole (closed, quick to clear), closed bridge, flooded (depth from the flood solver: slow at ~0.15 m, closed to trucks at ~0.5 m **(verify)**), and too hot beside a fire. `QuakeSim` and `StormRun` write to it with their own `Rng`. Collapse rubble moves from `world.js` into `QuakeSim` so it's decided where the collapse is decided.

1.2 **`CityLife` reads the engine's road state.** Its own `rubble` array goes; `blocked` is the engine's closed cells plus the local fire heat it already computes. Debris pieces that settle on a road (`pieceSettled`) stay visual-only, or report to the engine as a "slow" cell, not a closed one. The typhoon's `WindDamage` writes to the road state, not to `life`, so the worker runs see fallen trees too.

1.3 **Road state in the replay.** Each timeline frame stores the closed cells (a bitset), so scrubbing back shows the streets as they were.

*Check:* the same seed gives the same blockages twice. The quake shadow and the typhoon workers report blocked roads. Traffic still avoids rubble.

✅ **Built (phase 1).** What was built, and what changed from the plan above:
* **`RoadState` (`roadState.js`) holds closures only:** rubble, landslide, bridge, tree and pole, as bits per road cell, with a `version` that routes can be cached against. Flood depth and fire heat are not copied into it: the routing in phase 2 reads them from the flood solver and the fire state when it needs them, so there is no second copy to keep in step.
* **Who closes what.** `QuakeSim` closes rubble in `onCollapse` (every collapse goes through it), bridges when a group reaches damage state 3, and landslide cells as each shock makes them. `StormRun` owns one `RoadState`, shared by `WindDamage` (rubble, trees, poles) and `FloodImpact` (wreckage of a building swept away). The rubble from a building draws from its own seed, as in phase 5b. The run's seed reaches `QuakeSim` as a new `seed` option, so the main random stream isn't touched and quake results are unchanged.
* **The picture reveals, it doesn't decide.** `CityLife.attachRoads` follows the run's `RoadState`. Rubble shows once the collapse animation lands (`World.becomeRubble` → `revealAround`), bridges once their damage shows, landslides once the ground is redrawn, trees and poles at once. Big debris pieces at rest on a road still block traffic, as a local closure the simulation doesn't know about.
* **1.3 became barriers.** Closures were invisible except through the traffic, so storing them in the replay would have shown nothing. Red-and-white barriers now stand across the carriageway wherever an open street meets a closed one, live and from each timeline frame's bitset (`vis.roads`, 1,250 bytes a frame).
* **Reworked after play-testing** (the first version lined streets with barriers and trapped cars between them):
  * **Closures only where something lies.** Rubble reaches 0.3–0.6 × the building's height from its walls **(verify)**, thinning past the corners. A street beside it is closed when ≥ 60% of the 5.6 m carriageway is covered, narrowed to one lane from 15%, and left alone below that. A fallen pole obstructs only the cells it really lies across, by how much of each carriageway it covers. It used to close a random 30% of the cell downwind, even when the pole fell on the grass. `RoadState` now keeps a cover share and a side per cell, and a `narrow` layer beside `closed`; routes slow to 40% through a narrowed cell **(verify)**.
  * **The rubble is drawn** in the street, across the share of the carriageway it covers, so every closure has something to see.
  * **Blocks, not cells.** A closure anywhere in a block (the run between two junctions) closes it end to end. Barriers stand only across its entries at the junctions, and no car turns into it, so none get trapped between two closures. Cars already inside drive back out, even on a one-way street.
  * **Narrowed streets work single file**, one side at a time. A side that has waited 12 s gets the lane once the other side's last car is through. Cones taper traffic in at each end.
  * Headless, seed 12345: quake level 4 after 6 h, 206 rubble cells closed and 33 narrowed (74 collapses). Typhoon level 5 after 36 h, rubble now closes 38 cells and narrows 27, where it closed 379 (184 collapses, mostly low houses). Live quake: 22 closed blocks signed by 36 barriers, nothing mid-street. No car was stuck at a closure, and none collided at the two narrowed stretches in ~7,000 frames.
* **Results (first version).** Headless, seed 12345, metropolis: quake level 4 after 6 h, 243 cells closed (186 rubble, 58 bridge), the same twice. Typhoon level 5 after 36 h, 417 closed (379 rubble, 48 trees), the same twice. Before, the typhoon's headless runs counted the trees but had no rubble at all. Live, a super typhoon closed 402 cells by hour 7 (230 rubble, 125 poles, 78 trees).

### Phase 2: routing

2.1 **`routing.js`.** Travel time over the road grid (100 × 100 cells, 10 m each): Dijkstra from each station and hospital, re-run only when the road state changes. Speeds by road kind (avenue, street, junction), slowed in shallow water. Boats route over water deep enough to float in (~0.5 m **(verify)**), starting from their station or the staging shelter. Gives `timeFrom(station, cell)`, the route as a list of cells, and which facilities are cut off.

2.2 **Arrivals from outside the district.** Roads that leave the map (`edgeEntries`) are where mutual aid arrives from neighbouring towns, after a delay that depends on the scale of the disaster. Routes start from those edges.

*Check:* a headless script (in `scripts/`) prints travel times from each station before and after blocking a bridge. A station surrounded by rubble shows as cut off.

✅ **Built (phase 2).** What was built, and what changed from the plan above:
* **`Router` (`routing.js`)**, one Dijkstra field per source over the 100 × 100 grid (~1–3 ms each). Responders may use any open road cell in either direction, as emergency vehicles do. First-estimate speeds **(verify)**: avenue 13 m/s, street 9, junction 6. Shallow water slows a truck (half speed from 15 cm, a quarter from 30 cm) and stops it at 0.5 m. Fields are cached against `RoadState.version` and, in a flood, rebuilt every 5 minutes of simulation time.
* **Boats** are towed by road and float wherever the water is 0.5 m deep and no building stands, at 2.5 m/s **(verify)**. One field covers the drive to the water's edge and the boat trip.
* **Fire heat isn't a routing input.** Engines have to get close to fires, so the "too hot to pass" cells stay a traffic-only effect.
* **Door cells.** A crew leaves or arrives from the cells around a building's footprint. Some hospitals and stations stand up to 3 cells back across their own lot, so the search widens ring by ring (up to 4) to the first ring with any street in it, open or not. A station whose own streets are shut is still cut off: it can't cut across the next block.
* **2.2 edges** are road cells where a street runs on off the map: not roads along the edge (counting those gave 109 "exits" instead of 24), not bridge decks. `access()` reports ways out, the share of open streets reachable, and whether outside help can get in. **The mutual-aid delay moves to phase 3**, where the dispatch uses it and its benchmark can be checked.
* **Results** (`node scripts/routes-check.mjs metropolis 12345`). All streets open: every station reaches the whole district in 2½–3½ minutes and a hospital in under a minute. Every bridge closed: station #80 reaches 23% of the streets and no hospital. After the strongest quake (520 cells closed with the reworked closures; 646 before), two stations are left in pockets of street that outside help can't reach, and the third reaches 31% of the district and a hospital in 1:39. A flood over the lowest third of the ground: a fire engine can't reach a flooded house that a boat reaches in 4 minutes.

### Phase 3: units and dispatch (headless)

3.1 **`operations.js`: units and incidents.** Units per station: fire engines, a rescue squad, boats in a flood. Ambulances per hospital. Incidents are made by the sims: a building on fire, a collapse with people trapped, a seriously injured person waiting, people in a flooded building in danger. Unit states: available → turnout → en route (along the route, at road speed) → on scene → returning, or carrying patients. A unit at a station that collapses or floods is lost or stuck.

3.2 **Auto-dispatch.** Nearest available unit by travel time, highest priority first: lives at risk, then fire spread risk (neighbours, wind), then property. Reassess when a unit frees up or the roads change.

3.3 **Quake: crews replace the formulas.** Firefighting: only engines on scene put a fire out, at a rate set by crews and water supply. Rescue: squads work collapse by collapse, which makes the falling survival rate (already modelled) depend on when a squad gets there. Neighbour rescue stays as it is. Injured: ambulances carry them to a working hospital; the hospital's capacity is unchanged.

3.4 **Typhoon: boats and engines replace the formulas.** Boats go building by building, carrying a set number of people to the nearest shelter. "Pre-position rescue boats" in the evacuation plan now physically moves them. Typhoon fires use engines like the quake.

3.5 **Calibration pass.** Rerun the reference scenarios (a set of fixed quake scenarios and seeds, chosen here and listed in this doc; Haiyan and Ketsana on the cities used in phase 5b) and record before/after deaths, rescues and fires burnt out here. Tune turnout times and work rates to stay in range of today's totals with today's stations.

*Check:* headless runs are repeatable for a seed. A city with its only fire station cut off by rubble now does visibly worse than one whose station can get out.

✅ **Built (phase 3).** What was built, and what changed from the plan above:

* **3.1–3.2 `operations.js`.** Units (engine, squad, ambulance, boat) with a base, a cell and a route timed cell by cell, so phase 4 can draw them anywhere along it. States: idle → en route (turnout first) → on scene, or loading → transport → handover → back for more; returning; lost; outside (mutual aid). Units in motion reroute when streets close and drop the job if cut off.
  * **Dispatch.** Each step, free units go to the incidents still short of crews. Each unit type ranks incidents its own way (`rank`), so engines take fires before helping at collapses. The nearest unit by travel time (turnout included) goes. Ambulances and boats aren't sent anywhere unless there is somewhere to take people.
  * **Crews walk the last stretch.** Engines and squads stop where a street is closed and walk the rest, climbing rubble if there is no road in (0.3 m/s, not over a fallen bridge), but only on the last stretch to the job. The vehicle stays parked where the rubble starts. Without this, a collapse's own rubble kept every squad away from it. A base boxed in by rubble keeps its units in.
  * **Mutual aid** (moved here from phase 2). `aidDelay`: about 1 h when only the district was hit, up to 3 h when the region was (neighbours have their own damage). A heavy-rescue team comes after 8–12 h **(verify)**.
* **3.3 Quake.** At the main shock each fire station gets 2 engines and 1 squad, and each hospital gets 1 ambulance per 40 beds, plus 1. Units in a wrecked base are lost, and one engine in a heavily damaged station is stuck. Half an hour in, the city calls engines, squads and ambulances from neighbouring towns, sized to the damage.
  * Fires: only engines on scene put them out (0.5 an hour per engine, up to 3, times water pressure).
  * Rescue: squads get 2.5 people an hour out of a collapsed building, 5 out of a damaged one **(verify)**. Engine crews help at half that rate. A big collapse asks for several squads. Neighbour rescue is unchanged.
  * Injured: the critically injured wait at the building (`waitCrit`) until an ambulance takes them to a working hospital, or neighbours do. Neighbours manage 40% an hour by car where a hospital can be reached by road, else 15% on foot. Hospital admissions are unchanged; those waiting at the door die at ¾ of the rate of those still out.
* **3.4 Typhoon.** Each station gets 2 engines and 2 boats, with 4 people a trip **(verify)**. Boats go most endangered first, to the nearest open shelter, or to dry ground at a solid public building where there are no shelters (the reference metropolis has none).
  * Boats waiting at a station flooded 1 m deep are swamped, and engines at 0.6 m. "Pre-position rescue boats" drives the boats to the shelters, which become their base.
  * Crews don't go out above 80 km/h (10-min wind) **(verify)**.
* **3.5 Reference scenarios** (`node scripts/ops-check.mjs`): quakes on metropolis 12345 (Major, Severe), metropolis 777 (Severe), rural 7 (Major, Severe) and megacity 2024 (Severe), all 24 h, plus Haiyan (36 h) and Ketsana (48 h) on metropolis 12345. Before → after:

  | Scenario | Deaths | Trapped deaths | Fire deaths | Rescued | Fires burnt out |
  |---|---|---|---|---|---|
  | Metropolis 12345, Major | 44 → 45 | 5 → 13 | 4 → 2 | 115 → 101 | 9 → 2 |
  | Metropolis 12345, Severe | 222 → 202 | 41 → 44 | 9 → 8 | 303 → 278 | 5 → 7 |
  | Metropolis 777, Severe | 315 → 283 | 51 → 55 | 16 → 16 | 376 → 355 | 4 → 4 |
  | Rural 7, Major | 19 → 21 | 1 → 3 | 0 → 0 | 27 → 23 | 7 → 8 |
  | Megacity 2024, Severe | 3,716 → 3,665 | 1,064 → 935 | 497 → 665 | 2,277 → 2,531 | 29 → 82 |
  | Haiyan | 157 → 181 | | | 156 → 0 | |
  | Ketsana | 26 → 28 | | | 237 → 232 | |

  * Total deaths are within ±10% of today's everywhere except Haiyan.
  * **Haiyan: deliberate.** People are in danger only while the wind is 143–253 km/h, and the surge has drained before it drops below 100. The old formula rescued 156 people in the eyewall; no boat could.
  * **The megacity's fires spread further.** 99 fires for 12 engines plus aid is a conflagration. Before, every fire in the district got suppression at once.
  * People are no longer pulled out of rubble the moment it falls, so a few are still trapped in a collapse from the last hour's aftershock when a run ends.
* **Check.** Repeatable: yes (same totals twice). All three metropolis stations boxed in by rubble at the main shock: 216 deaths against 202, fire deaths 8 → 22, trapped deaths 44 → 51. The rural town (one station) shows no clear difference: 40 against 41 at Severe. Neighbours dig most people out there, and help from outside arrives in 3 h.

### Phase 4: vehicles on the map

4.1 **Responder vehicles in `CityLife`.** Each unit en route is a vehicle that follows its route through the existing car model: a route overrides the random turn in `enterCell`, and the vehicle keeps the lane, signal and car-following behaviour. Flashing lights at night and by day; ordinary cars ahead pull over and stop; responders may pass red lights slowly. A unit on scene parks beside the building.

4.2 **Models.** Ambulance from the Quaternius set (already loaded). A fire engine (red, ladder) and a rescue truck built like the existing procedural vehicles in `assets.js`. A rescue boat for the flood water.

4.3 **In the replay.** Unit positions go into each timeline frame and are drawn when scrubbing back.

*Check:* in the browser, an engine leaves the station, takes the detour round a blocked street and stops at the fire; the fire goes out on screen while it's there.

✅ **Built (phase 4).** What was built, and what changed from the plan above:

* **4.1 Not through the car model.** The simulation runs at least 60 times faster than the traffic (1 min/s is the slowest speed), so a vehicle driving the car model in real time would arrive hours of simulated time late. Each unit is drawn on its route on the simulation's clock instead (`CityLife.responderPoses`): in the right-hand lane, cutting corners at the middle of each cell. It doesn't stop at signals or queue behind cars. What remains of the plan:
  * Ordinary cars within 20 m of a unit on the move with its lights on pull over and stop.
  * Beacons flash in turn, by day and by night: red and white on fire units, red and blue on ambulances, blue on boats.
  * A unit waiting to turn out, on scene, loading or handing over parks at the kerb on the building's side, half on the sidewalk and clear of the lane, lined up behind any unit already there.
  * A crew that walked in over rubble leaves its vehicle where the rubble starts, often at the closed block's barriers. Boats float on the water.
  * Units waiting in their base, lost, or not yet in the district aren't drawn.
* **4.2 Models** (`responderGeometry` in `assets.js`): a red engine with a roof ladder and lockers, a white rescue truck with a red band, a box ambulance (the Quaternius ambulance when the detailed set is loaded), and an orange inflatable boat with an outboard. Beacons sit just above each model's roof.
* **4.3 Replay.** Each timeline frame records the units on the map (type, position, heading, moving, lights). Scrubbing back draws that frame's units.
* **Checked in the browser** (metropolis quake, Ketsana): engines on their way with cars stopped beside them (58 cars pulling over at one moment), two engines parked at a burning house, two staged at the barriers of a block closed by rubble, a boat launched on 0.77 m of floodwater at hour 18, and 11 units drawn from a replay frame. No console errors.
* **Revised after play-testing.** Drawing units on the simulation's clock made them zoom across the map, and kerb line-ups ran across junctions. Now:
  * **Driving.** Each drawn vehicle drives itself like a car, accelerating and braking for corners, at 14 m/s times the traffic's pace. It goes from wherever it is to wherever its unit is heading now, using the simulation's own routing, and never jumps. At the fastest speeds it trails behind its unit.
  * **Pace.** Traffic, people and units all move at the traffic's pace, set by the play speed: 2× at 1 min/s, 3× at 5 min/s, 4× at 15 min/s, 6× at 1 h/s.
  * **Parking.** One vehicle per 10 m stretch of straight, open kerb, across the street from the road's middle. Never in a junction, on rubble or off the road. A unit drives into its spot and keeps it while parked.
  * **Smoke.** Units are drawn solid, so smoke and dust in front of them cover them.
* **Fleet sized by the city** (`FLEET`, `fleetFor` in `operations.js`, after play-testing; rough figures, verify):
  * **Engines:** one per station, a second over 600 m² of floor, a third over 1,200 m², up to the city's limit (rural 1). The headquarters, the largest station, keeps two where it can.
  * **Rescue trucks:** none in a rural town, 1 in a metropolis, 2 in a megacity, at the largest stations.
  * **Ambulances:** one per 25 hospital beds (at least one), plus a government EMS fleet at the city hall: 4 in a metropolis, 6 in a megacity. A wrecked city hall loses them.
  * **Result:** rural 1 engine and 1–2 ambulances; metropolis 4–5 engines and 10–12 ambulances; megacity 11–15 engines and 22–29 ambulances. Typhoons keep 2 boats a station.
  * **Effect:** deaths in the reference quakes barely moved (metropolis Severe 202 → 204, rural Severe 41 → 41, megacity 3,665 → 3,676). Outside help, called at half an hour, sets most of the response.
  * **Later (phase 6 measures):** more units, bigger stations and hospitals, government EMS posts.
* **People at 1:100** (`PEOPLE_SCALE` in `math.js`): the simulation keeps its agents, and every count of people shown is ×100. A metropolis shows ~1.1–1.4 million people, a megacity ~5–6 million, a rural town ~90–120 thousand (more than the 25–50 thousand of a real small town: it has ~1,000 simulated people).
* **Not checked:** the fire going out on screen while the engine is there. Fires go out on the simulation's 60-s steps, so whether it shows depends on the play speed.

### Phase 5: the player directs the response

5.1 **Operations panel in the HUD.** Incidents (what, where, people involved, how long waiting) and units (state, where, ETA). Clicking either one moves the camera to it.

5.2 **Manual dispatch.** Select a unit, then an incident, to send it there; auto-dispatch keeps running for everything else. Per-incident "hold" and "priority".

5.3 **Road-clearing crews.** A loader or chainsaw crew per station, sent to a blocked cell (by the player or by auto-dispatch, to reopen a route to a facility). Rates from phase 5b: a chainsaw crew clears ~6 sections a day; rubble is much slower **(verify)**.

*Check:* sending a unit by hand overrides auto-dispatch; clearing a road reopens the shorter route.

✅ **Built (phase 5).** What was built, and what changed from the plan above:

- **Response panel** (`src/ui/OpsPanel.jsx`; a 🚒 Response button on the desktop, a Response tab on phones). Incidents are listed most urgent first, with the people involved (at the 1:100 people scale), how long they have waited, and units there against units needed. Units show their state, base, destination and time to arrival. Clicking an incident moves the camera to it and selects its building; clicking a unit moves the camera to its vehicle. Blocked roads have their own tab, so a big quake's dozens of clearing jobs don't bury the calls. The data comes from `Operations.view()` through `game.opsView()` in the snapshot.
- **Player orders** (`Operations.setOrder`, `assign`, `recall`). Press **Send** on a unit, then **Send here** on an incident. Only incidents the unit can help at offer it, so there are no ambulances at fires. A unit carrying people finishes the trip first, and one sent by hand stays where it was sent. **Hold** stops the dispatcher sending more units; **Priority** serves the incident before all the others. Orders last while the incident is open. **Recall** sends a unit home.
- **Road crews.** Instead of a "loader or chainsaw crew", each fire station keeps one public-works tipper truck with a dozer blade (a new Blender model, `crew.glb`), whose crew does both jobs.
  - **Jobs.** Closed cells are grouped, as they close, into clearing jobs of up to 6 neighbouring cells, so progress stays with a job. The dispatcher ranks them: first a job at a station's, hospital's or shelter's doors; then jobs near incidents with people waiting, or whose units were cut off; then the rest.
  - **Clearing.** A crew drives only on open streets (its loader can't climb rubble) and works from the open end. Rubble and landslide debris are pushed aside to leave one lane, so the street stays narrowed (single file, 40% speed). Trees and poles are cleared away. Bridges can't be cleared.
  - **Rates** (`CLEAR_HOURS`, estimates, **verify**). Tree or pole: 4 h a cell, about 6 a day as phase 5b found. Rubble: 8 h a cell. Landslide: 12 h a cell. No published per-crew rates were found. Japan opened one lane on its coastal routes from the day after the 2011 quake, and clearing in the first 24–72 h is the usual goal.
- *Checks* (`scripts/orders-check.mjs`, `scripts/clearing-check.mjs`):
  - **Sending by hand.** An engine sent by hand to another collapse is still there 5 minutes later. An ambulance with patients aboard is refused, and so is an ambulance sent to a fire.
  - **Hold.** Over 6 hours, a held collapse got 0 new units; without the hold it got 4.
  - **Priority.** The lowest-ranked collapse, made a priority, got its first engine at 2 h 18; without the order it got none.
  - **Clearing.** Three cells of rubble across a street turned a 4 s drive into a 51 s detour. A crew opened them in 24.3 h, and the drive is now 9 s through one lane.
- **What the crews change** (ops-check, 24 h, before → after):
  - Deaths: Major 46 → 46; Severe 204 → 203; seed 777 290 → 290; rural 21 and 41, unchanged; megacity 3,676 → 3,678; typhoons unchanged.
  - Why so little: in the Severe metropolis quake (235 closed cells), 3 crews open about 6 cells in the first day. That is realistic for one crew per station. Where the player sends them is the decision that matters, and more crews belong in phase 6 as a preparation.

### Phase 6: preparing the response

6.1 **Preparation tools.** Extra engines or boats for a station, a rescue squad trained for collapsed buildings (USAR), backup water for firefighting (tanks, in the spirit of the quake's `waterOk`), a staging point you can place. Each with a cost, as with the other upgrades.

6.2 **Results and report.** Response times (median and worst), units lost, facilities cut off and for how long, lives the response saved (compared with the shadow runs), and lessons such as "the only station was cut off by rubble for 3 hours".

6.3 **Research note.** Benchmarks used and their sources, in the style of `typhoon-prep-research.md` §5, and this doc marked done.

✅ **Built (phase 6).** What was built, and what changed from the plan above:

- **Response upgrades** (`UPGRADES` in `config.js`, under a 🚒 Response units heading; priced per fire station, so a bigger city pays more):
  - *More fire engines* (both disasters, 2 levels): one more engine at every station per level, above the city's own limit. $1M a station per level: the truck (the Bureau of Fire Protection pays about ₱15M, ~$0.27M) plus crews to run it around the clock.
  - *Collapse rescue (USAR) team* (quake): squads dig people out twice as fast (`USAR_RATE`); a town without a squad gets one at its main station. $1.5M rural, $4M otherwise.
  - *Emergency water for firefighting* (quake): fire cisterns and portable hose make up 70% of the water lost when the mains break.
  - *More rescue boats* (typhoon, 2 levels): 2 more boats a station per level.
  - *More road-clearing crews* (both): a second crew at every station.
  - *Staging point* (quake, a tool placed on a street; $0.3M, moved for free): crews from neighbouring towns report there, 30 minutes sooner (`STAGING_SAVES`), and set out from it instead of the district's edge. Shown as an orange pad with a flag. The typhoon has no help from outside yet, so it has no staging point.
  - The unprepared comparison runs leave all of these out, so they count as preparations: a "Response units & staging" row in the quake's "What your preparations did", and a "Response units" pillar in the typhoon's.
- **Broken water mains, graded.** Water was cut by half only above 0.4 g, and no preset quake gets there (the Severe and Great quakes shake the city at ~0.26 g), so the tanks would have done nothing. The water now falls off from 0.2 g to half at 0.4 g. This changes one reference result: Severe metropolis, 203 → 211 deaths (fire deaths 8 → 20). Everything else in ops-check is unchanged.
- **Facilities cut off** (`Operations.watchAccess`): a station, hospital or shelter is cut off while no open street reaches its doors, or while it sits in a pocket of open streets the roads into the district can't reach. Worked out again when the streets change or the flood moves on.
- **The response in the report** (`responseReport.js`, a "The response" section in the results): first unit on scene (median and longest wait), calls no unit reached, people dug out by crews and patients taken to hospital (quake) or taken out by boat (typhoon), deaths the response can change (trapped, untreated, fire), vehicles lost, road cells reopened, and hours facilities were cut off. Each is shown next to the unprepared city: the quake's shadow run, or the typhoon's `none` run once it arrives. Lessons follow, such as "A hospital was cut off by rubble from the rest of the district for 8.2 h".
- *Checks* (`scripts/prep-check.mjs`; Severe quake, 24 h, deaths):
  - Metropolis: none 203; engines ×2 200 (died trapped 50 → 43); USAR 202; more crews 203, but 12 cells reopened instead of 6 and the hospital cut off for 8.2 h instead of 24; staging point 202; all together 198.
  - Rural town: none 41; engines ×2 40; USAR 40; all together 39.
  - Water tanks: Severe metropolis 211 → 205 (fire deaths 20 → 8) once the mains were graded.
  - Ketsana, metropolis, 36 h: boats ×2 (6 → 18 boats) cut the longest wait for a boat from 30 to 8 minutes, deaths 28 → 27. The same 232 people are taken out either way: there were enough boats to reach everyone eventually.
  - Why so little: most quake deaths happen in the collapse itself, before any unit can arrive. The response saves people at the margin, and how the player directs it matters as much as its size.

## 4. Benchmarks to check before phase 3

* Fire engine turnout and travel time targets (e.g. NFPA 1710: ~1 min turnout, ~4 min travel for the first engine) **(verify)**.
* Survival of trapped people over time, and how many a USAR team extracts per hour from light and heavy collapse **(verify)**.
* Rescue boat capacity and trip times in urban floods (e.g. Ondoy, Harvey) **(verify)**.
* Ambulance capacity and handover times **(verify)**.
* Water depths that stop fire engines and ambulances **(verify)**.

Checked at the start of phase 3:

* **Turnout and travel: confirmed.** NFPA 1710 sets 80 s turnout for fire calls and 60 s for medical calls, and 240 s travel for the first engine, met on 90% of calls (IAFF summary of NFPA 1710; DC Fire & EMS). Used as `TURNOUT`; with all streets open, the first unit reaches a fire in 2–3 minutes.
* **Survival under rubble: supports the model's shape, no per-team rates found.** Most survivors are pulled out within 24 h (93% within 24 h in the 1980 Irpinia study), and odds fall each day after. No source gave extraction rates per USAR team by collapse type, so `SQUAD_RATE` stays an estimate, tuned in 3.5. INSARAG guidance is the place to look.
* **Rescue boats: not found.** Capacity is set per boat by its placard, and inflatables carry more than jon boats. No source gave trip times. The 4 people a trip and 240 s to load are estimates.
* **Ambulances:** 2 patients, 10 min handover: estimates, not checked.
* **Water depth for emergency vehicles: no single figure.** It is the wading depth in each vehicle's specification. Cars are advised against anything over ~10 cm. The 0.5 m in `routing.js` stays an estimate.

## 5. Not in this update

The longer recovery, from §4.3 of `typhoon-prep-research.md`: power restoration crews, shelter supplies, disease treatment, debris clearing over days, and Build Back Better rebuilding. These need a days-long clock after the event and are the next update. Road clearing in 5.3 covers only the first hours, to get crews through.

## 6. Benchmarks and sources

What the response uses, and how sure it is. **(verify)** marks estimates with no source found.

| What | Value | Source |
|---|---|---|
| Turnout | 80 s fire, 60 s medical; 5 min for boats and road crews | NFPA 1710 (IAFF summary); boats and crews: estimate **(verify)** |
| Travel speed | by street type; narrowed street 40%; climbing rubble on foot | estimates **(verify)** |
| Water too deep to drive | 0.5 m | no single figure: each vehicle's wading depth **(verify)** |
| Engines per station, ambulances per hospital | 1–3 a station by size; 1 per 25 beds; city EMS at the city hall | rough figures for Philippine cities **(verify)** |
| Squad rescue rate | 2.5 people/h from a collapse, 5 from a damaged building; engines help at a lower rate | estimate, tuned in 3.5; INSARAG guidance is the place to look **(verify)** |
| Survival under rubble | most survivors out within 24 h | Irpinia 1980 (93% of survivors in the first 24 h) |
| USAR team | 2× a squad's rate | estimate **(verify)** |
| Mutual aid | 1–3 h for neighbours, 8–12 h for a USAR team | FEMA task forces mobilise within 6 h, then travel; rest estimate **(verify)** |
| Staging point | 30 min sooner | estimate **(verify)** |
| Ambulance | 2 patients, 5 min to load, 10 min handover | estimate **(verify)** |
| Rescue boat | 4 people a trip, 4 min to load | capacity varies by boat placard; estimate **(verify)** |
| Road clearing | tree or pole 4 h a cell, rubble 8 h, landslide 12 h | ~6 tree sections a crew a day (phase 5b); Japan opened one lane on its coastal routes from the day after 2011 **(verify)** |
| Water mains | from 0.2 g, half the water at 0.4 g | Kobe, Northridge and Loma Prieta all lost fire-fighting water (Kobe's reservoirs emptied within a day). Pipe damage follows ground velocity, not acceleration, so the mapping to g is an estimate **(verify)** |
| Emergency tanks | make up 70% of what is lost | Tokyo keeps underground fire cisterns (40–100 m³, reportedly 10,000+); share an estimate **(verify)** |
| Fire engine cost | $1M a station per level | ~₱15M (~$0.27M) per truck in BFP procurement, 2022–23; the rest is crews **(verify)** |

Sources:
- IAFF, *NFPA 1710 summary*; DC Fire & EMS response standards.
- Tokyo Fire Department, earthquake countermeasures: earthquake-resistant fire cisterns and underground tanks (tfd.metro.tokyo.lg.jp/ts/sa/earthquake.html).
- GEER, *Kobe 1995, 6.3 Water supply* (geerassociation.org); C. Scawthorn, PEER 2011, on post-earthquake fire and water supply; LAFD, *Northridge 1994, other lifelines*.
- Philippine Star and ABS-CBN on BFP fire truck procurement (2022–23).

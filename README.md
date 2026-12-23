# Sable Dawn — Archipelago Mail Run

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/gunnnntn/sable-dawn-bot/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/gunnnntn/sable-dawn-bot/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

![Cover](screenshots/1-cover.jpg)

Dawn over a living island. You fly *Kestrel*, a big high-wing island
commuter (PK-SBL) with a cargo pod, strut-braced wing and three-blade
prop, on the morning mail route: six golden rings over the harbour,
the pine shoulder, the massif crown and the lighthouse turn — then
home to the strip while the village windows are still lit.

## How to play

- **W / S** — throttle up / down
- **A / D** or **← / →** — bank
- **↑ / ↓** — climb / descend
- **Shift** — boost (burns fuel fast)
- **C** — chase / cockpit / side camera · **V** — all five cameras
- **Enter** — pause (also auto-pauses when the tab is hidden)
- **H** — full HUD · **N** — mute · **L** — difficulty (all remembered)
- **R** — restart the run
- **B** — brake on the ground · **1-4** — delivery missions
- Touch devices get the full control set on screen — throttle, brake,
  boost, bank, pitch, flaps, gear, camera, mission (JOB cycles the four
  delivery types), map and restart — with text labels, multi-touch
  (throttle + bank together), safe-area insets, a portrait chase camera
  that pulls back so the wingspan fits, and a compact narrow HUD.

Thread each ring clean for a perfect bonus and combo multiplier.
Mind your fuel, your hull, the stall below 36 kt and the crosswind
gusts over the peaks. Land gentle and aligned on the strip after the
last ring to bank the fuel + hull bonus. Short on fuel? Touch down
on the strip mid-route and refuel.

## The world

**v8 — 20x map.** The playable island area is twenty times the v5 map
(about 4.47x in each direction; twice the v7 area). Terrain height is evaluated through
the exact inverse of the zone-spreading deformation, and a programmatic
placement audit (`__sable.audit()`) verifies no house, building, tree,
road or rail sits in the sea — only intentional stilt houses, mangroves,
quay structures and boats are over water. Downtown/housing, the airport plain,
the east port/industry bay, the beach resort, the mountain village,
farms, lake, forest and volcano now sit far apart with real
countryside, river valley, highways and inland rail corridors between
them; the mail-ring route, minimap/world map, cruise speed and fuel
burn were retuned for the longer journeys. Roads are merged and
vegetation instanced to keep draw calls in check.

**v9 — straight roads.** Every road is now one straight world-space
ribbon per run between mapped nodes (constant heading, continuous edge
lines and centre dash, sidewalk/shoulder underneath, asphalt pads and
zebra crossings at intersections) instead of design-space segments bent
by the map deformation. The town/city grid, airport perimeter, new-town
cross streets, housing-block loops, highways, river bridges and
switchback legs are all straight runs; street lamps, power poles,
parked and moving traffic follow the same straight lines in their
lanes. `SD.auditRoads()` (in `__sable.audit()`) samples every run for
water incursion and grade.

**v11 — phone-complete + traffic truth.** Touch controls now cover every
flight-critical key (boost/flaps/gear/map/restart were keyboard-only, so a
crash on a phone was a dead end); holding a toggle key no longer re-toggles
it 30×/s; restart resets flaps/gear/autopilot; route cars sit at the height
under their own lane and pitch with the grade; trains pitch with the track;
AI airliners clear terrain and depart/arrive along the runway axis; the
minimap is sampled from the real heightfield instead of a green disc.

**v8 additions:** six new towns (Lakeview, Kestrel Vale, Westmere,
Northwatch, Southgarden, Eastfield) with markets, schools, clinics,
petrol stations, places of worship, fields and gardens; a second
airport (Eastfield Regional) plus four village airstrips with real
AI routes between airfields; delivery missions (package / passenger /
medicine / cargo, keys **1-4**) with distance, deadline, fuel estimate
and payment; zone weather (mountain fog, city rain, coastal wind, sea
storm cells) that pushes the aircraft; living traffic (route planes
taking off and landing, ships, trains including a northern line, and
intercity cars); distance/altitude LOD for vegetation, labels and
movers; town and airfield names on the world map.

A procedural island built to a realism standard: canvas-painted
textures with Sobel normal maps on every surface, vertex-colour
terrain strata from wet sand to snow cap, fresnel sea with animated
foam shoreline, a village of detailed houses with lit windows,
church, harbour sailboats, power lines, chimney smoke, instanced
forest, lighthouse with rotating beam, and a cockpit with numbered,
labelled, lit instruments. No network, no build step — static files
under `game/`, three.js vendored.

## Layout

- `game/index.html` — HUD and page shell
- `game/src/textures.js` — procedural canvas textures + materials
- `game/src/world.js` — island, sea, sky, village, runway, rings
- `game/src/aircraft.js` — the Kestrel and its cockpit
- `game/src/main.js` — flight model, missions, cameras, audio, poses
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json`

Serve `game/` with any static HTTP server and open it in desktop
Chrome. Entered on [make.fun](https://make.fun).

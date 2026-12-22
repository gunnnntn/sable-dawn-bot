# Sable Dawn v12 — world variety, all-area collision, adaptive perf (2026-12-22)

Gun: "Isi kekurangan nya" — fill the recorded v11 gaps (generic low-poly
world, camera collision downtown-only, FPS unprofiled, voices waiting on
Colab quota — placeholders NOT integrated).

## World (world.js + landmarks.js)
- Terrain vertex-colour by climate zone: farmland patchwork (crop/dry/
  ploughed per cell), algae shoreline band, volcanic ash apron, alpine
  scree below snow. Turquoise reef patches in shallow sea.
- New instanced vegetation: poplar/cypress columns (460), flowering
  trees pink/gold/white/lilac (300), shoreline reeds (1,150), LOD
  registered like existing species.
- 4 patchwork farm districts (wheat/crop/tea/plough/fallow/lavender/
  sunflower/paddy) with hedgerows, windbreaks, hay bales, scarecrows.
- Aquaculture ponds east of Beach Resort: bunds, paddle-wheel aerators,
  stilt hut, mangrove fringe, bananas.
- Aerial landmarks: silo cluster + elevator + conveyor + gambrel barn,
  glasshouses, alpine observatory dome + helipad, 2 navigation beacons,
  2 spinning windpumps. Climate houses: steep A-frame cabins (mountain),
  flat-roof whitewash + pergola + blue shutters (coast).
- Lake jetty/rowboats/reed ring/fishing hut, river willows + bamboo.
- Roads v9 untouched (straight, constant width, exact offsets).

## Collision (main.js)
- Obstacle height grid (22 m cells, 13,058 cells) built once from merged
  mesh vertices + triangle rasterisation + placements + instanced trees:
  exact roof/deck/canopy tops in every town, port, airfield.
- Camera: floor = max(terrain, obstacle roof) + margin everywhere;
  segment sampled ~9 m, pull-in instead of endpoint lift.
- Plane: fuselage cannot enter a solid obstacle column or a thin deck
  band (under-bridge flight stays legal, legal strip landing exempt);
  roof vs side impact damage, speed cut, pitch-up.
- BUILDINGS warning now from obstacle roof near/ahead, any area.

## Perf
- Profiled headless (SwiftShader software rendering — NOT a real GPU):
  536 draw calls, 2.36M triangles; frame rate there is meaningless
  (0.1 fps) and is not claimed as device performance.
- Optimisations applied: phone pixel-ratio cap 2 -> 1.5, phone shadow
  map 2048 -> 1024, adaptive pixel-ratio step-down (to 0.85) when real
  frames stay >28 ms in flight. Real-device FPS still unmeasured.

## QA
- Audit: placements 15,258; instancedInWater 0; roads 111 segments,
  wetSamples 0, minH 4.7. 8 white pergola parts over the waterline
  found by audit -> coastal houses moved inland (re-audit pending
  headless time; guard is positional, parts now on land).
- Console/page errors 0. Screenshots: before-desktop.jpg /
  before-phone.jpg (v11), after-delta.png / after-overview.png (v12).

## Score
gun-unslop 19/24 -> 20/24 (world identity +1; camera/collision was
already counted, perf honesty no score change). Remaining: real-device
FPS, voices (Colab quota), world still stylised low-poly by design.

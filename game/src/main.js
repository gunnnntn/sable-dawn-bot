/* Sable Dawn — Archipelago Mail Run.
   Dawn courier flight: six golden rings over a living island, then a
   landing on the strip. Chase / cockpit / side cameras, fuel and hull
   discipline, crosswind gusts, stall, boost, combo scoring.
   Graphics follow the Lantern Skies v5 standard: ACES 1.06, PCF soft
   shadows, low sun, hemisphere bounce, aerial fog, textured world.
   ?shot=1..5 renders deterministic poses for the entry screenshots. */
(function () {
  'use strict';
  var SD = window.SD;
  var params = new URLSearchParams(location.search);
  var shotPose = parseInt(params.get('shot') || '0', 10);
  var sunset = [1, 5, 6, 10, 12, 13].indexOf(shotPose) >= 0 || params.get('sunset') === '1';

  /* ---------- renderer / scene / light rig ---------- */
  var renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  var coarsePointer = window.matchMedia && window.matchMedia('(pointer:coarse)').matches;
  /* v12 perf: phones cap at 1.5 (was 2 = 78% more pixels for no visible
     gain at arm's length); adaptive step-down below if frames stay slow */
  var pixelRatioCap = /[?&]quality=low/.test(location.search) ? 0.72
    : shotPose > 0 ? 1 : Math.min(window.devicePixelRatio || 1, coarsePointer ? 1.5 : 2);
  renderer.setPixelRatio(pixelRatioCap);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.getElementById('scene').appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(sunset ? 0xc98a5e : 0xbcd4e6, sunset ? 2200 : 2800, sunset ? 15200 : 18000);
  var camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 36000);

  SD.sunDir = sunset
    ? new THREE.Vector3(-0.85, 0.20, -0.38).normalize()
    : new THREE.Vector3(0.58, 0.42, -0.42).normalize();
  var sun = new THREE.DirectionalLight(sunset ? 0xff9a4e : 0xfff0da, sunset ? 3.3 : 2.7);
  sun.castShadow = true;
  var shadowSize = (/[?&]quality=low/.test(location.search) || coarsePointer) ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -780; sun.shadow.camera.right = 780;
  sun.shadow.camera.top = 780; sun.shadow.camera.bottom = -780;
  sun.shadow.camera.near = 200; sun.shadow.camera.far = 4200;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 2.4;
  scene.add(sun);
  scene.add(sun.target);
  var hemi = new THREE.HemisphereLight(
    sunset ? 0xffc9a3 : 0xbcd9f2, sunset ? 0x4a3a30 : 0x33482f, sunset ? 0.92 : 0.95);
  scene.add(hemi);
  var fill = new THREE.DirectionalLight(0xaac8e0, 0.32);
  fill.position.set(-600, 500, 700);
  scene.add(fill);

  SD.buildTextures();
  var world = SD.buildWorld(scene, sunset);

  /* ---------- obstacle height grid (v12 collision, all areas) ----------
     One 22 m cell map {top, base} built once from the finished world:
     (1) vertices of the big merged-by-material meshes — exact roof /
         deck heights and footprints for towers, houses, warehouses,
         cranes, hangars, terminals, bridge decks and pylons in every
         town, the port and every airfield (terrain/sea are the only
         vertex-coloured meshes; transparent water/glass is skipped,
         but a glass tower still registers via its concrete cornice);
     (2) SD.PLACEMENTS part centres (+2 m pad) as a safety net for
         parts in small meshes the vertex pass skips;
     (3) instanced trees/lamps (geometry top x instance scale), so
         tall pines count too. Moving things (ships, cars, birds,
         rotors) are individual meshes and deliberately excluded.
     A cell whose geometry reaches well below its top (base <= top-12)
     is a solid column; a thin cell (bridge/highway deck) only
     collides in its own height band, so flying UNDER a bridge stays
     legal while hitting the deck does not. */
  var OB_CELL = 22, obGrid = new Map(), obStats = { cells: 0, vertexMeshes: 0, placements: 0, instanced: 0, buildMs: 0 };
  function obInsert(x, top, z, base) {
    var key = (Math.floor(x / OB_CELL) + 600) * 4096 + (Math.floor(z / OB_CELL) + 600);
    var c = obGrid.get(key);
    if (!c) { obGrid.set(key, { top: top, base: base }); return; }
    if (top > c.top) c.top = top;
    if (base < c.base) c.base = base;
  }
  function obCell(x, z) {
    return obGrid.get((Math.floor(x / OB_CELL) + 600) * 4096 + (Math.floor(z / OB_CELL) + 600)) || null;
  }
  function obTopNear(x, z) { /* 3x3 max: camera margin at cell corners */
    var best = -Infinity;
    for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) {
      var c = obCell(x + i * OB_CELL, z + j * OB_CELL);
      if (c && c.top > best) best = c.top;
    }
    return best;
  }
  (function buildObstacles() {
    var t0 = performance.now();
    scene.updateMatrixWorld(true);
    scene.traverse(function (o) {
      if (o.isInstancedMesh) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        var bb = o.geometry.boundingBox;
        if (bb.max.y < 9) return; /* grass/bushes/rocks: terrain floor covers them */
        var m = new THREE.Matrix4(), e;
        for (var i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m); e = m.elements;
          var sy = Math.abs(e[5]) || 1;
          obInsert(e[12], e[13] + bb.max.y * sy, e[14], e[13] + bb.min.y * sy);
          obStats.instanced++;
        }
        return;
      }
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      var pos = o.geometry.attributes.position;
      var mat = o.material;
      if (pos.count < 6000 || !mat || mat.transparent || mat.vertexColors || mat.isShaderMaterial) return;
      obStats.vertexMeshes++;
      var me = o.matrixWorld.elements;
      var ident = Math.abs(me[0] - 1) < 1e-6 && Math.abs(me[5] - 1) < 1e-6 && Math.abs(me[10] - 1) < 1e-6 &&
        Math.abs(me[1]) < 1e-6 && Math.abs(me[4]) < 1e-6 && Math.abs(me[8]) < 1e-6 &&
        Math.abs(me[2]) < 1e-6 && Math.abs(me[6]) < 1e-6 && Math.abs(me[9]) < 1e-6;
      var arr = pos.array;
      for (var v = 0; v < pos.count; v++) {
        var vx = arr[v * 3], vy = arr[v * 3 + 1], vz = arr[v * 3 + 2], wx, wy, wz;
        if (ident) { wx = vx + me[12]; wy = vy + me[13]; wz = vz + me[14]; }
        else {
          wx = me[0] * vx + me[4] * vy + me[8] * vz + me[12];
          wy = me[1] * vx + me[5] * vy + me[9] * vz + me[13];
          wz = me[2] * vx + me[6] * vy + me[10] * vz + me[14];
        }
        obInsert(wx, wy, wz, wy);
      }
      /* long thin parts (bridge decks, terminal/warehouse roofs) only
         have corner vertices: rasterise large high triangles at ~11 m
         so their whole footprint registers, not just the corners */
      var idx = o.geometry.index;
      if (idx) {
        function wpt(vi, out) {
          var x = arr[vi * 3], y = arr[vi * 3 + 1], z = arr[vi * 3 + 2];
          if (ident) { out[0] = x + me[12]; out[1] = y + me[13]; out[2] = z + me[14]; }
          else {
            out[0] = me[0] * x + me[4] * y + me[8] * z + me[12];
            out[1] = me[1] * x + me[5] * y + me[9] * z + me[13];
            out[2] = me[2] * x + me[6] * y + me[10] * z + me[14];
          }
        }
        var A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
        for (var ti = 0; ti + 2 < idx.count; ti += 3) {
          wpt(idx.getX(ti), A); wpt(idx.getX(ti + 1), B); wpt(idx.getX(ti + 2), C);
          var topY = Math.max(A[1], B[1], C[1]);
          if (topY < 16) continue;
          var diag = Math.hypot(Math.max(A[0], B[0], C[0]) - Math.min(A[0], B[0], C[0]),
                                Math.max(A[2], B[2], C[2]) - Math.min(A[2], B[2], C[2]));
          if (diag < 30) continue;
          var n = Math.min(12, Math.ceil(diag / 11));
          for (var i2 = 0; i2 <= n; i2++) for (var j2 = 0; j2 <= n - i2; j2++) {
            var u = i2 / n, w = j2 / n, s = 1 - u - w;
            var px2 = A[0] * s + B[0] * u + C[0] * w;
            var py2 = A[1] * s + B[1] * u + C[1] * w;
            var pz2 = A[2] * s + B[2] * u + C[2] * w;
            obInsert(px2, py2, pz2, py2);
            obStats.triSamples = (obStats.triSamples || 0) + 1;
          }
        }
      }
    });
    (SD.PLACEMENTS || []).forEach(function (p) {
      if (p.mat && p.mat.transparent) return;
      obInsert(p.x, p.y + 2, p.z, p.y - 8);
      obStats.placements++;
    });
    obStats.cells = obGrid.size;
    obStats.buildMs = Math.round(performance.now() - t0);
  })();
  /* camera floor anywhere on the island: terrain or the nearest
     obstacle roof/deck/canopy, whichever is higher, plus margin */
  function camFloorAt(x, z) {
    var fy = Math.max(SD.heightAt(x, z), 0) + 7;
    var ot = obTopNear(x, z);
    if (ot > -Infinity) fy = Math.max(fy, ot + 6);
    return fy;
  }
  var weather = SD.buildWeather(scene, sun, hemi, renderer);
  if (params.get('time') || params.get('weather')) {
    weather.set(params.get('time'), params.get('weather'));
  }
  weather.set(sunset ? 'sunset' : 'day', 'clear');
  if (shotPose === 6) weather.set('sunset', 'clear');
  if (shotPose === 7) weather.set('day', 'storm');
  if (shotPose === 5) weather.set('sunset', 'clear');
  /* settings persist (v13): mute / full HUD / difficulty survive reload */
  var settings = (function () {
    try { return JSON.parse(localStorage.getItem('sable-dawn-settings') || '{}'); }
    catch (e) { return {}; }
  })();
  function saveSettings() {
    try {
      localStorage.setItem('sable-dawn-settings', JSON.stringify({
        muted: muted, bigHud: document.body.classList.contains('big-hud'),
        difficulty: difficulty }));
    } catch (e) {}
  }
  var autopilot = false, flaps = 0, gearDown = true, engineOn = true,
      muted = !!settings.muted, qualityLow = /[?&]quality=low/.test(location.search);
  var difficulty = ['BEGINNER', 'NORMAL', 'REALISTIC', 'FULL'].indexOf(settings.difficulty) >= 0
    ? settings.difficulty : 'NORMAL'; /* L cycles */
  if (settings.bigHud) document.body.classList.add('big-hud');
  var prevY = 0, vspeedFpm = 0, atcTimer = 0;
  var plane = SD.buildAircraft();
  scene.add(plane);
  var cockpit = SD.buildCockpit();
  cockpit.visible = false;
  scene.add(cockpit);

  /* ---------- state ---------- */
  var START = { x: SD.RUNWAY.x - 256, z: SD.RUNWAY.z };
  var state;
  function resetState() {
    state = {
      pos: new THREE.Vector3(START.x, SD.RUNWAY.h + 6.4, START.z),
      yaw: -Math.PI / 2, pitch: 0, bank: 0,
      speed: 0, throttle: 0, fuel: 100, hull: 100,
      score: 0, combo: 0, comboTimer: 0, ring: 0,
      money: (function () { try { return JSON.parse(localStorage.getItem('sable-dawn-save') || '{}').money || 0; } catch (e) { return 0; } })(),
      mission: null, missionSeq: 0,
      airborne: false, finished: false, crashed: false,
      time: 0, wind: new THREE.Vector3(), gust: 0
    };
    world.setRingState(0);
  }
  resetState();
  var camMode = 0; /* 0 chase, 1 cockpit, 2 side */
  var running = shotPose > 0;
  var paused = false; /* v13: Enter/Esc, touch PAUSE, auto on tab hide */
  var keys = {};

  /* ---------- HUD ---------- */
  var el = {};
  ['missionText', 'ringDots', 'score', 'combo', 'clock', 'alt', 'speed', 'heading',
   'ringDist', 'compassStrip', 'fuelFill', 'hullFill', 'thrFill', 'fuelVal',
   'hullVal', 'thrVal', 'banner', 'warn', 'ringArrow', 'overlay', 'vspeed', 'gps',
   'phase', 'atc', 'minimap', 'bigmap', 'bigmapCanvas', 'pauseCard'].forEach(function (id) {
    el[id] = document.getElementById(id);
  });
  var strip = '';
  for (var ci = 0; ci < 3; ci++) strip += 'N · · · NE · · · E · · · SE · · · S · · · SW · · · W · · · NW · · · ';
  el.compassStrip.textContent = strip;
  var bannerTimer = 0;
  var touchUI = window.matchMedia && window.matchMedia('(pointer:coarse)').matches;
  var restartHint = touchUI ? 'TAP RST TO FLY AGAIN' : 'PRESS R TO FLY AGAIN';
  /* minor = settings feedback (camera/time/flaps...): smaller, shorter.
     Major banners are for events the pilot must not miss. */
  function banner(main, sub, minor) {
    el.banner.innerHTML = main + (sub ? '<small>' + sub + '</small>' : '');
    el.banner.className = minor ? 'minor' : '';
    el.banner.style.opacity = 1;
    bannerTimer = minor ? 1.1 : 2.6;
  }
  /* contextual HUD timers (seconds on state.time) */
  var helpUntil = 0, atcUntil = 0;
  function showHelp(sec) {
    document.body.classList.remove('help-hidden');
    helpUntil = state.time + sec;
  }
  function showATC(sec) {
    document.body.classList.add('atc-show');
    atcUntil = state.time + sec;
  }
  function missionText() {
    if (state.mission) {
      var m = state.mission;
      return m.type + ' · ' + m.from.code + ' → ' + m.to.code + ' · ' +
        Math.round(m.dist) + ' m · pay $' + m.pay + ' · fuel ~' + m.fuelEst + '% · ' +
        Math.max(0, Math.round(m.deadline)) + 's · ' + (m.picked ? 'DELIVER: land at ' + m.to.name : 'PICKUP: land at ' + m.from.name) +
        ' · $' + state.money;
    }
    if (state.finished) return 'Mail delivered. Press 1-4 for a delivery mission.';
    if (state.ring < SD.RING_SPOTS.length) {
      return 'Ring ' + (state.ring + 1) + ' of 6 — ' + SD.RING_SPOTS[state.ring].label +
        '. Follow the golden arrow.';
    }
    return 'All rings threaded. Land on the strip by the lighthouse, gentle and aligned.';
  }
  function updateHUD() {
    var headingDeg = ((-state.yaw * 180 / Math.PI) % 360 + 360) % 360;
    var aglNow = Math.max(0, Math.round((state.pos.y - Math.max(SD.heightAt(state.pos.x, state.pos.z), 0)) * 3.28));
    el.alt.textContent = window.innerWidth < 760
      ? aglNow + ' ft AGL'
      : Math.max(0, Math.round((state.pos.y - 6) * 3.28)) + ' ft · AGL ' + aglNow + ' ft';
    el.speed.textContent = Math.round(state.speed) + ' kt';
    el.heading.textContent = ('00' + Math.round(headingDeg)).slice(-3) + '°';
    el.score.textContent = state.score.toLocaleString('en-US');
    el.combo.textContent = state.combo > 1 ? 'COMBO ×' + state.combo : '';
    var mins = 340 + state.time * 0.55;
    el.clock.textContent = 'Dawn ' + ('0' + Math.floor(mins / 60)).slice(-2) + ':' +
      ('0' + Math.floor(mins % 60)).slice(-2);
    el.missionText.textContent = missionText();
    var dots = '';
    for (var i = 0; i < 6; i++) dots += (i < state.ring ? '● ' : i === state.ring ? '◎ ' : '○ ');
    el.ringDots.textContent = dots.trim();
    el.fuelFill.style.width = state.fuel + '%';
    el.hullFill.style.width = state.hull + '%';
    el.thrFill.style.width = (state.throttle * 100) + '%';
    document.body.classList.toggle('hull-damaged', state.hull < 99.5);
    el.fuelVal.textContent = Math.round(state.fuel) + '%';
    el.hullVal.textContent = Math.round(state.hull) + '%';
    el.thrVal.textContent = Math.round(state.throttle * 100) + '%';
    el.compassStrip.style.transform = 'translateX(calc(-50% + ' + (-headingDeg * 2.35) + 'px))';
    if (state.ring < SD.RING_SPOTS.length) {
      var spot = SD.RING_SPOTS[state.ring];
      var dx = spot.x - state.pos.x, dy = spot.y - state.pos.y, dz = spot.z - state.pos.z;
      el.ringDist.textContent = Math.round(Math.sqrt(dx * dx + dy * dy + dz * dz)) + ' m';
      var bearing = Math.atan2(-dx, -dz);
      var rel = bearing - state.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      el.ringArrow.style.transform = 'rotate(' + (-rel * 180 / Math.PI) + 'deg)';
      el.ringArrow.style.opacity = 1;
    } else {
      var rx = SD.RUNWAY.x - state.pos.x, rz = SD.RUNWAY.z - state.pos.z;
      el.ringDist.textContent = Math.round(Math.sqrt(rx * rx + rz * rz)) + ' m';
      var rb = Math.atan2(-rx, -rz);
      var rrel = rb - state.yaw;
      while (rrel > Math.PI) rrel -= Math.PI * 2;
      while (rrel < -Math.PI) rrel += Math.PI * 2;
      el.ringArrow.style.transform = 'rotate(' + (-rrel * 180 / Math.PI) + 'deg)';
      el.ringArrow.style.opacity = state.finished ? 0 : 1;
    }
    var terrainFt = Math.max(0, Math.round(SD.heightAt(state.pos.x, state.pos.z) * 3.28));
    var aglFt = Math.max(0, Math.round((state.pos.y - Math.max(SD.heightAt(state.pos.x, state.pos.z), 0)) * 3.28));
    el.vspeed.textContent = (vspeedFpm > 0 ? '+' : '') + Math.round(vspeedFpm) + ' fpm · ' + terrainFt + ' ft';
    var lat = (-6.2 - state.pos.z / 20000).toFixed(3), lon = (106.8 + state.pos.x / 20000).toFixed(3);
    el.gps.textContent = lat + ', ' + lon + ' · ' + Math.round(Math.hypot(state.wind.x, state.wind.z) * 1.94) + ' kt';
    var phase = !engineOn ? 'SHUTDOWN' : !state.airborne
      ? (state.speed > 8 ? 'TAXI / TAKEOFF ROLL' : 'PARKED')
      : state.ring >= 6 ? 'APPROACH · ILS' : vspeedFpm > 180 ? 'CLIMB' : vspeedFpm < -180 ? 'DESCENT' : 'CRUISE';
    el.phase.textContent = phase + ' · F' + flaps + ' G' + (gearDown ? '▼' : '▲') + (autopilot ? ' AP' : '');
    el.clock.textContent = weather.label() + ' · ' + el.clock.textContent;
    var stalling = state.airborne && state.speed < 36 - flaps * 5 && !state.finished;
    el.warn.textContent = state.fuel <= 0 ? 'FUEL EMPTY' : state.fuel < 18 ? 'LOW FUEL' :
      stalling ? 'STALL' : state.speed > 165 ? 'OVERSPEED' :
      state.airborne && (function () { /* obstacle roof near/ahead, any town/port/airfield */
        var f = forward();
        var ahead = obTopNear(state.pos.x + f.x * 130, state.pos.z + f.z * 130);
        var here = obTopNear(state.pos.x, state.pos.z);
        var top = Math.max(ahead, here);
        return top > state.pos.y - 28 && top - Math.max(SD.heightAt(state.pos.x, state.pos.z), 0) > 14;
      })() ? 'BUILDINGS — CLIMB' :
      state.airborne && aglFt < 140 && state.ring < 6 ? 'TERRAIN' :
      state.airborne && !gearDown && aglFt < 420 && state.ring >= 6 ? 'GEAR UP' :
      state.hull < 32 ? 'HULL CRITICAL' : '';
    el.warn.style.opacity = el.warn.textContent ? 1 : 0;
    drawMap(el.minimap, false);
  }
  /* minimap terrain: sampled once from the real heightfield (the old
     green disc told the pilot nothing about coast, peaks or lake) */
  var mapTerrainCanvas = null;
  var MAP_EXTENT = 9200; /* island fills the map; WORLD_EXTENT left it a blob */
  function mapTerrain() {
    if (mapTerrainCanvas) return mapTerrainCanvas;
    var N = 110, cv = document.createElement('canvas');
    cv.width = N; cv.height = N;
    var x = cv.getContext('2d'), img = x.createImageData(N, N);
    var hs = [];
    for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
      hs.push(SD.heightAt((i / (N - 1) - 0.5) * MAP_EXTENT,
                          (j / (N - 1) - 0.5) * MAP_EXTENT));
    }
    function col(h) {
      return h < -8 ? [18, 60, 92] : h < 0.4 ? [29, 90, 122] : h < 3 ? [216, 192, 150]
        : h < 45 ? [74, 122, 72] : h < 110 ? [56, 96, 60] : h < 195 ? [128, 116, 92]
        : h < 265 ? [150, 146, 138] : [232, 228, 218];
    }
    for (var k = 0; k < N * N; k++) {
      var c = col(hs[k]), shade = 1 + Math.max(-0.22, Math.min(0.22,
        ((hs[k + 1] !== undefined ? hs[k + 1] : hs[k]) - hs[k]) * 0.012));
      img.data[k * 4] = c[0] * shade; img.data[k * 4 + 1] = c[1] * shade;
      img.data[k * 4 + 2] = c[2] * shade; img.data[k * 4 + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    mapTerrainCanvas = cv;
    return cv;
  }
  function drawMap(cv, big) {
    if (!cv || !cv.getContext) return;
    var x = cv.getContext('2d'), W = cv.width, Hh = cv.height;
    x.fillStyle = '#16405e'; x.fillRect(0, 0, W, Hh);
    x.drawImage(mapTerrain(), 0, 0, W, Hh);
    x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 1;
    for (var gi = 1; gi < 6; gi++) {
      x.beginPath(); x.moveTo(W * gi / 6, 0); x.lineTo(W * gi / 6, Hh); x.stroke();
      x.beginPath(); x.moveTo(0, Hh * gi / 6); x.lineTo(W, Hh * gi / 6); x.stroke();
    }
    function px(wx) { return (wx / MAP_EXTENT + 0.5) * W; }
    function pz(wz) { return (wz / MAP_EXTENT + 0.5) * Hh; }
    /* zone markers so the separated districts read on the map */
    [[330, 330, '#ffd98a'], [690, 640, '#ff9a5e'], [-140, 724, '#ffe9b0'],
     [0, 95, '#cfe8a8'], [-306, 128, '#e8d8b0'], [560, -520, '#ff7a4a']].forEach(function (zn) {
      var zp = SD.mapPoint(zn[0], zn[1]);
      x.fillStyle = zn[2];
      x.beginPath(); x.arc(px(zp[0]), pz(zp[1]), big ? 7 : 2.8, 0, 7); x.fill();
    });
    x.strokeStyle = '#ffd98a'; x.lineWidth = big ? 3 : 1.6;
    x.beginPath();
    SD.RING_SPOTS.forEach(function (s, i) {
      if (i === 0) x.moveTo(px(s.x), pz(s.z)); else x.lineTo(px(s.x), pz(s.z));
    });
    x.lineTo(px(SD.RUNWAY.x), pz(SD.RUNWAY.z)); x.stroke();
    SD.RING_SPOTS.forEach(function (s, i) {
      x.fillStyle = i === state.ring ? '#ffb83e' : '#ffe2a0';
      x.beginPath(); x.arc(px(s.x), pz(s.z), big ? 8 : 3.4, 0, 7); x.fill();
    });
    x.fillStyle = '#fff';
    x.fillRect(px(SD.RUNWAY.x) - (big ? 26 : 9), pz(SD.RUNWAY.z) - 2, big ? 52 : 18, big ? 6 : 3.4);
    x.fillStyle = '#ffd98a';
    var cityDot = SD.mapPoint(330, 330);
    x.beginPath(); x.arc(px(cityDot[0]), pz(cityDot[1]), big ? 7 : 3, 0, 7); x.fill();
    /* v8 town + airfield names on the map */
    SD.TOWNS.forEach(function (t) {
      var tp = SD.mapPoint(t.x, t.z);
      x.fillStyle = '#ffe2a0';
      x.beginPath(); x.arc(px(tp[0]), pz(tp[1]), big ? 5 : 2.2, 0, 7); x.fill();
      if (big) {
        x.fillStyle = '#f2ecdc'; x.font = '600 15px system-ui';
        x.fillText(t.name, px(tp[0]) + 9, pz(tp[1]) + 5);
      }
    });
    SD.AIRFIELDS.forEach(function (a) {
      x.fillStyle = '#ffffff';
      x.fillRect(px(a.x) - (big ? 18 : 6), pz(a.z) - 2, big ? 36 : 12, big ? 5 : 3);
      if (big) {
        x.fillStyle = '#bfe3ff'; x.font = '700 14px system-ui';
        x.fillText('✈ ' + a.code, px(a.x) + 22, pz(a.z) + 5);
      }
    });
    x.save();
    x.translate(px(state.pos.x), pz(state.pos.z));
    x.rotate(-state.yaw);
    x.fillStyle = '#ff6b4a';
    x.beginPath(); x.moveTo(0, big ? -13 : -6); x.lineTo(big ? 8 : 4, big ? 10 : 5);
    x.lineTo(big ? -8 : -4, big ? 10 : 5); x.closePath(); x.fill();
    x.restore();
    if (big) {
      x.fillStyle = '#f2ecdc'; x.font = '600 21px system-ui';
      x.fillText('SABLE DAWN — WORLD MAP', 22, 34);
      x.font = '16px system-ui';
      x.fillText('✈ Sable Intl · Eastfield Regional · village strips   ◎ rings = mail route (20x map)', 22, Hh - 22);
      x.fillText('Lakeview · Kestrel Vale · Westmere · Northwatch · Southgarden · Eastfield · East Port', 22, 60);
    }
  }
  var ATC_LINES = [
    'ATC: Sable Dawn, wind calm, cleared takeoff runway east.',
    'ATC: Traffic in the circuit, one AI on downwind.',
    'ATC: Weather update — check T/Y, storm cell offshore.',
    'ATC: Cleared approach, ILS glideslope alive, gear check.',
    'ATC: Departures: SD101 06:10 · SD204 07:25 · Ferry flight 08:00.',
    'ATC: Port crane active, ships in the strait, keep clear.'
  ];

  /* ---------- procedural audio ---------- */
  var audio = { ctx: null };
  function initAudio() {
    if (audio.ctx) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = audio.ctx = new AC();
      audio.master = ctx.createGain();
      audio.master.gain.value = muted ? 0 : 0.5;
      audio.master.connect(ctx.destination);
      audio.engine = ctx.createOscillator();
      audio.engine.type = 'sawtooth';
      audio.engine.frequency.value = 62;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 420;
      audio.engineGain = ctx.createGain();
      audio.engineGain.gain.value = 0;
      audio.engine.connect(lp); lp.connect(audio.engineGain); audio.engineGain.connect(audio.master);
      audio.engine.start();
      var buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      audio.wind = ctx.createBufferSource();
      audio.wind.buffer = buf; audio.wind.loop = true;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
      audio.windGain = ctx.createGain();
      audio.windGain.gain.value = 0;
      audio.wind.connect(bp); bp.connect(audio.windGain); audio.windGain.connect(audio.master);
      audio.wind.start();
    } catch (e) { audio.ctx = null; }
  }
  function tone(freq, dur, type, vol, slideTo) {
    if (!audio.ctx) return;
    var ctx = audio.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(audio.master);
    o.start(); o.stop(ctx.currentTime + dur);
  }
  function chime(clean) {
    tone(clean ? 1180 : 880, 0.5, 'sine', 0.22);
    setTimeout(function () { tone(clean ? 1760 : 1174, 0.65, 'sine', 0.18); }, 110);
  }

  /* ---------- pause / restart (v13) ---------- */
  function setPaused(on) {
    if (!running || paused === on || shotPose > 0) return; /* shot poses never pause */
    paused = on;
    keys = {}; /* no stuck throttle/bank across a pause */
    el.pauseCard.style.display = on ? 'flex' : 'none';
    if (on) tone(660, 0.12, 'sine', 0.08);
    else { clock.getDelta(); tone(880, 0.12, 'sine', 0.08); }
  }
  function restartRun() {
    resetState();
    flaps = 0; gearDown = true; autopilot = false; camMode = 0;
    lastRingSide = null; keys = {};
    paused = false; el.pauseCard.style.display = 'none';
    running = true; el.overlay.style.display = 'none';
    banner('MAIL RUN', 'SIX RINGS · THEN HOME'); showHelp(8); showATC(7);
  }
  document.getElementById('resumeBtn').addEventListener('click', function () { setPaused(false); });
  document.getElementById('restartBtn').addEventListener('click', restartRun);
  /* leaving the tab mid-flight must not crash the mail run */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) setPaused(true);
  });
  window.addEventListener('blur', function () { setPaused(true); });

  /* ---------- input ---------- */
  window.addEventListener('keydown', function (e) {
    keys[e.code] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    if (e.repeat) return; /* holding C/F/G/H... toggles once, not 30x/s */
    if ((e.code === 'Enter' || e.code === 'Escape') && running) { setPaused(!paused); return; }
    if (paused && ['KeyR', 'KeyN', 'KeyH'].indexOf(e.code) < 0) { keys[e.code] = false; return; }
    if (e.code === 'KeyC' && running) {
      camMode = (camMode + 1) % 3;
      banner(['CHASE CAMERA', 'COCKPIT', 'SIDE CAMERA'][camMode], '', true);
      bannerTimer = 1.1;
    }
    if (e.code === 'KeyR') restartRun();
    if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code) >= 0) {
      newMission(parseInt(e.code.slice(5), 10) - 1);
    }
    if (e.code === 'KeyT') { banner('TIME', weather.cycleTime().toUpperCase(), true); bannerTimer = 1.2; }
    if (e.code === 'KeyY') { banner('WEATHER', weather.cycleWeather().toUpperCase(), true); bannerTimer = 1.2; }
    if (e.code === 'KeyP') {
      autopilot = !autopilot;
      banner(autopilot ? 'AUTOPILOT ON' : 'AUTOPILOT OFF', autopilot ? 'ALT + HEADING TO NEXT RING' : '', true);
      bannerTimer = 1.4;
    }
    if (e.code === 'KeyF') { flaps = (flaps + 1) % 3; banner('FLAPS', ['UP', 'TAKEOFF', 'LANDING'][flaps], true); bannerTimer = 1; }
    if (e.code === 'KeyG') { gearDown = !gearDown; banner('GEAR', gearDown ? 'DOWN · THREE GREEN' : 'UP', true); bannerTimer = 1; }
    if (e.code === 'KeyI') { engineOn = !engineOn; banner('ENGINE', engineOn ? 'STARTED · RPM RISING' : 'SHUTDOWN', true); bannerTimer = 1.2; }
    if (e.code === 'KeyN') {
      muted = !muted;
      if (audio.master) audio.master.gain.value = muted ? 0 : 0.5;
      banner('SOUND', muted ? 'MUTED' : 'ON', true); bannerTimer = 0.9; saveSettings();
    }
    if (e.code === 'KeyM') {
      var show = el.bigmap.style.display !== 'flex';
      el.bigmap.style.display = show ? 'flex' : 'none';
      if (show) drawMap(el.bigmapCanvas, true);
    }
    if (e.code === 'KeyV') { camMode = (camMode + 1) % 5; banner(['CHASE', 'COCKPIT', 'SIDE', 'WING', 'TOWER'][camMode] + ' CAMERA', '', true); bannerTimer = 1; }
    if (e.code === 'KeyH') {
      var full = document.body.classList.toggle('big-hud');
      banner(full ? 'FULL HUD' : 'MINIMAL HUD', full ? 'ALL INSTRUMENTS' : 'H FOR FULL HUD', true);
      showHelp(6); saveSettings();
    }
    if (e.code === 'KeyL') {
      var modes = ['BEGINNER', 'NORMAL', 'REALISTIC', 'FULL'];
      difficulty = modes[(modes.indexOf(difficulty) + 1) % modes.length];
      banner('DIFFICULTY', difficulty + (difficulty === 'BEGINNER' ? ' · ASSISTED + UNLIMITED FUEL' : ''), true);
      bannerTimer = 1.4; saveSettings();
    }
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  document.getElementById('startBtn').addEventListener('click', function () {
    initAudio();
    if (audio.ctx && audio.ctx.resume) audio.ctx.resume();
    el.overlay.style.display = 'none';
    running = true; paused = false; el.pauseCard.style.display = 'none';
    banner('MAIL RUN', 'SIX RINGS · THEN HOME');
    showHelp(12); showATC(7);
  });
  /* touch controls drive the same key state as the keyboard */
  var jobCycle = 0;
  document.querySelectorAll('#touch button').forEach(function (btn) {
    var hold = btn.getAttribute('data-key'), tap = btn.getAttribute('data-tap');
    var active = {}; /* pointerId -> true, so two thumbs never fight */
    function down(e) {
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch (err) {}
      active[e.pointerId] = true;
      btn.classList.add('on');
      if (!running && !document.getElementById('startBtn').disabled) document.getElementById('startBtn').click();
      if (hold) keys[hold] = true;
      if (tap === 'JOB') { /* cycle PACKAGE/PASSENGER/MEDICINE/CARGO */
        window.dispatchEvent(new KeyboardEvent('keydown',
          { code: 'Digit' + (jobCycle % 4 + 1) }));
        jobCycle++;
      } else if (tap) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: tap }));
      }
    }
    function up(e) {
      e.preventDefault();
      delete active[e.pointerId];
      if (!Object.keys(active).length) {
        btn.classList.remove('on');
        if (hold) keys[hold] = false;
      }
    }
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  });
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ---------- v8 delivery missions ---------- */
  var MISSION_TYPES = [
    { name: 'PACKAGE', rate: 0.045, time: 1.0 },
    { name: 'PASSENGER', rate: 0.075, time: 0.82 },
    { name: 'MEDICINE', rate: 0.11, time: 0.62 },
    { name: 'CARGO', rate: 0.06, time: 1.18 }
  ];
  function nearestAirfield() {
    var best = SD.AIRFIELDS[0], bd = 1e18;
    SD.AIRFIELDS.forEach(function (a) {
      var d = Math.hypot(state.pos.x - a.x, state.pos.z - a.z);
      if (d < bd) { bd = d; best = a; }
    });
    return best;
  }
  function newMission(typeIdx) {
    var type = MISSION_TYPES[typeIdx] || MISSION_TYPES[0];
    var from = nearestAirfield();
    state.missionSeq++;
    var to = SD.AIRFIELDS[(SD.AIRFIELDS.indexOf(from) + 1 + (state.missionSeq % (SD.AIRFIELDS.length - 1))) % SD.AIRFIELDS.length];
    var dist = Math.hypot(to.x - from.x, to.z - from.z);
    state.mission = {
      type: type.name, from: from, to: to, dist: dist,
      pay: Math.round(120 + dist * type.rate),
      fuelEst: Math.min(92, Math.round(8 + dist / 95)),
      deadline: (dist / 52 + 110) * type.time,
      picked: airfieldAt() === from && state.speed < 14,
      active: true
    };
    chime(true); banner(type.name + ' MISSION', from.code + ' → ' + to.code + ' · $' + state.mission.pay +
      ' · ' + Math.round(state.mission.deadline) + 's');
    bannerTimer = 2.6;
    return state.mission;
  }
  function airfieldAt() {
    for (var i = 0; i < SD.AIRFIELDS.length; i++) {
      var a = SD.AIRFIELDS[i];
      var dx = state.pos.x - a.x, dz = state.pos.z - a.z;
      var cos = a.axisX, sin = a.axisZ; /* world axis, matches the mesh */
      var along = dx * cos + dz * sin, cross = -dx * sin + dz * cos;
      if (Math.abs(along) < a.len / 2 && Math.abs(cross) < a.wid / 2 + 8 &&
          Math.abs(state.pos.y - (a.h + 6.4)) < 26) return a;
    }
    return null;
  }
  function missionTouchdown(a) {
    var m = state.mission;
    if (!m || state.speed > 14) return;
    if (!m.picked && a === m.from) {
      m.picked = true;
      banner(m.type + ' LOADED', 'DELIVER TO ' + m.to.name.toUpperCase());
      bannerTimer = 2.2;
    } else if (m.picked && a === m.to) {
      var bonus = Math.max(0, Math.round(m.deadline * 0.8));
      state.money += m.pay + bonus;
      try { localStorage.setItem('sable-dawn-save', JSON.stringify({ money: state.money, score: state.score, savedAt: Date.now() })); } catch (e) {}
      state.score += m.pay + bonus;
      banner(m.type + ' DELIVERED', '+$' + (m.pay + bonus) + ' · BALANCE $' + state.money + ' · 1-4 NEXT');
      bannerTimer = 3;
      chime(true);
      state.mission = null;
    }
  }

  /* ---------- flight model ---------- */
  function forward() {
    return new THREE.Vector3(
      -Math.sin(state.yaw) * Math.cos(state.pitch),
      Math.sin(state.pitch),
      -Math.cos(state.yaw) * Math.cos(state.pitch));
  }
  function addScore(base, label) {
    state.combo = state.comboTimer > 0 ? state.combo + 1 : 1;
    state.comboTimer = 14;
    var pts = base * Math.max(1, state.combo);
    state.score += pts;
    banner(label, '+' + pts + (state.combo > 1 ? ' · COMBO ×' + state.combo : ''));
  }
  function damage(amount, why) {
    state.hull = Math.max(0, state.hull - amount);
    state.combo = 0; state.comboTimer = 0;
    tone(90, 0.4, 'square', 0.25, 45);
    if (state.hull <= 0 && !state.crashed) {
      state.crashed = true;
      banner('DOWN IN THE SABLE SEA', restartHint);
    } else if (why) banner(why, 'HULL ' + Math.round(state.hull) + '%');
  }

  var lastRingSide = null;
  var buildingHitCd = 0; /* v12 obstacle impact cooldown */
  function stepFlight(dt) {
    var boost = (keys.ShiftLeft || keys.ShiftRight) && state.fuel > 0;
    if (keys.KeyW) state.throttle = Math.min(1, state.throttle + dt * 0.55);
    if (keys.KeyS) state.throttle = Math.max(0, state.throttle - dt * 0.7);
    if (state.fuel <= 0) state.throttle = Math.max(0, state.throttle - dt * 0.4);

    var bankTarget = 0;
    if (keys.ArrowLeft || keys.KeyA) bankTarget = -0.85;
    if (keys.ArrowRight || keys.KeyD) bankTarget = 0.85;
    var pitchTarget = 0;
    if (keys.ArrowUp) pitchTarget = 0.34;
    if (keys.ArrowDown) pitchTarget = -0.38;
    if (autopilot && state.airborne) {
      var tgt = state.ring < SD.RING_SPOTS.length
        ? SD.RING_SPOTS[state.ring] : { x: SD.RUNWAY.x, y: 90, z: SD.RUNWAY.z };
      var wantYaw = Math.atan2(-(tgt.x - state.pos.x), -(tgt.z - state.pos.z));
      var dyaw = wantYaw - state.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      bankTarget = Math.max(-0.55, Math.min(0.55, -dyaw * 0.9));
      pitchTarget = Math.max(-0.22, Math.min(0.26, (tgt.y - state.pos.y) * 0.004));
      state.throttle += ((state.speed < 96 ? 0.82 : 0.58) - state.throttle) * dt * 0.8;
    }
    state.bank += (bankTarget - state.bank) * Math.min(1, dt * 3.2);
    state.pitch += (pitchTarget - state.pitch) * Math.min(1, dt * 2.4);
    if (keys.KeyQ) state.yaw += dt * 0.34; /* rudder */
    if (keys.KeyE) state.yaw -= dt * 0.34;
    if (!engineOn) state.throttle = Math.max(0, state.throttle - dt * 0.9);

    /* thrust vs drag (gear/flaps/spoiler) vs gravity along the flight path */
    var drag = (gearDown ? 7 : 0) + flaps * 5 + (keys.KeyB ? 22 : 0);
    var targetSpeed = 24 + state.throttle * 126 + (boost ? 34 : 0) - drag; /* v8 cruise for 20x map */
    targetSpeed -= Math.sin(state.pitch) * 34;
    state.speed += (targetSpeed - state.speed) * Math.min(1, dt * 0.55);
    if (keys.KeyB && !state.airborne) state.speed = Math.max(0, state.speed - dt * 30); /* brake/reverse */
    state.speed = Math.max(0, state.speed);
    if (state.speed > 165) damage(dt * 2.2, 'OVERSPEED');

    var stallSpeed = 36 - flaps * 5 + (weather.state.weather === 'snow' ? 5 : 0); /* icing raises it */
    var stalling = state.airborne && state.speed < stallSpeed;
    if (stalling) state.pitch -= dt * 0.55;
    state.pitch = Math.max(-0.72, Math.min(0.62, state.pitch));

    var turnRate = state.bank * 0.62 * Math.min(1, state.speed / 62);
    state.yaw -= turnRate * dt;

    /* crosswind + turbulence: stronger over peaks, coast and in storms */
    state.gust = Math.sin(state.time * 0.5) * 0.5 + Math.sin(state.time * 1.37 + 2) * 0.5;
    var gustAmt = (state.pos.y > 150 ? 5.5 : 2.2) * (1 + weather.state.gust * 2.4);
    state.wind.copy(weather.state.wind);
    state.wind.x += state.gust * gustAmt;
    state.wind.y = Math.sin(state.time * 2.1) * (0.7 + weather.state.gust * 2.6);
    if (state.airborne && weather.state.gust > 0.4) {
      state.bank += Math.sin(state.time * 3.1) * dt * weather.state.gust * 0.35;
      state.pitch += Math.cos(state.time * 2.6) * dt * weather.state.gust * 0.2;
    }

    var fwd = forward();
    var ms = state.speed * 0.514;
    if (!state.airborne) {
      /* ground roll: stay level, steer with bank/rudder keys, and
         only lift off with speed + a pitch input (or very fast) */
      state.pitch += (0 - state.pitch) * Math.min(1, dt * 3);
      state.bank += (0 - state.bank) * Math.min(1, dt * 3);
      var steer = (keys.ArrowLeft || keys.KeyA || keys.KeyQ ? 1 : 0) -
                  (keys.ArrowRight || keys.KeyD || keys.KeyE ? 1 : 0);
      if (state.speed > 3) state.yaw += steer * dt * Math.min(0.55, 14 / state.speed);
      fwd = forward();
    }
    var prevPos = state.pos.clone();
    state.pos.addScaledVector(fwd, ms * dt);
    if (state.airborne) state.pos.addScaledVector(state.wind, dt);
    if (!state.airborne && state.speed > 44 && state.throttle > 0.35 &&
        (pitchTarget > 0.05 || state.speed > 64)) {
      state.airborne = true;
      state.pitch = Math.max(state.pitch, 0.09);
      banner('AIRBORNE', state.ring < SD.RING_SPOTS.length
        ? 'RING ' + (state.ring + 1) + ' — ' + SD.RING_SPOTS[state.ring].label
        : 'BRING HER HOME');
    }
    if (state.airborne && state.speed < 40) state.pos.y -= dt * (40 - state.speed) * 0.22;

    /* fuel: consumption by throttle; BEGINNER is unlimited */
    if (state.throttle > 0.02 && difficulty !== 'BEGINNER') {
      var burn = difficulty === 'FULL' ? 1.35 : difficulty === 'REALISTIC' ? 1.15 : 1;
      state.fuel = Math.max(0, state.fuel - dt * burn * 0.40 * (0.32 + state.throttle * 0.85 + (boost ? 1.5 : 0)));
    }
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 0;
    }
    if (state.mission) {
      state.mission.deadline -= dt;
      if (state.mission.deadline <= 0) {
        banner(state.mission.type + ' EXPIRED', touchUI ? 'TAP JOB FOR A NEW MISSION' : 'PRESS 1-4 FOR A NEW MISSION');
        bannerTimer = 2.4;
        state.mission = null;
      }
    }
    /* zone weather turbulence on the aircraft */
    if (state.airborne && weather.state.zoneGust > 0.25) {
      state.bank += Math.sin(state.time * 3.7) * dt * weather.state.zoneGust * 0.22;
      state.pitch += Math.cos(state.time * 3.1) * dt * weather.state.zoneGust * 0.13;
    }

    /* building / tower / crane / tree / deck collision (v12): the
       fuselage centre may not enter a solid obstacle column, nor a
       thin deck's height band. Legal landing/taxi on a strip is
       exempt; under-bridge flight stays legal (thin band only). */
    if (buildingHitCd > 0) buildingHitCd -= dt;
    if (!state.crashed && buildingHitCd <= 0 && (state.airborne || state.speed > 14)) {
      var ob = obCell(state.pos.x, state.pos.z);
      if (ob) {
        var obTerrain = Math.max(SD.heightAt(state.pos.x, state.pos.z), 0);
        var stripNow = airfieldAt();
        var legalStrip = stripNow && Math.abs(state.pos.y - (stripNow.h + 6.4)) < 10;
        var solid = ob.base <= ob.top - 12;
        var hit = !legalStrip && ob.top - obTerrain > 14 &&
          state.pos.y < ob.top + 3 &&
          (solid ? state.pos.y > ob.base - 3
                 : state.pos.y > ob.base - 3 && state.pos.y < ob.top + 3 && ob.top - obTerrain > 10);
        if (hit) {
          var roofHit = prevPos.y >= ob.top + 3;
          damage(state.speed > 120 ? 58 : 34, roofHit ? 'ROOF IMPACT' : 'BUILDING IMPACT');
          buildingHitCd = 1.2;
          if (roofHit) {
            state.pos.y = ob.top + 9;
            state.pitch = Math.max(state.pitch, 0.14);
          } else {
            state.pos.copy(prevPos);
            state.pitch = Math.max(state.pitch, 0.1);
          }
          state.speed *= 0.45;
          bannerTimer = 2.2;
        }
      }
    }

    /* ground / water / landing */
    var field = airfieldAt();
    var groundY = field ? field.h + 6.4 : Math.max(SD.heightAt(state.pos.x, state.pos.z), 0) + 6.4;
    var onStrip = !!field;
    if (!state.airborne && state.pos.y > groundY && state.pos.y - groundY < 4) {
      state.pos.y = groundY; /* roll downhill glued to the surface */
    }
    if (state.pos.y <= groundY) {
      var sink = -Math.sin(state.pitch) * state.speed;
      var fwd2 = forward();
      var aligned = field ? Math.abs(fwd2.x * field.axisX + fwd2.z * field.axisZ) > 0.86 : false;
      if (onStrip && sink < 26 && state.speed < 86 && (aligned || !state.airborne) && Math.abs(state.bank) < 0.4) {
        /* Touchdown / ground roll. airborne MUST clear here and the
           throttle must stay under pilot control: the old code kept
           airborne=true and forced throttle down faster than W could
           raise it, trapping the plane on the strip forever. */
        var wasAirborne = state.airborne;
        state.airborne = false;
        state.pos.y = groundY;
        state.pitch *= 0.8; state.bank *= 0.8;
        if (keys.KeyB) state.speed = Math.max(0, state.speed - dt * 42);
        else if (state.throttle < 0.42) state.speed = Math.max(0, state.speed - dt * 17);
        if (wasAirborne && state.speed >= 14) banner('TOUCHDOWN', field.name.toUpperCase() + ' · B BRAKE · W TO GO AGAIN');
        missionTouchdown(field);
        if (field === SD.AIRFIELDS[0] && state.ring >= SD.RING_SPOTS.length && !state.finished && state.speed < 14) {
          state.finished = true;
          var bonus = Math.round(state.fuel * 4 + state.hull * 3);
          state.score += bonus;
          banner('MAIL DELIVERED', 'FUEL + HULL BONUS +' + bonus + ' · ' + restartHint);
          chime(true);
        } else if (state.speed < 6) {
          state.fuel = Math.min(100, state.fuel + dt * 14);
          if (state.fuel > 98) banner('REFUELLED', 'THROTTLE UP AND GO');
        }
      } else if (state.airborne || state.speed > 30) {
        if (sink > 42 || Math.abs(state.bank) > 0.75) {
          damage(38, 'HARD IMPACT');
          state.pos.y = groundY + 9;
          state.pitch = Math.abs(state.pitch) * 0.4;
          state.speed *= 0.62;
        } else {
          state.pos.y = groundY;
          state.speed = Math.max(0, state.speed - dt * 40);
          if (state.speed > 52) damage(dt * 7, '');
          if (state.speed < 44) state.airborne = false; /* settled, can throttle out */
        }
      } else {
        state.pos.y = groundY;
        if (state.speed < 44) state.airborne = false;
      }
    }
    if (state.pos.y > 1180) state.pos.y = 1180;
    var rr = Math.sqrt(state.pos.x * state.pos.x + state.pos.z * state.pos.z);
    if (rr > 9400) {
      state.pos.x *= 9400 / rr; state.pos.z *= 9400 / rr;
      banner('TURN BACK', 'THE MAIL ROUTE IS OVER THE ISLAND');
      bannerTimer = 1.4;
    }

    /* ring threading: plane-crossing test through the ring disc */
    if (state.ring < SD.RING_SPOTS.length && !state.crashed) {
      var spot = SD.RING_SPOTS[state.ring];
      var centre = new THREE.Vector3(spot.x, spot.y, spot.z);
      var ringObj = world.rings[state.ring];
      var normal = new THREE.Vector3(0, 0, 1).applyQuaternion(ringObj.quaternion);
      var rel = state.pos.clone().sub(centre);
      var side = Math.sign(rel.dot(normal)) || 1;
      var dist = rel.length();
      if (lastRingSide !== null && side !== lastRingSide && dist < 30) {
        var lateral = rel.clone().addScaledVector(normal, -rel.dot(normal)).length();
        if (lateral < 24) {
          var clean = lateral < 10.5;
          addScore(clean ? 420 : 260, clean ? 'PERFECT RING' : 'RING THREADED');
          chime(clean);
          state.ring++;
          world.setRingState(state.ring);
          lastRingSide = null;
          if (state.ring >= SD.RING_SPOTS.length) {
            setTimeout(function () { banner('ALL RINGS', 'BRING HER HOME TO THE STRIP'); }, 900);
          }
        } else if (lateral < 34) {
          banner('MISSED THE RING', 'CIRCLE BACK THROUGH THE GOLD');
          bannerTimer = 1.6;
          state.combo = 0;
        }
      } else if (dist > 46) {
        lastRingSide = side;
      } else if (lastRingSide === null) {
        lastRingSide = side;
      }
    }

    if (audio.ctx) {
      audio.engine.frequency.value = 54 + state.throttle * 88 + (boost ? 22 : 0);
      audio.engineGain.gain.value = running ? 0.028 + state.throttle * 0.075 : 0;
      audio.windGain.gain.value = Math.min(0.22, state.speed / 900 + weather.state.zoneGust * 0.07);
    }
  }

  /* ---------- cameras ---------- */
  var camPos = new THREE.Vector3(-300, 60, 640);
  function portraitPull() {
    var aspect = window.innerWidth / Math.max(1, window.innerHeight);
    return Math.max(1, Math.min(1.9, 1.15 / aspect));
  }
  function placePlane() {
    plane.position.copy(state.pos);
    plane.rotation.order = 'YXZ';
    plane.rotation.y = state.yaw;
    plane.rotation.x = state.pitch;
    plane.rotation.z = -state.bank;
  }
  function updateCamera(dt) {
    var fwd = forward();
    var up = new THREE.Vector3(0, 1, 0);
    cockpit.visible = camMode === 1;
    plane.visible = camMode !== 1;
    if (camMode === 1) {
      var eye = state.pos.clone().add(new THREE.Vector3(0, 3.1, 0));
      camera.position.copy(eye);
      camera.lookAt(eye.clone().add(fwd));
      camera.rotateZ(-state.bank * 0.92);
      cockpit.scale.setScalar(0.64);
      cockpit.position.copy(eye).y -= 0.55;
      cockpit.quaternion.copy(camera.quaternion);
      cockpit.update({
        speed: state.speed, alt: Math.max(0, (state.pos.y - 6) * 3.28),
        fuel: state.fuel, hull: state.hull, throttle: state.throttle,
        bank: state.bank, pitch: state.pitch, heading: -state.yaw
      });
      return;
    }
    var desired;
    if (camMode === 4) { /* tower camera */
      desired = new THREE.Vector3(450, SD.RUNWAY.h + 58, SD.RUNWAY.z - 90);
      desired.y = Math.max(desired.y, camFloorAt(desired.x, desired.z));
      camera.position.copy(desired);
      camera.lookAt(state.pos);
      return;
    }
    if (camMode === 3) { /* wing camera */
      var wingSide = new THREE.Vector3(fwd.z, 0, -fwd.x).normalize();
      desired = state.pos.clone().addScaledVector(wingSide, 26).add(new THREE.Vector3(0, 4, 0));
    } else if (camMode === 2) {
      var side = new THREE.Vector3(fwd.z, 0, -fwd.x).normalize();
      desired = state.pos.clone().addScaledVector(side, 52 * portraitPull()).add(new THREE.Vector3(0, 9, 0));
    } else {
      /* close chase: the big commuter fills the frame, ring stays ahead;
         portrait phones pull back or the wings leave the screen */
      var sideOff = new THREE.Vector3(fwd.z, 0, -fwd.x).normalize();
      desired = state.pos.clone().addScaledVector(fwd, -43 * portraitPull())
        .addScaledVector(sideOff, 7).add(new THREE.Vector3(0, 11, 0));
    }
    /* camera collision (v12, all areas): lift the desired point above
       its own terrain/obstacle floor, then pull it in toward the
       plane until the plane->camera segment (sampled ~9 m, was 4
       samples downtown-only) clears every roof/deck/canopy it
       crosses. Pull-in, not endpoint lift: lifting by (floor-y)/t
       explodes when the obstruction is near the plane and flung the
       camera 140 m over the roofs in testing. The near-plane third
       of the segment is exempt — the plane itself may legally be
       below a neighbouring roofline. */
    desired.y = Math.max(desired.y, camFloorAt(desired.x, desired.z));
    function segClear(cand) {
      var len = Math.hypot(cand.x - state.pos.x, cand.z - state.pos.z);
      var n = Math.max(4, Math.min(20, Math.ceil(len / 9)));
      for (var si = Math.ceil(n * 0.3); si <= n; si++) {
        var cs = si / n;
        var sx = state.pos.x + (cand.x - state.pos.x) * cs;
        var sz = state.pos.z + (cand.z - state.pos.z) * cs;
        var sy = state.pos.y + (cand.y - state.pos.y) * cs;
        if (sy < camFloorAt(sx, sz) - 4) return false;
      }
      return true;
    }
    if (!segClear(desired)) {
      var pulled = null;
      for (var pt = 0.9; pt >= 0.2; pt -= 0.1) {
        var cand = state.pos.clone().addScaledVector(
          desired.clone().sub(state.pos), pt);
        if (segClear(cand)) { pulled = cand; break; }
      }
      desired = pulled || state.pos.clone().addScaledVector(
        desired.clone().sub(state.pos), 0.2);
    }
    var k = shotPose > 0 ? 1 : Math.min(1, dt * 4.2);
    camPos.lerp(desired, k);
    var camMinY = camFloorAt(camPos.x, camPos.z);
    if (camPos.y < camMinY) camPos.y = camMinY;
    camera.position.copy(camPos);
    var look = state.pos.clone().addScaledVector(fwd, camMode === 2 ? 2 : 30);
    look.y += camMode === 2 ? 1 : 2.5;
    camera.lookAt(look);
    if (camMode === 0) camera.rotateZ(-state.bank * 0.32);
    void up;
  }

  /* ---------- deterministic screenshot poses ---------- */
  function poseShot(n) {
    el.overlay.style.display = 'none';
    running = true;
    state.time = 42;
    /* poses in DESIGN coords, mapped once; yaw aims at the target zone */
    function at(dx, dz, y, tx, tz) {
      var mp = SD.mapPoint(dx, dz), tp = SD.mapPoint(tx, tz);
      state.pos.set(mp[0], y, mp[1]);
      state.yaw = Math.atan2(-(tp[0] - mp[0]), -(tp[1] - mp[1]));
    }
    if (n === 1) { /* cover: big plane, city grid + arterials + airport */
      at(-260, 470, 235, 330, 360);
      state.pitch = -0.04; state.bank = 0.14;
      state.speed = 88; state.throttle = 0.78; state.ring = 0; state.score = 0;
      camMode = 0;
    } else if (n === 2) { /* cockpit over the town main street */
      at(-60, 430, 150, 220, 430);
      state.pitch = 0.08; state.bank = 0.14;
      state.speed = 92; state.throttle = 0.82; state.ring = 1; state.score = 840; state.combo = 2;
      camMode = 1;
    } else if (n === 3) { /* orbit cam, volcano + snow peaks */
      at(330, 180, 320, 560, -520);
      state.pitch = -0.04; state.bank = 0.5;
      state.speed = 96; state.throttle = 0.86; state.ring = 4; state.score = 2680; state.combo = 3;
      camMode = 2;
    } else if (n === 4) { /* final approach, runway dead ahead */
      state.pos.set(SD.RUNWAY.x - 620, 58, SD.RUNWAY.z);
      state.yaw = -Math.PI / 2; state.pitch = -0.055; state.bank = 0.03;
      state.speed = 68; state.throttle = 0.34; state.ring = 6; state.score = 4120;
      state.fuel = 46; state.hull = 88;
      camMode = 0;
    } else if (n === 5) { /* port + industry bay, separated from housing */
      at(500, 810, 200, 690, 675);
      state.pitch = -0.05; state.bank = 0.2;
      state.speed = 90; state.throttle = 0.8; state.ring = 5; state.score = 3560; state.combo = 4;
      state.fuel = 58;
      camMode = 0;
    } else if (n === 6) { /* cable bridge + rail corridor */
      at(620, 780, 195, 850, 590);
      state.pitch = -0.05; state.bank = 0.18;
      state.speed = 84; state.throttle = 0.7; state.ring = 0; state.score = 1200;
      camMode = 0;
    } else if (n === 7) { /* storm over the harbour */
      at(-430, 650, 160, -40, 500);
      state.pitch = 0.02; state.bank = -0.3;
      state.speed = 92; state.throttle = 0.86; state.ring = 0; state.score = 640;
      camMode = 0;
    } else if (n === 8) { /* volcano + snow peaks */
      at(300, -150, 360, 560, -520);
      state.pitch = 0.03; state.bank = 0.34;
      state.speed = 96; state.throttle = 0.88; state.ring = 4; state.score = 2680;
      camMode = 0;
    } else if (n === 9) { /* coastal stilt village + delta */
      at(-500, 830, 145, -710, 640);
      state.pitch = -0.04; state.bank = 0.2;
      state.speed = 82; state.throttle = 0.72; state.ring = 0; state.score = 480;
      camMode = 0;
    } else if (n === 10) { /* high wide overview: separated zones + minimap */
      at(-520, 820, 500, 320, 300);
      state.pitch = -0.10; state.bank = 0.10;
      state.speed = 104; state.throttle = 0.86; state.ring = 0; state.score = 0;
      camMode = 0;
    } else if (n === 11) { /* downtown towers, port/airport distant */
      at(110, 570, 305, 330, 330);
      state.pitch = -0.05; state.bank = 0.16;
      state.speed = 96; state.throttle = 0.84; state.ring = 5; state.score = 3560; state.combo = 3;
      camMode = 0;
    } else if (n === 12) { /* rail + highway corridor across enlarged countryside */
      at(-640, 110, 300, 40, 310);
      state.pitch = -0.06; state.bank = 0.18;
      state.speed = 98; state.throttle = 0.84; state.ring = 1; state.score = 840; state.combo = 2;
      camMode = 0;
    } else if (n === 13) { /* new town Lakeview + east river */
      at(150, 55, 255, 300, -30);
      state.pitch = -0.06; state.bank = 0.16;
      state.speed = 98; state.throttle = 0.84; state.ring = 2; state.score = 1800;
      camMode = 0;
    } else if (n === 14) { /* Eastfield Regional: on the runway axis */
      var efr = SD.AIRFIELDS[1];
      state.pos.set(efr.x - efr.axisX * 560, efr.h + 150, efr.z - efr.axisZ * 560);
      state.yaw = Math.atan2(-efr.axisX, -efr.axisZ);
      state.pitch = -0.06; state.bank = 0.14;
      state.speed = 96; state.throttle = 0.82; state.ring = 5; state.score = 3560;
      camMode = 0;
    }
    state.airborne = true;
    state.fuel = state.fuel || 100;
    world.setRingState(state.ring);
    placePlane();
    camPos.copy(state.pos).add(new THREE.Vector3(0, 40, 90));
    updateCamera(1);
    updateHUD();
    if (n === 1) banner('SABLE CITY', 'RING 1 — HARBOUR GATE');
    if (n === 5) banner('EAST PORT', 'INDUSTRY BAY — CLEAR OF HOUSING');
    if (n === 6) banner('SKY BRIDGE', 'RAMPS MERGE INTO THE PORT ROAD');
    if (n === 4) banner('FINAL APPROACH', 'STRIP BY THE LIGHTHOUSE');
    if (n === 10) banner('SABLE DAWN — 20X MAP', 'CITY · 2 AIRPORTS · EAST PORT · NEW TOWNS');
    if (n === 11) banner('DOWNTOWN', 'PORT AND AIRPORT FAR BEYOND');
    if (n === 12) banner('INLAND CORRIDOR', 'RAIL AND HIGHWAY ACROSS THE COUNTRYSIDE');
    if (n === 13) banner('LAKEVIEW', 'NEW TOWN · EAST RIVER · NORTH RAIL');
    if (n === 14) banner('EASTFIELD REGIONAL', 'SECOND AIRPORT · EFR');
    bannerTimer = 99;
  }

  /* ---------- main loop ---------- */
  var clock = new THREE.Clock();
  var worldTime = 24;
  var shotFrames = 0, slowFrames = 0;
  function frame() {
    if (shotPose > 0 && shotFrames > 4) return; /* frozen pose: stop rendering */
    requestAnimationFrame(frame);
    if (paused) { clock.getDelta(); renderer.render(scene, camera); return; }
    var rawDt = clock.getDelta();
    var dt = Math.min(rawDt, 0.05);
    /* v12 adaptive quality: if real frames stay >28 ms for ~2 s of
       flight, step pixel ratio down (1.5 -> 1.25 -> 1 -> 0.85) once
       per step; never in shot poses, never back up (no oscillation) */
    if (shotPose === 0 && running && pixelRatioCap > 0.85) {
      slowFrames = rawDt > 0.028 ? slowFrames + 1 : Math.max(0, slowFrames - 2);
      if (slowFrames > 110) {
        slowFrames = 0;
        pixelRatioCap = Math.max(0.85, pixelRatioCap - 0.25);
        renderer.setPixelRatio(pixelRatioCap);
      }
    }
    worldTime += dt;
    if (shotPose > 0) {
      shotFrames++;
      world.update(worldTime, dt, new THREE.Vector3(2, 0, 3), state.pos);
      plane.update(worldTime, dt, state.throttle, state.bank);
      placePlane();
      sun.position.copy(state.pos).addScaledVector(SD.sunDir, 2200);
      sun.target.position.copy(state.pos);
      updateCamera(1);
      renderer.render(scene, camera);
      if (shotFrames >= 3) {
        renderer.shadowMap.autoUpdate = false;
        window.__shotReady = true;
      }
      return;
    }
    if (running && !state.crashed) {
      state.time += dt;
      stepFlight(dt);
    } else if (running && state.crashed) {
      state.speed = Math.max(0, state.speed - dt * 30);
      state.pos.y = Math.max(state.pos.y - dt * 6, 6.4);
    }
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) el.banner.style.opacity = 0;
    }
    if (running && state.time > helpUntil && !document.body.classList.contains('big-hud')) {
      document.body.classList.add('help-hidden');
    }
    if (running && state.time > atcUntil) document.body.classList.remove('atc-show');
    vspeedFpm = dt > 0 ? (state.pos.y - prevY) / dt * 196.85 : 0;
    prevY = state.pos.y;
    weather.update(worldTime, dt, state.pos);
    atcTimer -= dt;
    if (atcTimer <= 0) {
      atcTimer = 16;
      var navTgt = state.ring < SD.RING_SPOTS.length ? SD.RING_SPOTS[state.ring]
        : { x: SD.RUNWAY.x, y: 40, z: SD.RUNWAY.z, label: 'Sable Intl ILS' };
      var navDist = Math.round(Math.hypot(navTgt.x - state.pos.x, navTgt.z - state.pos.z));
      el.atc.textContent = Math.random() < 0.35
        ? 'NAV GPS/FMS · NEXT ' + (navTgt.label || 'WP') + ' ' + navDist + ' m · ETA ' +
          Math.max(1, Math.round(navDist / Math.max(20, state.speed))) + ' min · VOR SBL 112.4 DME ' +
          (navDist / 1852).toFixed(1) + ' NM · ILS LOC/GS ' + (state.ring >= 6 ? 'CAPTURED' : 'STBY') +
          ' · XTE 0.0 · TCAS CLEAR · XPDR 1200'
        : Math.random() < 0.55
        ? 'SYS ' + difficulty + ' · RPM ' + Math.round(620 + state.throttle * 1750) +
          ' · OIL ' + Math.round(58 + state.throttle * 22) + ' psi · TEMP ' +
          Math.round(72 + state.throttle * 48) + '°C · BATT 28V · HYD ' +
          (gearDown ? '3000' : '2850') + ' psi · FUEL PUMP ON · ATIS ' + weather.label()
        : ATC_LINES[(Math.random() * ATC_LINES.length) | 0];
      showATC(6);
      tone(1240, 0.09, 'sine', 0.05);
    }
    world.update(worldTime, dt, state.wind, state.pos);
    plane.update(worldTime, dt, state.throttle, state.bank);
    placePlane();
    sun.position.copy(state.pos).addScaledVector(SD.sunDir, 2200);
    sun.target.position.copy(state.pos);
    updateCamera(dt);
    updateHUD();
    renderer.render(scene, camera);
  }

  if (shotPose >= 1 && shotPose <= 14) poseShot(shotPose);
  else {
    placePlane();
    updateHUD();
  }
  /* test hooks for headless playtest */
  window.__sable = {
    state: function () { return state; },
    start: function () { el.overlay.style.display = 'none'; running = true; },
    setCam: function (m) { camMode = m; },
    cam: function () { return camMode; },
    teleport: function (x, y, z, yaw) {
      state.pos.set(x, y, z); state.yaw = yaw; state.airborne = true;
      state.speed = 90; state.throttle = 0.8;
    },
    press: function (code, down) { keys[code] = !!down; },
    key: function (code) {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: code }));
    },
    newMission: newMission, airfieldAt: airfieldAt,
    step: function (n, dt) { for (var i = 0; i < (n || 1); i++) stepFlight(dt || 1 / 60); },
    camPos: function () { return camera.position; },
    updateCamera: function () { updateCamera(1); },
    camFloorAt: camFloorAt,
    obstacleAt: function (x, z) {
      var c = obCell(x, z);
      return { top: c ? c.top : null, base: c ? c.base : null,
        terrain: SD.heightAt(x, z), camFloor: camFloorAt(x, z) };
    },
    obstacleStats: function () { return obStats; },
    keys: function () { return keys; },
    airfields: function () { return SD.AIRFIELDS; },
    audit: function () {
      var skip = [];
      var suspects = [], byKey = {}, total = 0;
      SD.PLACEMENTS.forEach(function (pl) {
        total++;
        var dp0 = (pl.dx !== undefined) ? [pl.dx, pl.dz] : SD.designPoint(pl.x, pl.z);
        var h = SD.designHeight(dp0[0], dp0[1]);
        var intentional = (dp0[0] < -560 && dp0[1] > 520) ||   /* stilt village + mangrove delta */
          (dp0[0] > 450 && dp0[1] > 705) ||                      /* port quay apron/bollards/cranes */
          (dp0[0] > 900 || dp0[0] < -950) ||                     /* islets + their structures */
          (dp0[1] > 690 && dp0[0] > -540 && dp0[0] < 260) ||     /* beach strip: umbrellas/stilt/tour boats */
          (pl.mat && pl.mat.transparent);                        /* water/river/rice surfaces */
        if (intentional && h < 0.4 && pl.y < 14) { byKey['intentional-water'] = (byKey['intentional-water'] || 0) + 1; return; }
        if (h < 0.4 && pl.y < 14) {
          var dp = dp0;
          var key = pl.src + ' mat#' + (pl.mat && pl.mat.color ? pl.mat.color.getHexString() : '?');
          byKey[key] = (byKey[key] || 0) + 1;
          if (suspects.length < 400) suspects.push({
            src: pl.src, x: Math.round(pl.x), y: +pl.y.toFixed(1), z: Math.round(pl.z),
            terrain: +h.toFixed(1), design: [Math.round(dp[0]), Math.round(dp[1])],
            color: pl.mat && pl.mat.color ? pl.mat.color.getHexString() : null,
            transparent: !!(pl.mat && pl.mat.transparent)
          });
        }
      });
      var instTotal = 0, instWet = 0, instSamples = [];
      scene.traverse(function (o) {
        if (o.isInstancedMesh) {
          var m = new THREE.Matrix4(), v = new THREE.Vector3();
          for (var i = 0; i < o.count; i++) {
            o.getMatrixAt(i, m); v.setFromMatrixPosition(m);
            instTotal++;
            var idp = SD.designPoint(v.x, v.z); if (SD.designHeight(idp[0], idp[1]) < 0.4) {
              instWet++;
              if (instSamples.length < 40) instSamples.push([Math.round(v.x), Math.round(v.z)]);
            }
          }
        }
      });
      return { placements: total, suspectParts: Object.values(byKey).reduce(function(a,b){return a+b;},0),
        byKey: byKey, suspects: suspects,
        instanced: instTotal, instancedInWater: instWet, instancedSamples: instSamples,
        runway: SD.RUNWAY, scale: SD.WORLD_SCALE,
        roads: SD.auditRoads ? SD.auditRoads() : null };
    },
    systems: function () {
      return {
        autopilot: autopilot, flaps: flaps, gearDown: gearDown, engineOn: engineOn,
        muted: muted, paused: paused,
        difficulty: difficulty, weather: weather.label(), zone: weather.state.zone,
        mission: state.mission ? { type: state.mission.type, from: state.mission.from.code,
          to: state.mission.to.code, pay: state.mission.pay, picked: state.mission.picked } : null,
        money: state.money, airfields: SD.AIRFIELDS.map(function (a) { return a.code; }),
        lodVisible: (SD.LOD_ITEMS || []).filter(function (m) { return m.visible; }).length,
        lodTotal: (SD.LOD_ITEMS || []).length, perf: SD.perf,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles
      };
    }
  };
  if (params.get('audit') === '1') {
    document.title = 'AUDIT';
    var pre = document.createElement('pre');
    pre.id = 'auditOut';
    pre.textContent = 'AUDITJSON:' + JSON.stringify(window.__sable.audit());
    document.body.appendChild(pre);
  }
  frame();
})();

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
  var sunset = shotPose === 5 || params.get('sunset') === '1';

  /* ---------- renderer / scene / light rig ---------- */
  var renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(shotPose > 0 ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.getElementById('scene').appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(sunset ? 0xc98a5e : 0xbcd4e6, sunset ? 550 : 680, sunset ? 2600 : 3200);
  var camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 9000);

  SD.sunDir = sunset
    ? new THREE.Vector3(-0.85, 0.20, -0.38).normalize()
    : new THREE.Vector3(0.58, 0.42, -0.42).normalize();
  var sun = new THREE.DirectionalLight(sunset ? 0xff9a4e : 0xfff0da, sunset ? 3.3 : 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -640; sun.shadow.camera.right = 640;
  sun.shadow.camera.top = 640; sun.shadow.camera.bottom = -640;
  sun.shadow.camera.near = 200; sun.shadow.camera.far = 3200;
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
  var plane = SD.buildAircraft();
  scene.add(plane);
  var cockpit = SD.buildCockpit();
  cockpit.visible = false;
  scene.add(cockpit);

  /* ---------- state ---------- */
  var START = { x: -235, z: SD.RUNWAY.z };
  var state;
  function resetState() {
    state = {
      pos: new THREE.Vector3(START.x, SD.RUNWAY.h + 6.4, START.z),
      yaw: -Math.PI / 2, pitch: 0, bank: 0,
      speed: 0, throttle: 0, fuel: 100, hull: 100,
      score: 0, combo: 0, comboTimer: 0, ring: 0,
      airborne: false, finished: false, crashed: false,
      time: 0, wind: new THREE.Vector3(), gust: 0
    };
    world.setRingState(0);
  }
  resetState();
  var camMode = 0; /* 0 chase, 1 cockpit, 2 side */
  var running = shotPose > 0;
  var keys = {};

  /* ---------- HUD ---------- */
  var el = {};
  ['missionText', 'ringDots', 'score', 'combo', 'clock', 'alt', 'speed', 'heading',
   'ringDist', 'compassStrip', 'fuelFill', 'hullFill', 'thrFill', 'fuelVal',
   'hullVal', 'thrVal', 'banner', 'warn', 'ringArrow', 'overlay'].forEach(function (id) {
    el[id] = document.getElementById(id);
  });
  var strip = '';
  for (var ci = 0; ci < 3; ci++) strip += 'N · · · NE · · · E · · · SE · · · S · · · SW · · · W · · · NW · · · ';
  el.compassStrip.textContent = strip;
  var bannerTimer = 0;
  function banner(main, sub) {
    el.banner.innerHTML = main + (sub ? '<small>' + sub + '</small>' : '');
    el.banner.style.opacity = 1;
    bannerTimer = 2.6;
  }
  function missionText() {
    if (state.finished) return 'Mail delivered. The island wakes up below you.';
    if (state.ring < SD.RING_SPOTS.length) {
      return 'Ring ' + (state.ring + 1) + ' of 6 — ' + SD.RING_SPOTS[state.ring].label +
        '. Follow the golden arrow.';
    }
    return 'All rings threaded. Land on the strip by the lighthouse, gentle and aligned.';
  }
  function updateHUD() {
    var headingDeg = ((-state.yaw * 180 / Math.PI) % 360 + 360) % 360;
    el.alt.textContent = Math.max(0, Math.round((state.pos.y - 6) * 3.28)) + ' ft';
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
    var stalling = state.airborne && state.speed < 36 && !state.finished;
    el.warn.textContent = state.fuel <= 0 ? 'FUEL EMPTY' : stalling ? 'STALL' :
      state.hull < 32 ? 'HULL CRITICAL' : '';
    el.warn.style.opacity = el.warn.textContent ? 1 : 0;
  }

  /* ---------- procedural audio ---------- */
  var audio = { ctx: null };
  function initAudio() {
    if (audio.ctx) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = audio.ctx = new AC();
      audio.master = ctx.createGain();
      audio.master.gain.value = 0.5;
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

  /* ---------- input ---------- */
  window.addEventListener('keydown', function (e) {
    keys[e.code] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    if (e.code === 'KeyC' && running) {
      camMode = (camMode + 1) % 3;
      banner(['CHASE CAMERA', 'COCKPIT', 'SIDE CAMERA'][camMode], '');
      bannerTimer = 1.1;
    }
    if (e.code === 'KeyR') { resetState(); running = true; el.overlay.style.display = 'none'; }
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  document.getElementById('startBtn').addEventListener('click', function () {
    initAudio();
    if (audio.ctx && audio.ctx.resume) audio.ctx.resume();
    el.overlay.style.display = 'none';
    running = true;
    banner('MAIL RUN', 'SIX RINGS · THEN HOME');
  });
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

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
      banner('DOWN IN THE SABLE SEA', 'PRESS R TO FLY AGAIN');
    } else if (why) banner(why, 'HULL ' + Math.round(state.hull) + '%');
  }

  var lastRingSide = null;
  function stepFlight(dt) {
    var boost = (keys.ShiftLeft || keys.ShiftRight) && state.fuel > 0;
    if (keys.KeyW) state.throttle = Math.min(1, state.throttle + dt * 0.55);
    if (keys.KeyS) state.throttle = Math.max(0, state.throttle - dt * 0.7);
    if (state.fuel <= 0) state.throttle = Math.max(0, state.throttle - dt * 0.4);

    var bankTarget = 0;
    if (keys.ArrowLeft || keys.KeyA) bankTarget = -0.85;
    if (keys.ArrowRight || keys.KeyD) bankTarget = 0.85;
    state.bank += (bankTarget - state.bank) * Math.min(1, dt * 3.2);
    var pitchTarget = 0;
    if (keys.ArrowUp) pitchTarget = 0.34;
    if (keys.ArrowDown) pitchTarget = -0.38;
    state.pitch += (pitchTarget - state.pitch) * Math.min(1, dt * 2.4);

    var targetSpeed = 26 + state.throttle * 72 + (boost ? 26 : 0);
    targetSpeed -= Math.sin(state.pitch) * 34;
    state.speed += (targetSpeed - state.speed) * Math.min(1, dt * 0.55);
    state.speed = Math.max(0, state.speed);

    var stalling = state.airborne && state.speed < 36;
    if (stalling) state.pitch -= dt * 0.55;
    state.pitch = Math.max(-0.72, Math.min(0.62, state.pitch));

    var turnRate = state.bank * 0.62 * Math.min(1, state.speed / 62);
    state.yaw -= turnRate * dt;

    /* crosswind gusts over the peaks */
    state.gust = Math.sin(state.time * 0.5) * 0.5 + Math.sin(state.time * 1.37 + 2) * 0.5;
    var gustAmt = state.pos.y > 150 ? 5.5 : 2.2;
    state.wind.set(state.gust * gustAmt, Math.sin(state.time * 2.1) * 0.7, 2.4 + state.gust * 1.6);

    var fwd = forward();
    var ms = state.speed * 0.514;
    state.pos.addScaledVector(fwd, ms * dt);
    state.pos.addScaledVector(state.wind, dt);
    if (!state.airborne && state.speed > 44) {
      state.airborne = true;
      banner('AIRBORNE', 'RING 1 — HARBOUR GATE');
    }
    if (state.airborne && state.speed < 40) state.pos.y -= dt * (40 - state.speed) * 0.22;

    /* fuel */
    if (state.throttle > 0.02) {
      state.fuel = Math.max(0, state.fuel - dt * (0.32 + state.throttle * 0.85 + (boost ? 1.5 : 0)));
    }
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 0;
    }

    /* ground / water / landing */
    var groundY = Math.max(SD.heightAt(state.pos.x, state.pos.z), 0) + 6.4;
    var onStrip = Math.abs(state.pos.z - SD.RUNWAY.z) < 30 &&
      Math.abs(state.pos.x - SD.RUNWAY.x) < SD.RUNWAY.len / 2;
    if (state.pos.y <= groundY) {
      var sink = -Math.sin(state.pitch) * state.speed;
      var aligned = Math.abs(Math.sin(state.yaw)) > 0.92;
      if (onStrip && state.airborne && sink < 26 && state.speed < 86 && aligned && Math.abs(state.bank) < 0.4) {
        state.pos.y = groundY;
        state.pitch *= 0.8; state.bank *= 0.8;
        state.speed = Math.max(0, state.speed - dt * 26);
        state.throttle = Math.max(0, state.throttle - dt * 0.8);
        if (state.ring >= SD.RING_SPOTS.length && !state.finished && state.speed < 14) {
          state.finished = true;
          var bonus = Math.round(state.fuel * 4 + state.hull * 3);
          state.score += bonus;
          banner('MAIL DELIVERED', 'FUEL + HULL BONUS +' + bonus + ' · PRESS R');
          chime(true);
        } else if (state.ring < SD.RING_SPOTS.length && state.speed < 6) {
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
        }
      } else {
        state.pos.y = groundY;
      }
    }
    if (state.pos.y > 640) state.pos.y = 640;
    var rr = Math.sqrt(state.pos.x * state.pos.x + state.pos.z * state.pos.z);
    if (rr > 2100) {
      state.pos.x *= 2100 / rr; state.pos.z *= 2100 / rr;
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
      audio.windGain.gain.value = Math.min(0.16, state.speed / 900);
    }
  }

  /* ---------- cameras ---------- */
  var camPos = new THREE.Vector3(-300, 60, 640);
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
    if (camMode === 2) {
      var side = new THREE.Vector3(fwd.z, 0, -fwd.x).normalize();
      desired = state.pos.clone().addScaledVector(side, 52).add(new THREE.Vector3(0, 9, 0));
    } else {
      /* close chase: the big commuter fills the frame, ring stays ahead */
      var sideOff = new THREE.Vector3(fwd.z, 0, -fwd.x).normalize();
      desired = state.pos.clone().addScaledVector(fwd, -43)
        .addScaledVector(sideOff, 7).add(new THREE.Vector3(0, 11, 0));
    }
    var minY = Math.max(SD.heightAt(desired.x, desired.z), 0) + 7;
    if (desired.y < minY) desired.y = minY;
    var k = shotPose > 0 ? 1 : Math.min(1, dt * 4.2);
    camPos.lerp(desired, k);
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
    if (n === 1) {
      state.pos.set(-3, 92, 352);
      state.yaw = 0.90; state.pitch = 0.10; state.bank = 0.16;
      state.speed = 88; state.throttle = 0.78; state.ring = 0; state.score = 0;
      camMode = 0;
    } else if (n === 2) {
      state.pos.set(-62, 124, 382);
      state.yaw = 0.88; state.pitch = 0.08; state.bank = 0.14;
      state.speed = 92; state.throttle = 0.82; state.ring = 1; state.score = 840; state.combo = 2;
      camMode = 1;
    } else if (n === 3) {
      state.pos.set(348, 302, -38);
      state.yaw = -0.76; state.pitch = -0.04; state.bank = 0.5;
      state.speed = 96; state.throttle = 0.86; state.ring = 4; state.score = 2680; state.combo = 3;
      camMode = 2;
    } else if (n === 4) {
      state.pos.set(-545, 66, SD.RUNWAY.z);
      state.yaw = -Math.PI / 2; state.pitch = -0.055; state.bank = 0.03;
      state.speed = 68; state.throttle = 0.34; state.ring = 6; state.score = 4120;
      state.fuel = 46; state.hull = 88;
      camMode = 0;
    } else if (n === 5) {
      state.pos.set(655, 134, 336);
      state.yaw = 1.42; state.pitch = -0.02; state.bank = 0.24;
      state.speed = 90; state.throttle = 0.8; state.ring = 5; state.score = 3560; state.combo = 4;
      state.fuel = 58;
      camMode = 0;
    }
    state.airborne = true;
    state.fuel = state.fuel || 100;
    world.setRingState(state.ring);
    placePlane();
    camPos.copy(state.pos).add(new THREE.Vector3(0, 40, 90));
    updateCamera(1);
    updateHUD();
    if (n === 1) banner('RING 1 — HARBOUR GATE', 'THREAD THE GOLD');
    if (n === 4) banner('FINAL APPROACH', 'STRIP BY THE LIGHTHOUSE');
    if (n === 5) banner('LIGHTHOUSE TURN', 'LAST RING BEFORE HOME');
    bannerTimer = 99;
  }

  /* ---------- main loop ---------- */
  var clock = new THREE.Clock();
  var worldTime = 24;
  var shotFrames = 0;
  function frame() {
    if (shotPose > 0 && shotFrames > 4) return; /* frozen pose: stop rendering */
    requestAnimationFrame(frame);
    var dt = Math.min(clock.getDelta(), 0.05);
    worldTime += dt;
    if (shotPose > 0) {
      shotFrames++;
      world.update(worldTime, dt, new THREE.Vector3(2, 0, 3));
      plane.update(worldTime, dt, state.throttle, state.bank);
      placePlane();
      sun.position.copy(state.pos).addScaledVector(SD.sunDir, 1500);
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
    world.update(worldTime, dt, state.wind);
    plane.update(worldTime, dt, state.throttle, state.bank);
    placePlane();
    sun.position.copy(state.pos).addScaledVector(SD.sunDir, 1500);
    sun.target.position.copy(state.pos);
    updateCamera(dt);
    updateHUD();
    renderer.render(scene, camera);
  }

  if (shotPose >= 1 && shotPose <= 5) poseShot(shotPose);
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
    press: function (code, down) { keys[code] = !!down; }
  };
  frame();
})();

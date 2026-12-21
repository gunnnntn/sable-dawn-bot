/* Sable Dawn — the island: heightfield terrain with vertex-colour
   strata, fresnel sea with foam shoreline, shader sky, a living
   village, instanced forest, runway, lighthouse and mail rings. */
(function () {
  'use strict';
  var SD = window.SD;

  /* ---------- deterministic value noise ---------- */
  function hash(ix, iz) {
    var n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function vnoise(x, z) {
    var ix = Math.floor(x), iz = Math.floor(z);
    var fx = x - ix, fz = z - iz;
    var ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    var a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }
  function fbm(x, z, oct) {
    var v = 0, amp = 0.5, f = 1, norm = 0;
    for (var i = 0; i < oct; i++) {
      v += amp * vnoise(x * f, z * f);
      norm += amp; amp *= 0.5; f *= 2.03;
    }
    return v / norm;
  }
  function ridged(x, z) {
    var v = fbm(x, z, 4);
    return 1 - Math.abs(2 * v - 1);
  }
  function gauss(x, z, cx, cz, rad, amp) {
    var dx = x - cx, dz = z - cz;
    return amp * Math.exp(-(dx * dx + dz * dz) / (rad * rad));
  }
  function smooth(a, b, v) {
    var t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  /* v8: playable map AREA is 20x v5 (2x v7). Zone anchors move apart by
     sqrt(20)=4.472 while intra-zone layout is preserved: mapPoint is a
     smooth anchor deformation, so buildings/houses keep their local
     spacing and only the countryside between zones stretches.
     CRITICAL (v6 bug: a house sat in the sea): terrain height is
     evaluated through the INVERSE deformation, so the shoreline,
     lake and riverbanks warp exactly with the placed objects.
     heightAt(mapPoint(x,z)) === designHeight(x,z) by construction. */
  var WORLD_SCALE = Math.sqrt(20);
  SD.WORLD_SCALE = WORLD_SCALE;
  SD.WORLD_EXTENT = 11600;
  SD.PLACEMENTS = []; /* placement-audit log: {kind,x,y,z} world coords */
  /* [x, z] or [x, z, anchorX, anchorZ]: sub-anchors share their zone
     anchor displacement so airport/beach/port furniture keeps its exact
     offset from its zone centre instead of drifting toward a neighbour. */
  var ZONE_ANCHORS = [
    [330, 330], [-40, 430], [0, 560], [690, 640], [-140, 724],
    [0, 95], [-306, 128], [150, -150], [560, -520], [790, -90],
    [-620, 520], [580, 380], [-60, 85], [1080, 620], [-1020, 780],
    [-700, 600], [-430, -360], [520, -300],
    [238, 492, 0, 560], [318, 470, 0, 560], [-352, 492, 0, 560],
    [-470, 716, -140, 724], [205, 716, -140, 724],
    [490, 742, 690, 640], [890, 742, 690, 640],
    [210, 292, 330, 330], [478, 452, 330, 330],
    [-380, 396, -40, 430], [300, 464, -40, 430],
    /* v8 new towns / airfields: own anchors, local spacing preserved */
    [300, -30], [60, 205], [-650, 250], [-430, 40], [-420, 610], [700, 20],
    [-650, 330, -650, 250], [-430, 115, -430, 40], [-420, 545, -420, 610],
    [-60, 196, 60, 205], [790, -90, 700, 20]
  ];
  /* Gaussian displacement field: each zone anchor carries its
     (scale-1)*anchor displacement, blended smoothly (sigma 260).
     Unlike the v6 inverse-distance blend this field is injective at
     sqrt(20) (Jacobian determinant > 3.4 everywhere, verified), so the
     inverse below is exact and terrain/objects cannot disagree.
     Far from every anchor it blends to pure radial scaling. */
  function mapPoint(x, z) {
    var dx = 0, dz = 0, wsum = 0;
    for (var i = 0; i < ZONE_ANCHORS.length; i++) {
      var a = ZONE_ANCHORS[i];
      var ddx = x - a[0], ddz = z - a[1];
      var w = Math.exp(-(ddx * ddx + ddz * ddz) / 135200); /* 2*260^2 */
      dx += (WORLD_SCALE - 1) * (a.length > 2 ? a[2] : a[0]) * w;
      dz += (WORLD_SCALE - 1) * (a.length > 2 ? a[3] : a[1]) * w;
      wsum += w;
    }
    var far = Math.exp(-wsum * 3);
    var inv = 1 / Math.max(wsum, 1e-9);
    dx = dx * inv * (1 - far) + (WORLD_SCALE - 1) * x * far;
    dz = dz * inv * (1 - far) + (WORLD_SCALE - 1) * z * far;
    return [x + dx, z + dz];
  }
  SD.mapPoint = mapPoint;
  /* inverse of mapPoint by clamped Newton iteration (exact: the
     Gaussian displacement field is injective, residual < 0.1) */
  function designPoint(wx, wz) {
    var x = wx / WORLD_SCALE, z = wz / WORLD_SCALE;
    for (var i = 0; i < 8; i++) {
      var mp = mapPoint(x, z);
      var ex = wx - mp[0], ez = wz - mp[1];
      if (ex * ex + ez * ez < 0.01) break;
      var h = 2, pa = mapPoint(x + h, z), pb = mapPoint(x, z + h);
      var j00 = (pa[0] - mp[0]) / h, j10 = (pa[1] - mp[1]) / h;
      var j01 = (pb[0] - mp[0]) / h, j11 = (pb[1] - mp[1]) / h;
      var det = j00 * j11 - j01 * j10;
      if (Math.abs(det) < 0.03) break;
      var sx = (ex * j11 - ez * j01) / det, sz = (ez * j00 - ex * j10) / det;
      var sl = Math.sqrt(sx * sx + sz * sz);
      if (sl > 300) { sx *= 300 / sl; sz *= 300 / sl; }
      x += sx; z += sz;
    }
    return [x, z];
  }
  SD.designPoint = designPoint;
  var sceneRef = null;

  var runwayMp = mapPoint(0, 560);
  var RUNWAY = { x: runwayMp[0], z: runwayMp[1], len: 720, wid: 58, h: 7 };
  SD.RUNWAY = RUNWAY;
  /* v8 airfield network (design coords -> mapped once). heading is the
     runway axis angle in design space; h is bench height. */
  SD.TOWNS = [
    { name: 'Sable City', x: 330, z: 330 }, { name: 'Harbour Town', x: -40, z: 430 },
    { name: 'East Port', x: 690, z: 640 }, { name: 'Beach Resort', x: -140, z: 724 },
    { name: 'Lakeview', x: 300, z: -30 }, { name: 'Kestrel Vale', x: 60, z: 205 },
    { name: 'Westmere', x: -650, z: 250 }, { name: 'Northwatch', x: -430, z: 40 },
    { name: 'Southgarden', x: -420, z: 610 }, { name: 'Eastfield', x: 700, z: 20 },
    { name: 'Mountain Village', x: -306, z: 128 }
  ];
  SD.AIRFIELDS = [
    { name: 'Sable Intl', code: 'SBL', x: 0, z: 560, len: 720, wid: 58, h: 7, heading: 0, kind: 'airport' },
    { name: 'Eastfield Regional', code: 'EFR', x: 790, z: -90, len: 560, wid: 44, h: 96, heading: -0.3, kind: 'airport' },
    { name: 'Kestrel Vale Strip', code: 'KVS', x: -60, z: 196, len: 320, wid: 30, h: 58, heading: 0.24, kind: 'strip' },
    { name: 'Westmere Strip', code: 'WMS', x: -650, z: 330, len: 300, wid: 28, h: 88, heading: 0.12, kind: 'strip' },
    { name: 'Northwatch Strip', code: 'NWS', x: -430, z: 115, len: 280, wid: 28, h: 158, heading: -0.18, kind: 'strip' },
    { name: 'Southgarden Strip', code: 'SGS', x: -420, z: 545, len: 300, wid: 28, h: 12, heading: 0.08, kind: 'strip' }
  ];
  SD.AIRFIELDS.forEach(function (a) {
    var mp = mapPoint(a.x, a.z);
    /* world runway axis: deform the two design-space threshold points
       so the visual strip, landing test and AI routes share one axis
       (the deformation rotates the design heading slightly) */
    var ax = Math.cos(a.heading), az = Math.sin(a.heading);
    var p1 = mapPoint(a.x - ax * a.len / 2, a.z - az * a.len / 2);
    var p2 = mapPoint(a.x + ax * a.len / 2, a.z + az * a.len / 2);
    var vx = p2[0] - p1[0], vz = p2[1] - p1[1];
    var vl = Math.hypot(vx, vz) || 1;
    a.axisX = vx / vl; a.axisZ = vz / vl;
    if (a.heading === 0) { a.axisX = 1; a.axisZ = 0; } /* main strip mesh is unrotated */
    a.worldHeading = Math.atan2(a.axisZ, a.axisX);
    a.dx = a.x; a.dz = a.z; a.x = mp[0]; a.z = mp[1];
  });

  function rawHeight(x, z) { /* design-space height (v5 island) */
    var d = Math.sqrt(x * x + z * z);
    var island = smooth(1250, 620, d);
    var h = -26 + island * 34;
    h += gauss(x, z, -430, -360, 430, 215);   /* main massif NW */
    h += gauss(x, z, 520, -300, 360, 168);    /* east peak */
    h += gauss(x, z, -80, -620, 330, 120);    /* north ridge */
    h += gauss(x, z, 300, 180, 300, 52);      /* green shoulder */
    h += gauss(x, z, -560, 160, 300, 64);
    /* volcano cone NE with a crater dip (lava + smoke in landmarks) */
    h += gauss(x, z, 560, -520, 240, 205);
    h -= gauss(x, z, 560, -520, 62, 58);
    /* high plateau E, flat-topped farmland */
    h += gauss(x, z, 790, -90, 300, 74) * smooth(430, 240, Math.hypot(x - 790, z + 90));
    /* lake basin in the central valley (water disc in landmarks) */
    h -= gauss(x, z, 150, -150, 120, 62);
    var ridge = ridged(x * 0.0016 + 7, z * 0.0016 - 3);
    h += Math.pow(ridge, 2.2) * 66 * island * smooth(20, 130, h);
    h += (fbm(x * 0.006, z * 0.006, 3) - 0.5) * 15 * island;
    h += (fbm(x * 0.03 + 9, z * 0.03, 2) - 0.5) * 2.4 * island;
    return h;
  }

  function designHeight(x, z) {
    var h = rawHeight(x, z);
    /* flatten the airfield bench and the village shelf (design coords) */
    var rx = Math.abs(x), rz = Math.abs(z - 560);
    var flatR = smooth(480, 360, rx) * smooth(165, 80, rz);
    h = h * (1 - flatR) + RUNWAY.h * flatR;
    var vx = Math.abs(x + 40), vz = Math.abs(z - 415);
    var flatV = smooth(430, 300, vx) * smooth(130, 70, vz);
    h = h * (1 - flatV * 0.85) + 11 * flatV * 0.85;
    /* reclaimed port/industry bench (east bay): warehouses, tanks and
       factories stand on flat made land, quay apron at its south edge */
    var flatP = smooth(470, 540, x) * smooth(930, 860, x) *
      smooth(500, 560, z) * smooth(750, 705, z);
    h = h * (1 - flatP) + 6.5 * flatP;
    /* v8 town + airfield benches: flat, drained building ground so new
       settlements/strips sit on land with sensible spacing */
    var benches = [
      [300, -30, 150, 95, 132], [60, 205, 150, 90, 58], [-650, 250, 145, 95, 92],
      [-430, 40, 140, 90, 164], [-420, 610, 145, 85, 11], [700, 20, 155, 95, 92],
      [790, -90, 330, 95, 96], [-60, 196, 190, 62, 58], [-650, 330, 180, 58, 88],
      [-430, 115, 170, 56, 158], [-420, 545, 180, 58, 12]
    ];
    for (var bi = 0; bi < benches.length; bi++) {
      var b = benches[bi];
      var f = smooth(b[2], b[2] * 0.62, Math.abs(x - b[0])) *
        smooth(b[3], b[3] * 0.58, Math.abs(z - b[1]));
      h = h * (1 - f * 0.92) + b[4] * f * 0.92;
    }
    return h;
  }
  SD.designHeight = designHeight;
  function heightAt(x, z) {
    var dp = designPoint(x, z);
    return designHeight(dp[0], dp[1]);
  }
  SD.heightAt = heightAt;

  /* ---------- sky dome ---------- */
  function buildSky(scene, sunset) {
    var uniforms = {
      top: { value: new THREE.Color(sunset ? 0x3c4a78 : 0x35648f) },
      mid: { value: new THREE.Color(sunset ? 0xb8765e : 0x7fa8c8) },
      low: { value: new THREE.Color(sunset ? 0xf2c184 : 0xdcebf2) },
      sunDir: { value: SD.sunDir.clone() },
      sunCol: { value: new THREE.Color(sunset ? 0xffb066 : 0xfff2d8) }
    };
    var sky = new THREE.Mesh(
      new THREE.SphereGeometry(22000, 32, 18),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: uniforms,
        vertexShader: [
          'varying vec3 vDir;',
          'void main(){ vDir = normalize(position);',
          ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 top; uniform vec3 mid; uniform vec3 low;',
          'uniform vec3 sunDir; uniform vec3 sunCol;',
          'varying vec3 vDir;',
          'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }',
          'void main(){',
          ' float h = clamp(vDir.y, -0.08, 1.0);',
          ' vec3 col = mix(low, mid, smoothstep(0.0, 0.22, h));',
          ' col = mix(col, top, smoothstep(0.18, 0.75, h));',
          ' float s = max(dot(vDir, sunDir), 0.0);',
          ' col += sunCol * (pow(s, 900.0) * 3.2 + pow(s, 90.0) * 0.55 + pow(s, 7.0) * 0.16);',
          ' col += (hash(gl_FragCoord.xy) - 0.5) * 0.012;',
          ' gl_FragColor = vec4(col, 1.0); }'
        ].join('\n')
      })
    );
    scene.add(sky);
    return sky;
  }

  /* ---------- terrain ---------- */
  var PAL = {
    sand: new THREE.Color(0xcbb489), wetSand: new THREE.Color(0xa8906a),
    meadow: new THREE.Color(0x74a856), grass: new THREE.Color(0x598c48),
    forest: new THREE.Color(0x3f7442), deepForest: new THREE.Color(0x2e5634),
    rock: new THREE.Color(0x5f5952), rockDark: new THREE.Color(0x47423c),
    snow: new THREE.Color(0xeef2f4), field: new THREE.Color(0x86a04e)
  };

  function buildTerrain(scene) {
    /* Build in DESIGN space then deform vertices once: exact heights
       with no Newton inverse per vertex (v8 load-time optimisation). */
    var SIZE = 2750, SEG = 280;
    var geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var heights = new Float32Array(pos.count);
    for (var i = 0; i < pos.count; i++) {
      var dx = pos.getX(i), dz = pos.getZ(i);
      var h = designHeight(dx, dz);
      var mp = mapPoint(dx, dz);
      heights[i] = h;
      pos.setXYZ(i, mp[0], h, mp[1]);
    }
    geo.computeVertexNormals();
    var nor = geo.attributes.normal;
    var c = new THREE.Color(), tmp = new THREE.Color();
    for (var j = 0; j < pos.count; j++) {
      var hx = pos.getX(j), hz = pos.getZ(j), hh = heights[j];
      var slope = 1 - nor.getY(j);
      var patch = fbm(hx * 0.004 + 21, hz * 0.004 - 8, 3);
      if (hh < 1.2) c.copy(PAL.wetSand);
      else if (hh < 4.5) c.copy(PAL.sand).lerp(PAL.meadow, smooth(2.5, 4.5, hh));
      else if (hh < 42) c.copy(PAL.meadow).lerp(PAL.grass, smooth(10, 42, hh));
      else if (hh < 105) c.copy(PAL.grass).lerp(PAL.forest, smooth(42, 105, hh));
      else c.copy(PAL.forest).lerp(PAL.deepForest, smooth(105, 175, hh));
      if (patch > 0.62 && hh > 6 && hh < 60) c.lerp(PAL.field, (patch - 0.62) * 1.4);
      var rockAmt = smooth(0.30, 0.58, slope);
      if (rockAmt > 0) {
        tmp.copy(PAL.rock).lerp(PAL.rockDark, 0.5 + 0.5 * Math.sin(hh * 0.55));
        c.lerp(tmp, rockAmt);
      }
      if (hh > 196) c.lerp(PAL.snow, smooth(196, 228, hh) * (1 - smooth(0.3, 0.55, slope)));
      var shade = 0.92 + patch * 0.16;
      colors[j * 3] = c.r * shade;
      colors[j * 3 + 1] = c.g * shade;
      colors[j * 3 + 2] = c.b * shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    var mat = SD.mat.ground.clone();
    mat.vertexColors = true;
    mat.map = SD.mat.ground.map.clone();
    mat.map.repeat.set(408, 408);
    mat.normalMap = SD.mat.ground.normalMap.clone();
    mat.normalMap.repeat.set(408, 408);
    mat.normalScale = new THREE.Vector2(0.32, 0.32);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  /* ---------- sea ---------- */
  function buildSea(scene) {
    var geo = new THREE.PlaneGeometry(7800, 7800, 72, 72);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var shallow = new THREE.Color(0x237a8c), mid = new THREE.Color(0x175d82), deep = new THREE.Color(0x0e4066);
    var c = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var dx = pos.getX(i), dz = pos.getZ(i);
      var mp = mapPoint(dx, dz);
      pos.setXYZ(i, mp[0], 0, mp[1]);
      var depth = -designHeight(dx, dz);
      if (depth < 14) c.copy(shallow).lerp(mid, smooth(0, 14, depth));
      else c.copy(mid).lerp(deep, smooth(14, 60, depth));
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.09, metalness: 0.05,
      normalMap: SD.tex.waterNormal, normalScale: new THREE.Vector2(0.55, 0.55),
      transparent: true, opacity: 0.97
    });
    mat.normalMap.repeat.set(260, 260);
    mat.onBeforeCompile = function (sh) {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        ['#include <emissivemap_fragment>',
         'vec3 Vv = normalize(vViewPosition);',
         'float fres = pow(1.0 - abs(Vv.y), 3.0);',
         'float distFade = smoothstep(11500.0, 3400.0, length(vViewPosition));',
         'totalEmissiveRadiance += vec3(0.45, 0.58, 0.68) * fres * 0.35 * distFade;'
        ].join('\n'));
    };
    var sea = new THREE.Mesh(geo, mat);
    sea.position.y = 0;
    sea.receiveShadow = true;
    scene.add(sea);

    /* foam rings hugging the shoreline contour */
    var foamMat = new THREE.MeshBasicMaterial({
      map: SD.tex.foam, transparent: true, depthWrite: false, opacity: 0.85
    });
    foamMat.map.repeat.set(60, 1);
    var foams = [];
    [1.015, 1.05].forEach(function (scale, idx) {
      var pts = [];
      for (var a = 0; a <= 128; a++) {
        var ang = a / 128 * Math.PI * 2;
        var lo = 200, hi = 7200;
        for (var it = 0; it < 22; it++) {
          var midR = (lo + hi) / 2;
          if (heightAt(Math.cos(ang) * midR, Math.sin(ang) * midR) > 0.6) lo = midR; else hi = midR;
        }
        var rr = (lo + hi) / 2 * scale;
        pts.push(new THREE.Vector3(Math.cos(ang) * rr, 0.35 + idx * 0.12, Math.sin(ang) * rr));
      }
      var curve = new THREE.CatmullRomCurve3(pts, true);
      var tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 260, 7 - idx * 2, 5, true),
        idx ? foamMat.clone() : foamMat);
      tube.scale.y = 0.08;
      tube.renderOrder = 2;
      scene.add(tube);
      foams.push(tube);
    });
    return { sea: sea, foams: foams };
  }

  function blobShadow(parent, x, y, z, s) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(s, s),
      new THREE.MeshBasicMaterial({ map: SD.tex.blob, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    if (parent === sceneRef) { var mp = mapPoint(x, z); x = mp[0]; z = mp[1]; }
    m.position.set(x, y, z);
    m.renderOrder = 1;
    parent.add(m);
  }

  /* ---------- houses & settlements (v4 rework) ----------
     Density is the point: a proper harbour town (~68 houses on three
     streets plus the quay row), four small hamlets, and eight lone
     slope farms — about a hundred roofs, dense where people live and
     empty where they don't. Every house part is merged by material
     into one mesh per material for the whole island, so the town
     costs ~25 draw calls however many houses it holds. */
  var HAMLETS = [
    { x: -620, z: 520, n: 7 },   /* west coast fishing hamlet */
    { x: 580, z: 380, n: 8 },    /* east valley hamlet */
    { x: -760, z: 430, n: 6 },   /* far-west coastal cottages, clear of port/airport */
    { x: -60, z: 85, n: 5 }      /* north valley farmsteads */
  ];
  var LONE_FARMS = [
    [-560, 430], [520, 300], [645, 295], [-705, 375],
    [465, 175], [-305, 135], [245, 55], [845, 455]
  ];
  /* HAMLETS/LONE_FARMS stay in design coords; mat4 deforms them once.
     (v6 pre-mapped spots then mat4 mapped again -> houses in the sea.) */
  var SETTLEMENT_CLEAR = HAMLETS.map(function (h) { var mp = mapPoint(h.x, h.z); return [mp[0], mp[1], 105]; })
    .concat(LONE_FARMS.map(function (f) { var mp = mapPoint(f[0], f[1]); return [mp[0], mp[1], 46]; }));

  function partCollector() {
    var map = new Map();
    return {
      add: function (mat, geo, m) {
        if (!map.has(mat)) map.set(mat, []);
        map.get(mat).push({ geo: geo, m: m });
        var e = m.elements;
        SD.PLACEMENTS.push({ src: 'world', mat: mat, x: e[12], y: e[13], z: e[14] });
      },
      build: function (group) {
        map.forEach(function (parts, mat) {
          var mesh = new THREE.Mesh(mergeParts(parts), mat);
          mesh.castShadow = !mat.transparent;
          mesh.receiveShadow = !mat.transparent;
          if (mat.transparent) mesh.renderOrder = 1;
          group.add(mesh);
        });
      }
    };
  }

  /* one house, written as merged parts in local space, then placed
     by matrix M. Returns the chimney-top local position or null. */
  function houseParts(r, litChance, col, M, farm) {
    function A(mat, geo, x, y, z, rx, ry, rz, sx, sy, sz) {
      col.add(mat, geo, M.clone().multiply(mat4(x, y, z, rx, ry, rz, sx, sy, sz)));
    }
    var w = 12.5 + r() * 9, d = 10.5 + r() * 7;
    var floors = r() < 0.32 ? 2 : 1;
    var wallH = floors * 7.5;
    var wallMat = SD.mat.plaster[(r() * SD.mat.plaster.length) | 0];
    var roofMat = SD.mat.roofs[(r() * SD.mat.roofs.length) | 0];
    A(SD.mat.stone, new THREE.BoxGeometry(w + 1.4, 1.8, d + 1.4), 0, 0.9, 0);
    A(wallMat, new THREE.BoxGeometry(w, wallH, d), 0, 1.8 + wallH / 2, 0);
    /* corner boards + floor band read as carpentry from the air */
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        A(SD.mat.trim, new THREE.BoxGeometry(0.55, wallH, 0.55),
          sx * (w / 2 - 0.1), 1.8 + wallH / 2, sz * (d / 2 - 0.1));
      });
    });
    if (floors === 2) {
      A(SD.mat.trim, new THREE.BoxGeometry(w + 0.35, 0.5, d + 0.35), 0, 9.3, 0);
    }
    /* gable roof, pitch varies house to house */
    var roofH = 4.2 + r() * 2.8, over = 1.6;
    var slabLen = Math.sqrt(Math.pow(d / 2 + over, 2) + roofH * roofH);
    var ang = Math.atan2(roofH, d / 2 + over);
    [-1, 1].forEach(function (side) {
      A(roofMat, new THREE.BoxGeometry(w + over * 2, 0.45, slabLen),
        0, 1.8 + wallH + roofH / 2, side * (d / 4 + over / 2), side * ang, 0, 0);
      A(SD.mat.darkWood, new THREE.BoxGeometry(w + over * 2, 0.55, 0.35),
        0, 1.8 + wallH + 0.1, side * (d / 2 + over - 0.1));
    });
    A(roofMat, new THREE.BoxGeometry(w + over * 2, 0.55, 1.15), 0, 1.8 + wallH + roofH + 0.12, 0);
    [-1, 1].forEach(function (side) {
      var shape = new THREE.Shape();
      shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, roofH); shape.closePath();
      A(wallMat, new THREE.ShapeGeometry(shape), side * w / 2, 1.8 + wallH, 0, 0, side * Math.PI / 2, 0);
      /* round attic window in the gable */
      A(r() < litChance ? SD.mat.glassLit : SD.mat.glassDark,
        new THREE.CircleGeometry(0.95, 12), side * (w / 2 + 0.12), 1.8 + wallH + roofH * 0.42, 0,
        0, side * Math.PI / 2, 0);
    });
    var chimneyTop = null;
    if (r() < 0.78) {
      var cx = (r() - 0.5) * w * 0.55, cz = (r() - 0.5) * d * 0.3;
      var cy = 1.8 + wallH + roofH - 0.4;
      A(SD.mat.brick, new THREE.BoxGeometry(1.7, 5.4, 1.7), cx, cy, cz);
      A(SD.mat.stone, new THREE.BoxGeometry(2.25, 0.5, 2.25), cx, cy + 2.9, cz);
      chimneyTop = new THREE.Vector3(cx, cy + 3.4, cz);
    }
    /* dormer on the street slope */
    if (floors === 1 && r() < 0.3) {
      var dx = (r() - 0.5) * w * 0.5;
      A(wallMat, new THREE.BoxGeometry(3.4, 3.2, 3.4), dx, 1.8 + wallH + roofH * 0.34, d * 0.27);
      A(roofMat, new THREE.BoxGeometry(4.2, 0.35, 4.0), dx, 1.8 + wallH + roofH * 0.34 + 1.9, d * 0.27, 0.42, 0, 0);
      A(r() < litChance ? SD.mat.glassLit : SD.mat.glassDark,
        new THREE.BoxGeometry(1.9, 2.2, 0.22), dx, 1.8 + wallH + roofH * 0.34, d * 0.27 + 1.75);
    }
    function window_(x, y, z, ry) {
      var holder = mat4(x, y, z, 0, ry, 0);
      function W(mat, geo, lx, ly, lz) {
        col.add(mat, geo, M.clone().multiply(holder).multiply(mat4(lx, ly, lz)));
      }
      W(SD.mat.trim, new THREE.BoxGeometry(2.5, 3.1, 0.16), 0, 0, 0);
      W(r() < litChance ? SD.mat.glassLit : SD.mat.glassDark,
        new THREE.BoxGeometry(2.1, 2.7, 0.24), 0, 0, 0.08);
      W(SD.mat.trim, new THREE.BoxGeometry(0.14, 2.7, 0.1), 0, 0, 0.22);
      W(SD.mat.trim, new THREE.BoxGeometry(2.1, 0.14, 0.1), 0, 0, 0.22);
      W(SD.mat.trim, new THREE.BoxGeometry(2.8, 0.3, 0.6), 0, -1.65, 0.2);
      if (r() < 0.55) {
        [-1, 1].forEach(function (s) {
          W(SD.mat.darkWood, new THREE.BoxGeometry(1.0, 2.9, 0.12), s * 1.85, 0, 0.1);
        });
      }
      if (r() < 0.3) { /* flower box */
        W(SD.mat.darkWood, new THREE.BoxGeometry(2.5, 0.55, 0.7), 0, -2.05, 0.35);
        W(SD.mat.foliage, new THREE.BoxGeometry(2.4, 0.55, 0.6), 0, -1.65, 0.35);
      }
    }
    var cols = Math.max(2, Math.round(w / 6));
    for (var f = 0; f < floors; f++) {
      for (var ci = 0; ci < cols; ci++) {
        var wx = -w / 2 + (ci + 0.5) * (w / cols);
        if (f === 0 && ci === (cols >> 1)) continue;
        window_(wx, 4.8 + f * 7.5, d / 2 + 0.1, 0);
        if (r() < 0.72) window_(wx, 4.8 + f * 7.5, -d / 2 - 0.1, Math.PI);
      }
      if (r() < 0.6) window_(w / 2 + 0.1, 4.8 + f * 7.5, 0, Math.PI / 2);
      if (r() < 0.6) window_(-w / 2 - 0.1, 4.8 + f * 7.5, 0, -Math.PI / 2);
    }
    /* door, porch, step */
    A(SD.mat.darkWood, new THREE.BoxGeometry(2.6, 4.6, 0.3), 0, 4.1, d / 2 + 0.12);
    A(SD.mat.trim, new THREE.BoxGeometry(3.1, 0.45, 0.4), 0, 6.55, d / 2 + 0.14);
    A(SD.mat.stone, new THREE.BoxGeometry(3.6, 0.55, 1.8), 0, 1.95, d / 2 + 0.9);
    A(roofMat, new THREE.BoxGeometry(6.6, 0.35, 3.8), 0, 7.1, d / 2 + 1.8, 0.32, 0, 0);
    [-2.9, 2.9].forEach(function (px) {
      A(SD.mat.wood, new THREE.CylinderGeometry(0.22, 0.26, 5.6, 6), px, 4.4, d / 2 + 3.3);
    });
    if (r() < litChance + 0.15) { /* porch lamp */
      A(SD.mat.glassLit, new THREE.SphereGeometry(0.42, 8, 6), 2.1, 6.1, d / 2 + 0.55);
    }
    /* annex / barn wing */
    if (r() < (farm ? 0.72 : 0.34)) {
      var aw = 6 + r() * 4.5, ah = 5.6;
      var ax = w / 2 + aw / 2 - 0.4;
      A(farm ? SD.mat.wood : wallMat, new THREE.BoxGeometry(aw, ah, d * 0.82), ax, 1.8 + ah / 2, 0);
      A(roofMat, new THREE.BoxGeometry(aw + 1.5, 0.4, d * 0.82 + 1.5), ax, 1.8 + ah + 0.7, 0, 0, 0, -0.17);
      A(SD.mat.darkWood, new THREE.BoxGeometry(3.2, 4.2, 0.28), ax, 3.9, d * 0.41 + 0.12);
    }
    /* front garden: picket fence with a gate gap, path, hedge, beds */
    var fz = d / 2 + 7.5, fw = w / 2 + 4.5;
    for (var px2 = -fw; px2 <= fw; px2 += 2.15) {
      if (Math.abs(px2) < 2.4) continue;
      A(SD.mat.trim, new THREE.BoxGeometry(0.3, 2.7, 0.3), px2, 1.55, fz);
    }
    [-fw, fw].forEach(function (sideX) {
      A(SD.mat.trim, new THREE.BoxGeometry(fw - 2.2, 0.32, 0.18),
        sideX > 0 ? (2.2 + fw) / 2 : -(2.2 + fw) / 2, 2.35, fz);
      A(SD.mat.trim, new THREE.BoxGeometry(0.3, 2.7, 7.5), sideX, 1.55, d / 2 + 3.75);
    });
    A(SD.mat.dirt, new THREE.PlaneGeometry(3.2, 7.6), 0, 0.32, d / 2 + 3.8, -Math.PI / 2, 0, 0);
    if (r() < 0.75) {
      A(SD.mat.crop, new THREE.PlaneGeometry(w * 0.52, 5.6),
        -w * 0.22, 0.3, d / 2 + 4.4, -Math.PI / 2, 0, 0);
    }
    if (r() < 0.65) {
      A(SD.mat.foliage, new THREE.SphereGeometry(2.5, 8, 6),
        w * 0.34, 1.7, d / 2 + 4.6, 0, r() * 3, 0, 1.25, 0.72, 1);
    }
    /* woodpile + barrels by the wall */
    if (r() < 0.55) {
      for (var li = 0; li < 6; li++) {
        A(SD.mat.wood, new THREE.CylinderGeometry(0.62, 0.62, 4.6, 6),
          -w / 2 - 1.6, 1.1 + (li > 2 ? 1.15 : 0), -2 + (li % 3) * 1.35, 0, 0, Math.PI / 2);
      }
    }
    if (r() < 0.45) {
      A(SD.mat.wood, new THREE.CylinderGeometry(1.15, 1.3, 2.9, 9), w / 2 + 2.2, 1.65, d / 2 - 1.5);
    }
    return chimneyTop;
  }

  /* harbour warehouse: stone base, board walls, big sliding door */
  function warehouseParts(r, litChance, col, M) {
    function A(mat, geo, x, y, z, rx, ry, rz) {
      col.add(mat, geo, M.clone().multiply(mat4(x, y, z, rx, ry, rz)));
    }
    var w = 30 + r() * 10, d = 19 + r() * 5, wallH = 11;
    var roofMat = SD.mat.roofs[(r() * SD.mat.roofs.length) | 0];
    A(SD.mat.stone, new THREE.BoxGeometry(w + 1.4, 2, d + 1.4), 0, 1, 0);
    A(SD.mat.wood, new THREE.BoxGeometry(w, wallH, d), 0, 2 + wallH / 2, 0);
    var roofH = 6.4, over = 1.8;
    var slabLen = Math.sqrt(Math.pow(d / 2 + over, 2) + roofH * roofH);
    var ang = Math.atan2(roofH, d / 2 + over);
    [-1, 1].forEach(function (side) {
      A(roofMat, new THREE.BoxGeometry(w + over * 2, 0.5, slabLen),
        0, 2 + wallH + roofH / 2, side * (d / 4 + over / 2), side * ang, 0, 0);
      var shape = new THREE.Shape();
      shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, roofH); shape.closePath();
      A(SD.mat.wood, new THREE.ShapeGeometry(shape), side * w / 2, 2 + wallH, 0, 0, side * Math.PI / 2, 0);
    });
    A(roofMat, new THREE.BoxGeometry(w + over * 2, 0.6, 1.2), 0, 2 + wallH + roofH + 0.12, 0);
    A(SD.mat.darkWood, new THREE.BoxGeometry(11, 8.6, 0.4), -w * 0.18, 6.2, d / 2 + 0.22);
    for (var rib = 0; rib < 5; rib++) {
      A(SD.mat.wood, new THREE.BoxGeometry(11, 0.4, 0.25), -w * 0.18, 2.8 + rib * 1.8, d / 2 + 0.5);
    }
    A(SD.mat.trim, new THREE.BoxGeometry(13, 2.1, 0.35), w * 0.16, 11.4, d / 2 + 0.25);
    for (var wi = 0; wi < 3; wi++) {
      A(r() < litChance ? SD.mat.glassLit : SD.mat.glassDark,
        new THREE.BoxGeometry(2.4, 3, 0.25), w * 0.08 + wi * 5.2, 7.6, d / 2 + 0.18);
    }
    for (var ci = 0; ci < 5; ci++) {
      A(SD.mat.wood, new THREE.BoxGeometry(4.2, 4.2, 4.2),
        -w / 2 + 3 + ci * 4.8, 2.3 + (ci === 3 ? 4.2 : 0), d / 2 + 4.4, 0, r() * 0.7, 0);
    }
    for (var bi = 0; bi < 4; bi++) {
      A(SD.mat.planeTeal, new THREE.CylinderGeometry(1.55, 1.55, 4.3, 10),
        w / 2 - 3 - bi * 3.9, 2.35, d / 2 + 4.2);
    }
  }

  function buildVillage(scene, sunset) {
    var r = SD.rng(20261220);
    var group = new THREE.Group();
    var col = partCollector();
    var smokeSources = [];
    var blobMat = new THREE.MeshBasicMaterial({
      map: SD.tex.blob, transparent: true, depthWrite: false
    });
    var spots = [];
    function trySpot(x, z, ry, scale, farm, minDist) {
      for (var i = 0; i < spots.length; i++) {
        var dx = spots[i][0] - x, dz = spots[i][1] - z;
        if (dx * dx + dz * dz < minDist * minDist) return false;
      }
      spots.push([x, z, ry, scale || 1, !!farm]);
      return true;
    }
    /* --- harbour town: two main streets, a back lane, the quay row --- */
    var xi, x;
    /* v5 housing layout: kavling blocks, every house in a straight row
       facing its street, front garden to the road, even spacing, no
       random tilt, nothing on road/field/water/steep slope. */
    for (xi = 0; xi < 20; xi++) {
      x = -342 + xi * 36;
      if (Math.abs(x + 260) > 26 && Math.abs(x - 150) > 26 && Math.abs(x - 96) > 40) {
        trySpot(x, 396, 0, 1, false, 31);
      }
      x = -324 + xi * 36;
      if (Math.abs(x + 260) > 26 && Math.abs(x - 150) > 26) {
        trySpot(x, 464, Math.PI, 1, false, 31);
      }
    }
    for (xi = 0; xi < 14; xi++) { /* back lane cottages, aligned row */
      x = -312 + xi * 48;
      if (Math.abs(x + 260) > 28 && Math.abs(x - 150) > 28) {
        trySpot(x, 338, 0, 0.88, false, 38);
      }
    }
    /* v5 zoning: NO houses on the quay or beside the strip. The south
       shore is a green promenade buffer; the working port lives in the
       east industrial bay, the airport on its own cleared plain. */
    /* --- hamlets: a ring of cottages around a green --- */
    HAMLETS.forEach(function (h) {
      /* loose village: two facing rows along the hamlet lane */
      for (var i = 0; i < h.n; i++) {
        var row = i % 2, colI = (i / 2) | 0;
        var hx = h.x - 72 + colI * 44, hz = h.z + (row ? 30 : -30);
        if (designHeight(hx, hz) < 2.5) continue;
        trySpot(hx, hz, row ? Math.PI : 0, 0.9, i % 3 === 0, 36);
      }
    });
    /* --- lone slope farms --- */
    LONE_FARMS.forEach(function (f) {
      if (designHeight(f[0], f[1]) < 3) return; /* never a farm in the sea */
      trySpot(f[0], f[1], r() * Math.PI * 2, 0.95 + r() * 0.18, true, 60);
    });

    var lit = sunset ? 0.72 : 0.42;
    spots.forEach(function (s, idx) {
      var y = designHeight(s[0], s[1]);
      var M = mat4(s[0], y - 0.5, s[1], 0, s[2], 0, s[3], s[3], s[3]); /* no random tilt */
      var chim = houseParts(r, lit, col, M, s[4]);
      col.add(blobMat, new THREE.PlaneGeometry(36 * s[3], 36 * s[3]),
        mat4(s[0], y + 0.28, s[1], -Math.PI / 2, 0, 0));
      if (chim && smokeSources.length < 12 && idx % 7 === 0) {
        smokeSources.push(chim.clone().applyMatrix4(M));
      }
    });
    /* warehouses anchoring both ends of the quay */
    [[560, 652, Math.PI], [806, 652, Math.PI]].forEach(function (wp) { /* port warehouses, east bay only */
      var wy = designHeight(wp[0], wp[1]);
      warehouseParts(r, lit, col, mat4(wp[0], wy - 0.5, wp[1], 0, wp[2], 0));
      col.add(blobMat, new THREE.PlaneGeometry(56, 56),
        mat4(wp[0], wy + 0.28, wp[1], -Math.PI / 2, 0, 0));
    });

    /* --- church with clock tower on the main street --- */
    (function church() {
      var cx = 96, cz = 428, cy = designHeight(cx, cz) - 0.4;
      var M = mat4(cx, cy, cz, 0, Math.PI, 0);
      function A(mat, geo, x, y, z, rx, ry, rz) {
        col.add(mat, geo, M.clone().multiply(mat4(x, y, z, rx, ry, rz)));
      }
      A(SD.mat.stone, new THREE.BoxGeometry(22, 2, 36), 0, 1, 0);
      A(SD.mat.plaster[6], new THREE.BoxGeometry(20, 13, 34), 0, 8.5, 0);
      [-1, 1].forEach(function (side) {
        A(SD.mat.roofs[1], new THREE.BoxGeometry(13.5, 0.5, 37), side * 5.4, 18.1, 0, 0, 0, -side * 0.72);
        for (var wi = 0; wi < 4; wi++) {
          A(lit > 0.5 ? SD.mat.glassLit : SD.mat.glassDark,
            new THREE.BoxGeometry(0.3, 6.4, 2.6), side * 10.15, 9.5, -12 + wi * 8);
          A(SD.mat.trim, new THREE.BoxGeometry(0.22, 7, 3.2), side * 10.08, 9.5, -12 + wi * 8);
        }
      });
      A(SD.mat.plaster[6], new THREE.BoxGeometry(9, 30, 9), 0, 17, 20);
      A(SD.mat.roofs[1], new THREE.ConeGeometry(6.6, 13, 4), 0, 38.5, 20, 0, Math.PI / 4, 0);
      A(SD.mat.darkWood, new THREE.BoxGeometry(3.6, 7.6, 0.4), 0, 5.8, 24.7);
      col.add(blobMat, new THREE.PlaneGeometry(54, 54),
        mat4(cx, cy + 0.68, cz, -Math.PI / 2, 0, 0));
      var clock = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24),
        new THREE.MeshStandardMaterial({
          color: 0xf4ecd8, emissive: 0xffdf9e, emissiveIntensity: sunset ? 0.9 : 0.25
        }));
      var cmp = mapPoint(cx, cz);
      clock.position.set(cmp[0], cy + 26.5, cmp[1] - 24.6);
      clock.rotation.y = Math.PI;
      group.add(clock);
    })();

    /* --- v5 road network: dark arterials with markings, city grid,
       airport + port access, village lanes. No road crosses the runway:
       north-south avenues stop at the airport fence and resume south
       of it, joined by the east/west perimeter roads. --- */
    var roadTexC = document.createElement('canvas');
    roadTexC.width = 128; roadTexC.height = 128;
    (function () {
      var g = roadTexC.getContext('2d');
      g.fillStyle = '#2f3236'; g.fillRect(0, 0, 128, 128);
      for (var i = 0; i < 900; i++) {
        g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.16)';
        g.fillRect(Math.random() * 128, Math.random() * 128, 1.6, 1.6);
      }
      g.fillStyle = 'rgba(240,238,228,0.92)';
      g.fillRect(4, 0, 4, 128); g.fillRect(120, 0, 4, 128);
      g.fillStyle = '#e8b93e';
      g.fillRect(61, 8, 6, 52); /* centre dash, repeats along length */
    })();
    var roadTex = new THREE.CanvasTexture(roadTexC);
    roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
    if (THREE.SRGBColorSpace) roadTex.colorSpace = THREE.SRGBColorSpace;
    function roadMat(len) {
      var t = roadTex.clone();
      t.needsUpdate = true;
      t.repeat.set(1, Math.max(1, Math.round(len / 34)));
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.96 });
    }
    var roadMatShared = roadMat(34);
    function rawMat4(x, y, z, rx, ry, rz) {
      return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
        new THREE.Vector3(1, 1, 1));
    }
    function road(ox, oz, w, d, mat) {
      /* endpoints in design coords, mapped once; segments follow the
         deformation so the road stays under the houses it serves */
      if (w >= d) roadPath([[ox - w / 2, oz], [ox + w / 2, oz]], d, mat);
      else roadPath([[ox, oz - d / 2], [ox, oz + d / 2]], w, mat);
    }
    function roadPath(oldPts, width, mat) {
      /* subdivide in DESIGN space first so segments follow the
         deformation corridor instead of cutting across the shore */
      var dense = [];
      for (var di = 0; di < oldPts.length - 1; di++) {
        var a0 = oldPts[di], b0 = oldPts[di + 1];
        var dn = Math.max(1, Math.round(Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) / 38));
        for (var dj = 0; dj < dn; dj++)
          dense.push([a0[0] + (b0[0] - a0[0]) * dj / dn, a0[1] + (b0[1] - a0[1]) * dj / dn]);
      }
      dense.push(oldPts[oldPts.length - 1]);
      var pts = dense.map(function (q) { return mapPoint(q[0], q[1]); });
      for (var i = 0; i < pts.length - 1; i++) {
        var ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
        var len = Math.hypot(bx - ax, bz - az);
        var segs = Math.max(1, Math.round(len / 42));
        for (var s2 = 0; s2 < segs; s2++) {
          var t0 = s2 / segs, t1 = (s2 + 1) / segs;
          var mx = ax + (bx - ax) * (t0 + t1) / 2, mz = az + (bz - az) * (t0 + t1) / 2;
          var segGeo = new THREE.PlaneGeometry(len / segs + 4, width);
          var suv = segGeo.attributes.uv;
          for (var sui = 0; sui < suv.count; sui++) suv.setX(sui, suv.getX(sui) * (len / segs) / 34);
          col.add(mat || roadMatShared, segGeo,
            rawMat4(mx, heightAt(mx, mz) + 0.46, mz, -Math.PI / 2, 0, -Math.atan2(bz - az, bx - ax)));
        }
      }
    }
    /* town arterials + city grid */
    road(-60, 430, 920, 24);                 /* main street E-W */
    road(155, 640, 1360, 26);                /* south arterial: town -> port */
    road(-20, 362, 760, 16);
    road(330, 372, 520, 20);                 /* city avenue E-W */
    road(330, 292, 520, 16);
    [210, 300, 390, 478].forEach(function (ax2) { road(ax2, 382, 16, 196); });
    /* north-south avenues, split by the airport (never across runway) */
    road(-260, 446, 16, 116); road(-260, 640, 16, 60);
    road(150, 446, 16, 116);  road(150, 640, 16, 60);
    road(-430, 560, 18, 190);                /* west perimeter / airport access */
    road(430, 560, 18, 190);                 /* east perimeter -> port arterial */
    road(0, 486, 860, 14);                   /* airport landside road */
    /* village + farm lanes */
    roadPath([[-400, 430], [-520, 470], [-620, 520]], 11);
    roadPath([[380, 430], [500, 405], [580, 380]], 11);
    roadPath([[-120, 340], [-92, 224], [-64, 122]], 10);
    roadPath([[-430, 640], [-560, 660], [-700, 690]], 12);
    roadPath([[430, 640], [560, 640], [700, 640], [860, 640]], 24);
    roadPath([[-260, 362], [-300, 250], [-306, 140]], 10);
    /* v6 inter-zone highways across the enlarged countryside */
    roadPath([[120, 430], [210, 408], [300, 392]], 24);          /* town -> city */
    roadPath([[478, 430], [560, 520], [640, 620]], 26);          /* city -> port */
    roadPath([[-430, 430], [-430, 560], [-430, 640]], 18);       /* west airport link */
    roadPath([[430, 430], [430, 560], [430, 640]], 18);          /* east airport link */
    roadPath([[0, 150], [-20, 300], [-40, 396]], 20);            /* housing -> town */
    roadPath([[-306, 128], [-180, 110], [0, 95]], 14);           /* mountain village -> housing */
    roadPath([[-140, 684], [-100, 560], [-60, 464]], 18);        /* beach -> town */
    roadPath([[790, -90], [650, 80], [540, 250], [452, 330]], 20); /* farm plateau -> city */
    roadPath([[150, -150], [80, -20], [0, 60]], 14);             /* lake -> housing */
    roadPath([[580, 380], [620, 500], [660, 600]], 16);          /* east hamlet -> port */
    /* v8 intercity highways to the new towns + second airport */
    roadPath([[-40, 396], [0, 300], [60, 205], [180, 90], [300, -30]], 22); /* town-Kestrel-Lakeview */
    roadPath([[300, -30], [470, -10], [700, 20], [790, -90]], 22);          /* Lakeview-Eastfield Regional */
    roadPath([[700, 20], [650, 180], [580, 380]], 18);                       /* Eastfield-east hamlet */
    roadPath([[-40, 430], [-260, 360], [-650, 250]], 20);                    /* town-Westmere */
    roadPath([[-650, 250], [-560, 150], [-430, 40]], 16);                    /* Westmere-Northwatch */
    roadPath([[-430, 40], [-306, 128], [-120, 180], [60, 205]], 16);         /* Northwatch-Kestrel */
    roadPath([[-260, 446], [-360, 520], [-420, 610], [-430, 640]], 18);      /* town-Southgarden-airport W */
    roadPath([[-420, 610], [-300, 660], [-140, 684]], 16);                   /* Southgarden-beach */
    roadPath([[60, 205], [150, 310], [330, 330]], 20);                       /* Kestrel-city */
    /* town main streets (houses face these in landmarks) */
    [[300, -30], [60, 205], [-650, 250], [-430, 40], [-420, 610], [700, 20]].forEach(function (t) {
      road(t[0], t[1], 210, 18);
      road(t[0], t[1], 18, 130);
    });

    /* --- street lamps: main street, quay, back lane, hamlet greens --- */
    var lampGlowMat = new THREE.MeshBasicMaterial({
      map: SD.tex.blob, transparent: true, depthWrite: false,
      color: 0xffc37a, blending: THREE.AdditiveBlending, opacity: sunset ? 0.9 : 0.35
    });
    var bulbMat = new THREE.MeshStandardMaterial({
      color: 0x443311, emissive: 0xffb75e, emissiveIntensity: 2.4
    });
    function lamp(lx, lz) {
      var ly = designHeight(lx, lz);
      col.add(SD.mat.metal, new THREE.CylinderGeometry(0.22, 0.32, 11, 6),
        mat4(lx, ly + 5.5, lz));
      col.add(bulbMat, new THREE.SphereGeometry(0.75, 10, 8), mat4(lx, ly + 11.2, lz));
      var glow = new THREE.Sprite(lampGlowMat);
      glow.scale.set(11, 11, 1);
      var gmp = mapPoint(lx, lz);
      glow.position.set(gmp[0], heightAt(gmp[0], gmp[1]) + 11.2, gmp[1]);
      group.add(glow);
    }
    for (var li = 0; li < 13; li++) lamp(-384 + li * 64, 430 + (li % 2 ? 11 : -11));
    for (li = 0; li < 16; li++) lamp(-420 + li * 82, 640 + (li % 2 ? -17 : 17));
    for (li = 0; li < 7; li++) lamp(-300 + li * 100, 362 + (li % 2 ? 8 : -8));
    HAMLETS.forEach(function (h) { lamp(h.x, h.z); });

    /* --- power poles + sagging cables, main street and quay --- */
    var cableMat = new THREE.LineBasicMaterial({ color: 0x22262a, transparent: true, opacity: 0.75 });
    function powerLine(z, x0, x1, step) {
      var pts = [];
      for (var px = x0; px <= x1; px += step) {
        var py = designHeight(px, z);
        col.add(SD.mat.darkWood, new THREE.CylinderGeometry(0.32, 0.44, 17, 6),
          mat4(px, py + 8.5, z));
        col.add(SD.mat.darkWood, new THREE.BoxGeometry(6.4, 0.4, 0.4),
          mat4(px, py + 16.2, z));
        var pmp = mapPoint(px, z);
        pts.push(new THREE.Vector3(pmp[0], heightAt(pmp[0], pmp[1]) + 16.2, pmp[1]));
      }
      [-2.8, 2.8].forEach(function (off) {
        var line = [];
        for (var ci = 0; ci < pts.length - 1; ci++) {
          for (var s = 0; s <= 8; s++) {
            var t = s / 8;
            var p = pts[ci].clone().lerp(pts[ci + 1], t);
            p.x += off; p.y -= Math.sin(t * Math.PI) * 2.6;
            line.push(p);
          }
        }
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line), cableMat));
      });
    }
    powerLine(414, -372, 372, 82);
    powerLine(618, -380, 820, 100);

    /* --- parked cars along the streets --- */
    var carMats = [SD.mat.planeTeal, SD.mat.planeAccent, SD.mat.trim, SD.mat.plaster[9]];
    [[-210, 419, 0], [-64, 441, Math.PI], [238, 419, 0], [318, 441, Math.PI],
     [-168, 624, 0], [92, 656, Math.PI], [262, 624, 0]].forEach(function (cp, ci) {
      var cy = designHeight(cp[0], cp[1]);
      var M = mat4(cp[0], cy + 0.4, cp[1], 0, cp[2], 0);
      function A(mat, geo, x, y, z, rx, ry, rz) {
        col.add(mat, geo, M.clone().multiply(mat4(x, y, z, rx, ry, rz)));
      }
      A(carMats[ci % carMats.length], new THREE.BoxGeometry(11.5, 2.6, 5.2), 0, 2.1, 0);
      A(SD.mat.glassDark, new THREE.BoxGeometry(6.2, 2.3, 4.7), -0.4, 4.4, 0);
      A(carMats[ci % carMats.length], new THREE.BoxGeometry(6.6, 0.5, 5), -0.4, 5.75, 0);
      [[-3.8, -2.45], [3.8, -2.45], [-3.8, 2.45], [3.8, 2.45]].forEach(function (wp) {
        A(SD.mat.tyre, new THREE.CylinderGeometry(1.25, 1.25, 0.9, 12),
          wp[0], 1.25, wp[1], Math.PI / 2, 0, 0);
      });
      A(SD.mat.glassLit, new THREE.BoxGeometry(0.4, 0.8, 3.6), 5.8, 2.3, 0);
    });

    /* --- fields north of the back lane + hamlet plots --- */
    for (var fi = 0; fi < 7; fi++) {
      var fx = -420 + fi * 118 + (r() - 0.5) * 30, fz = 252 + (r() - 0.5) * 36;
      var field = new THREE.Mesh(new THREE.PlaneGeometry(96, 58), SD.mat.crop);
      field.rotation.x = -Math.PI / 2;
      field.rotation.z = (r() - 0.5) * 0.24;
      var fmp = mapPoint(fx, fz);
      field.position.set(fmp[0], heightAt(fmp[0], fmp[1]) + 0.42, fmp[1]);
      field.receiveShadow = true;
      group.add(field);
    }
    HAMLETS.forEach(function (h) {
      var plot = new THREE.Mesh(new THREE.PlaneGeometry(64, 44), SD.mat.crop);
      plot.rotation.x = -Math.PI / 2;
      plot.rotation.z = r() * 0.8;
      var pmp3 = mapPoint(h.x + 78, h.z + 34);
      plot.position.set(pmp3[0], heightAt(pmp3[0], pmp3[1]) + 0.42, pmp3[1]);
      plot.receiveShadow = true;
      group.add(plot);
    });

    /* --- harbour: longer pier, posts, crates, more boats --- */
    var pier = new THREE.Mesh(new THREE.BoxGeometry(210, 2.2, 13), SD.mat.wood);
    var pierMp = mapPoint(-40, 744);
    pier.position.set(pierMp[0], 2.2, pierMp[1]);
    pier.castShadow = true;
    group.add(pier);
    for (var ppi = 0; ppi < 9; ppi++) {
      col.add(SD.mat.darkWood, new THREE.CylinderGeometry(0.55, 0.65, 7, 6),
        mat4(-138 + ppi * 24.5, 0.4, 749.5));
      col.add(SD.mat.darkWood, new THREE.CylinderGeometry(0.55, 0.65, 7, 6),
        mat4(-138 + ppi * 24.5, 0.4, 738.5));
    }
    for (var pci = 0; pci < 7; pci++) {
      col.add(SD.mat.wood, new THREE.BoxGeometry(4.2, 4.2, 4.2),
        mat4(-128 + pci * 26 + (r() - 0.5) * 8, 5.4, 744 + (r() - 0.5) * 5, 0, r() * 0.8, 0));
    }
    var boats = [];
    for (var bi = 0; bi < 9; bi++) {
      var boat = new THREE.Group();
      var hull = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.1, 13, 8),
        bi % 3 === 0 ? SD.mat.planeTeal : SD.mat.planeAccent);
      hull.rotation.z = Math.PI / 2;
      hull.scale.z = 0.55;
      hull.castShadow = true;
      boat.add(hull);
      var cabin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.6, 3.4), SD.mat.trim);
      cabin.position.set(-2.4, 2.2, 0);
      boat.add(cabin);
      var mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 15, 5), SD.mat.darkWood);
      mast.position.y = 7;
      boat.add(mast);
      var sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0); sailShape.lineTo(0, 12.5); sailShape.lineTo(6.4, 0.8); sailShape.closePath();
      var sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape),
        new THREE.MeshStandardMaterial({ color: 0xf2ead6, side: THREE.DoubleSide, roughness: 0.9 }));
      sail.position.set(0.3, 1.6, 0);
      boat.add(sail);
      var bmp = mapPoint(-190 + bi * 46 + (r() - 0.5) * 18, 776 + (r() - 0.5) * 40);
      boat.position.set(bmp[0], 1.1, bmp[1]);
      boat.rotation.y = r() * 6.3;
      boat.userData.bobPhase = r() * 6.3;
      group.add(boat);
      boats.push(boat);
    }

    col.build(group);
    scene.add(group);
    return { group: group, smokeSources: smokeSources, boats: boats, houseCount: spots.length };
  }


  /* ---------- lighthouse ---------- */
  function buildLighthouse(scene, sunset) {
    var g = new THREE.Group();
    var lmp = mapPoint(640, 470);
    var x = lmp[0], z = lmp[1], y = Math.max(heightAt(x, z), 2);
    var stripeA = new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.85 });
    var stripeB = new THREE.MeshStandardMaterial({ color: 0xa84a38, roughness: 0.85 });
    for (var i = 0; i < 5; i++) {
      var seg = new THREE.Mesh(
        new THREE.CylinderGeometry(6.4 - i * 0.55, 7 - i * 0.55, 9, 14),
        i % 2 ? stripeB : stripeA);
      seg.position.y = 4.5 + i * 9;
      seg.castShadow = true;
      g.add(seg);
    }
    var gallery = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 1.1, 14), SD.mat.metal);
    gallery.position.y = 45.6;
    g.add(gallery);
    var lampMat = new THREE.MeshStandardMaterial({
      color: 0x554411, emissive: 0xffc36b, emissiveIntensity: sunset ? 3.2 : 1.6, roughness: 0.3
    });
    var lamp = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 5.4, 10), lampMat);
    lamp.position.y = 49;
    g.add(lamp);
    var cap = new THREE.Mesh(new THREE.ConeGeometry(4.6, 4.6, 12), SD.mat.roof);
    cap.position.y = 54;
    g.add(cap);
    var beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd9a0, transparent: true, opacity: sunset ? 0.20 : 0.08,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false
    });
    var beam = new THREE.Mesh(new THREE.ConeGeometry(26, 340, 18, 1, true), beamMat);
    beam.rotation.z = Math.PI / 2 - 0.045;
    beam.position.set(172, 49, 0);
    var beamPivot = new THREE.Group();
    beamPivot.add(beam);
    beamPivot.position.y = 0;
    g.add(beamPivot);
    g.position.set(x, y, z);
    scene.add(g);
    blobShadow(scene, x, y + 0.3, z, 34);
    return { group: g, beamPivot: beamPivot, lampWorld: new THREE.Vector3(x, y + 49, z) };
  }

  /* ---------- runway + hangar ---------- */
  function buildRunway(scene, sunset) {
    var g = new THREE.Group();
    var strip = new THREE.Mesh(new THREE.PlaneGeometry(RUNWAY.len, RUNWAY.wid), SD.mat.runway);
    strip.rotation.x = -Math.PI / 2;
    strip.rotation.z = Math.PI / 2;
    strip.position.set(RUNWAY.x, RUNWAY.h + 0.35, RUNWAY.z);
    strip.receiveShadow = true;
    g.add(strip);
    /* v5 airport plain: mown clearing, huge apron, parallel taxiway
       with yellow centreline + connectors, blast pads, threshold
       numbers, PAPI + approach light bars — the airport must read
       instantly from the air and sit alone on its own flat. */
    function flatPlane(w, d, mat, x, z, y) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y, z);
      m.receiveShadow = true;
      g.add(m);
      return m;
    }
    flatPlane(980, 250, new THREE.MeshStandardMaterial({ color: 0x6d9455, roughness: 1 }),
      0, RUNWAY.z - 18, RUNWAY.h + 0.12);                       /* clearing */
    flatPlane(760, 92, SD.mat.asphalt, 10, RUNWAY.z - 78, RUNWAY.h + 0.3); /* apron */
    flatPlane(760, 20, SD.mat.asphalt, 10, RUNWAY.z - 42, RUNWAY.h + 0.34); /* taxiway */
    var taxiLine = new THREE.MeshBasicMaterial({ color: 0xe8b93e });
    flatPlane(760, 1.6, taxiLine, 10, RUNWAY.z - 42, RUNWAY.h + 0.52);
    [-300, -110, 90, 290].forEach(function (cx) {               /* connectors */
      flatPlane(18, 46, SD.mat.asphalt, cx, RUNWAY.z - 24, RUNWAY.h + 0.32);
      flatPlane(1.6, 46, taxiLine, cx, RUNWAY.z - 24, RUNWAY.h + 0.54);
    });
    [-1, 1].forEach(function (side) {                           /* blast pads */
      flatPlane(70, RUNWAY.wid + 10, SD.mat.asphalt,
        side * (RUNWAY.len / 2 + 34), RUNWAY.z, RUNWAY.h + 0.28);
    });
    /* threshold numbers 09 / 27 as painted canvas planes */
    [['09', -RUNWAY.len / 2 + 52, Math.PI / 2], ['27', RUNWAY.len / 2 - 52, -Math.PI / 2]]
      .forEach(function (n) {
        var c = document.createElement('canvas'); c.width = 128; c.height = 128;
        var g2 = c.getContext('2d');
        g2.fillStyle = 'rgba(245,243,235,0.95)';
        g2.font = 'bold 92px sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
        g2.fillText(n[0], 64, 68);
        var tex = new THREE.CanvasTexture(c);
        var m = new THREE.Mesh(new THREE.PlaneGeometry(44, 44),
          new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
        m.rotation.set(-Math.PI / 2, 0, n[2]);
        m.position.set(n[1], RUNWAY.h + 0.62, RUNWAY.z);
        m.renderOrder = 3;
        g.add(m);
      });
    /* PAPI boxes + approach light bars on both finals (clear ground) */
    var papiW = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffffff, emissiveIntensity: 2.2 });
    var papiR = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff3322, emissiveIntensity: 2.2 });
    [-1, 1].forEach(function (side) {
      for (var pi = 0; pi < 4; pi++) {
        var pb = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.2), pi < 2 ? papiW : papiR);
        pb.position.set(side * (RUNWAY.len / 2 - 120), RUNWAY.h + 1.6,
          RUNWAY.z - RUNWAY.wid / 2 - 9 - pi * 5);
        g.add(pb);
      }
      for (var ai = 1; ai <= 6; ai++) {
        var ax = side * (RUNWAY.len / 2 + 60 + ai * 46);
        var bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 26),
          new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff2cc, emissiveIntensity: 2.6 }));
        bar.position.set(ax, Math.max(heightAt(ax, RUNWAY.z), 1) + 2.2, RUNWAY.z);
        g.add(bar);
        var post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 4.4, 5), SD.mat.metal);
        post.position.set(ax, bar.position.y - 2.4, RUNWAY.z);
        g.add(post);
      }
    });
    /* perimeter fence posts + service road ring */
    flatPlane(900, 10, SD.mat.dirt, 0, RUNWAY.z + 92, RUNWAY.h + 0.2);
    for (var fi2 = -440; fi2 <= 440; fi2 += 40) {
      [-118, 86].forEach(function (fz) {
        var fp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 5.5, 5), SD.mat.metal);
        fp.position.set(fi2, RUNWAY.h + 2.7, RUNWAY.z + fz);
        g.add(fp);
      });
    }
    /* edge lights */
    var lightMat = new THREE.MeshStandardMaterial({
      color: 0x332211, emissive: 0xffc36b, emissiveIntensity: 2.6
    });
    for (var i = 0; i <= 18; i++) {
      [-1, 1].forEach(function (side) {
        var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 6), lightMat);
        bulb.position.set(-RUNWAY.len / 2 + i * (RUNWAY.len / 18), RUNWAY.h + 1.6, RUNWAY.z + side * (RUNWAY.wid / 2 + 3));
        g.add(bulb);
        var post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.6, 5), SD.mat.metal);
        post.position.set(bulb.position.x, RUNWAY.h + 0.8, bulb.position.z);
        g.add(post);
      });
    }
    /* hangar */
    var hangar = new THREE.Group();
    var hw = 64, hd = 44, hh = 17;
    var walls = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, hd), SD.mat.plaster[3]);
    walls.position.y = hh / 2;
    walls.castShadow = true; walls.receiveShadow = true;
    hangar.add(walls);
    [-1, 1].forEach(function (side) {
      var slab = new THREE.Mesh(new THREE.BoxGeometry(hw + 3, 0.5, hd * 0.62), SD.mat.roof);
      slab.position.set(0, hh + 5.4, side * hd * 0.24);
      slab.rotation.x = side * 0.5;
      slab.castShadow = true;
      hangar.add(slab);
    });
    var doorM = new THREE.Mesh(new THREE.BoxGeometry(38, 13.5, 0.5), SD.mat.metal);
    doorM.position.set(0, 6.8, hd / 2 + 0.3);
    hangar.add(doorM);
    for (var s = 0; s < 7; s++) {
      var rib = new THREE.Mesh(new THREE.BoxGeometry(38, 0.35, 0.3), SD.mat.darkWood);
      rib.position.set(0, 1.6 + s * 1.9, hd / 2 + 0.65);
      hangar.add(rib);
    }
    hangar.position.set(150, RUNWAY.h, RUNWAY.z - 96);
    g.add(hangar);
    blobShadow(g, 150, RUNWAY.h + 0.4, RUNWAY.z - 96, 92);
    /* crates + drums + windsock */
    var r = SD.rng(424);
    for (var ci = 0; ci < 8; ci++) {
      var crate = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.4, 4.4), SD.mat.wood);
      crate.position.set(96 + r() * 30, RUNWAY.h + 2.2 + (ci > 5 ? 4.4 : 0), RUNWAY.z - 58 + r() * 14);
      crate.rotation.y = r() * 0.8;
      crate.castShadow = true;
      g.add(crate);
    }
    for (var di = 0; di < 5; di++) {
      var drum = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 4.6, 10), SD.mat.planeTeal);
      drum.position.set(196 + di * 4.4, RUNWAY.h + 2.3, RUNWAY.z - 62);
      drum.castShadow = true;
      g.add(drum);
    }
    var sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 19, 6), SD.mat.metal);
    sockPole.position.set(-190, RUNWAY.h + 9.5, RUNWAY.z - 40);
    g.add(sockPole);
    var sock = new THREE.Mesh(new THREE.ConeGeometry(2.1, 11, 9, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xd8763c, side: THREE.DoubleSide, roughness: 0.9 }));
    sock.rotation.z = Math.PI / 2.25;
    sock.position.set(-184.5, RUNWAY.h + 18.2, RUNWAY.z - 40);
    g.add(sock);
    scene.add(g);
    return { group: g, sock: sock };
  }

  /* ---------- forest, rocks, grass (v3 rework) ----------
     Five instanced species with real silhouettes: layered pines,
     umbrella pines, lumpy broadleaf canopies, flat-top acacias and
     leaning beach palms. Trunk+branches and canopy are separate
     instanced meshes sharing one transform per tree, so ~1,950
     trees cost ten draw calls. */
  function mergeParts(parts) {
    var pos = [], nor = [], uv = [], idx = [], base = 0;
    parts.forEach(function (part) {
      var g = part.geo.clone();
      if (part.m) g.applyMatrix4(part.m);
      var p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
      for (var i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        nor.push(n.getX(i), n.getY(i), n.getZ(i));
        uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
      }
      if (g.index) {
        for (var j = 0; j < g.index.count; j++) idx.push(base + g.index.getX(j));
      } else {
        for (var k = 0; k < p.count; k++) idx.push(base + k);
      }
      base += p.count;
      g.dispose();
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    out.setIndex(idx);
    return out;
  }
  function mat4(x, y, z, rx, ry, rz, sx, sy, sz) {
    /* design-space translations are deformed to the 20x map; small local
       offsets (house/tree/aircraft parts) pass through untouched */
    if (!SD._rawCoords && Math.hypot(x, z) > 95) {
      var mp = mapPoint(x, z);
      x = mp[0]; z = mp[1]; /* y unchanged: heightAt(mp) === designHeight(x,z) */
    }
    var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0));
    return new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), q,
      new THREE.Vector3(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
  }
  /* radial jitter so no two canopy layers read as perfect cones */
  function jitterRadial(geo, amt, seed) {
    var p = geo.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      var ang = Math.atan2(z, x);
      var n = hash(Math.round((ang + Math.PI) * 7.3) + seed, Math.round(y * 1.7) + seed * 3);
      var s = 1 + (n - 0.5) * 2 * amt;
      p.setXYZ(i, x * s, y + (hash(i, seed) - 0.5) * amt * 3.2, z * s);
    }
    geo.computeVertexNormals();
    return geo;
  }
  function blobGeo(radius, seed) {
    var g = new THREE.SphereGeometry(radius, 8, 6);
    var p = g.attributes.position;
    var v = new THREE.Vector3();
    for (var i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i), p.getZ(i));
      var n = fbm(v.x * 0.22 + seed, (v.y + v.z) * 0.22 - seed, 3);
      v.multiplyScalar(0.82 + n * 0.42);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  }
  function branchGeo(len, rBase, tilt, yaw, x, y, z) {
    var g = new THREE.CylinderGeometry(rBase * 0.45, rBase, len, 6);
    g.translate(0, len / 2, 0);
    return { geo: g, m: mat4(x, y, z, 0, yaw, tilt) };
  }

  /* --- species geometry builders (unit tree, ground at y=0) --- */
  function pineTrunkGeo(h) {
    var parts = [
      { geo: new THREE.CylinderGeometry(0.5, 1.25, h, 7), m: mat4(0, h / 2, 0) },
      { geo: new THREE.CylinderGeometry(1.15, 1.9, 2.6, 7), m: mat4(0, 1.1, 0) } /* root flare */
    ];
    for (var i = 0; i < 7; i++) {
      var t = i / 7;
      parts.push(branchGeo(5.5 - t * 3.2, 0.30 - t * 0.13, 1.15 + t * 0.25, i * 2.4,
        0, h * (0.42 + t * 0.5), 0));
    }
    return mergeParts(parts);
  }
  function pineCanopyGeo(layers, baseR, y0, y1, seed) {
    var parts = [];
    for (var i = 0; i < layers; i++) {
      var t = layers === 1 ? 0 : i / (layers - 1);
      var r = baseR * (1 - t * 0.80) + 0.9;
      var y = y0 + (y1 - y0) * t;
      var skirt = new THREE.ConeGeometry(r, 5.2 - t * 1.6, 9, 1, true);
      jitterRadial(skirt, 0.16, seed + i * 11);
      parts.push({ geo: skirt, m: mat4(0, y, 0, 0, i * 0.7, 0, 1, 1, 1) });
      /* drooping needle pad under each skirt rim */
      var pad = new THREE.ConeGeometry(r * 0.94, 2.0, 9, 1, true);
      jitterRadial(pad, 0.20, seed + i * 23 + 5);
      parts.push({ geo: pad, m: mat4(0, y - 2.1, 0, Math.PI, i * 1.3, 0, 1, 1, 1) });
    }
    var tip = new THREE.ConeGeometry(1.7, 7.5, 8);
    jitterRadial(tip, 0.13, seed + 99);
    parts.push({ geo: tip, m: mat4(0, y1 + 4.4, 0) });
    return mergeParts(parts);
  }
  function broadTrunkGeo(h, spread) {
    var parts = [
      { geo: new THREE.CylinderGeometry(0.85, 1.7, h, 8), m: mat4(0, h / 2, 0) },
      { geo: new THREE.CylinderGeometry(1.5, 2.3, 3.0, 8), m: mat4(0, 1.3, 0) }
    ];
    for (var i = 0; i < 5; i++) {
      parts.push(branchGeo(spread * (0.85 + hash(i, 7) * 0.4), 0.52, 0.62 + hash(i, 13) * 0.4,
        i * 1.256 + 0.4, 0, h * (0.78 + hash(i, 3) * 0.18), 0));
    }
    return mergeParts(parts);
  }
  function broadCanopyGeo(flat, seed) {
    var parts = [];
    var blobs = [
      [0, 21.5, 0, 9.2], [-6.4, 18.6, 2.2, 6.8], [6.6, 19.0, -1.8, 7.0],
      [-3.4, 19.8, -6.2, 6.2], [3.8, 20.4, 6.0, 6.4], [0.6, 24.6, 0.8, 6.6],
      [-8.2, 17.4, -3.6, 5.2], [8.4, 17.8, 3.8, 5.4]
    ];
    blobs.forEach(function (b, i) {
      parts.push({
        geo: blobGeo(b[3], seed + i * 17),
        m: mat4(b[0] * (flat ? 1.35 : 1), flat ? 20.5 + (b[1] - 20.5) * 0.34 : b[1],
          b[2] * (flat ? 1.35 : 1), 0, i * 1.1, 0, 1, flat ? 0.42 : 0.74, 1)
      });
    });
    return mergeParts(parts);
  }
  function palmTrunkGeo() {
    var parts = [];
    var x = 0, y = 0;
    for (var i = 0; i < 7; i++) {
      var segH = 4.6, lean = 0.06 + i * 0.045;
      var seg = new THREE.CylinderGeometry(0.62 - i * 0.035, 0.78 - i * 0.035, segH + 0.7, 7);
      parts.push({ geo: seg, m: mat4(x, y + segH / 2, 0, 0, 0, -lean) });
      x += Math.sin(lean) * segH;
      y += Math.cos(lean) * segH;
    }
    /* coconut cluster under the crown */
    for (var c = 0; c < 6; c++) {
      var ang = c * 1.05;
      parts.push({
        geo: new THREE.SphereGeometry(0.85, 7, 6),
        m: mat4(x + Math.cos(ang) * 1.15, y - 0.7, Math.sin(ang) * 1.15)
      });
    }
    return { geo: mergeParts(parts), crownX: x, crownY: y };
  }
  function palmFrondGeo(crownX, crownY) {
    var parts = [];
    for (var i = 0; i < 11; i++) {
      var len = 15.5 + hash(i, 31) * 4.5;
      var frond = new THREE.PlaneGeometry(len, 5.6, 8, 1);
      var p = frond.attributes.position;
      for (var v = 0; v < p.count; v++) {
        var fx = p.getX(v) + len / 2; /* 0 at base */
        var t = fx / len;
        p.setXYZ(v, fx, p.getY(v) * (1 - t * 0.55), Math.sin(t * Math.PI) * 2.6 - t * t * 6.4);
      }
      frond.computeVertexNormals();
      var tilt = -0.5 - hash(i, 47) * 0.75; /* lift then droop via bend */
      var m = new THREE.Matrix4().makeRotationY(i * (Math.PI * 2 / 11) + hash(i, 53) * 0.4)
        .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2 - tilt * 0.42));
      m.setPosition(crownX, crownY + 0.4, 0);
      parts.push({ geo: frond, m: m });
    }
    /* dry skirt of dead fronds hanging below the crown */
    for (var d = 0; d < 6; d++) {
      var dead = new THREE.PlaneGeometry(9.5, 3.6, 5, 1);
      var dp = dead.attributes.position;
      for (var dv = 0; dv < dp.count; dv++) {
        var dx = dp.getX(dv) + 4.75;
        dp.setXYZ(dv, dx, dp.getY(dv), -(dx / 9.5) * (dx / 9.5) * 5.2);
      }
      dead.computeVertexNormals();
      var dm = new THREE.Matrix4().makeRotationY(d * 1.05 + 0.3)
        .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2 + 0.85));
      dm.setPosition(crownX, crownY - 0.9, 0);
      parts.push({ geo: dead, m: dm });
    }
    return mergeParts(parts);
  }

  function buildVegetation(scene) {
    var r = SD.rng(13579);
    SD.LOD_ITEMS = SD.LOD_ITEMS || [];
    function registerLOD(mesh, pts, maxDist, shadowDist, maxAlt) {
      var cx = 0, cz = 0;
      pts.forEach(function (q) { cx += q[0]; cz += q[2]; });
      if (pts.length) { cx /= pts.length; cz /= pts.length; }
      mesh.userData.lod = { x: cx, z: cz, maxDist: maxDist, shadowDist: shadowDist, maxAlt: maxAlt || 1e9 };
      SD.LOD_ITEMS.push(mesh);
    }
    var dummy = new THREE.Object3D();
    var col = new THREE.Color();
    function slopeAt(x, z, design) {
      var d = 7;
      if (design) {
        return Math.max(
          Math.abs(designHeight(design[0] + d, design[1]) - designHeight(design[0] - d, design[1])),
          Math.abs(designHeight(design[0], design[1] + d) - designHeight(design[0], design[1] - d))) / (2 * d * WORLD_SCALE);
      }
      return Math.max(
        Math.abs(heightAt(x + d, z) - heightAt(x - d, z)),
        Math.abs(heightAt(x, z + d) - heightAt(x, z - d))) / (2 * d);
    }
    function clearOfTown(x, z, design) {
      if (Math.abs(z - RUNWAY.z) < 105 && Math.abs(x - RUNWAY.x) < 470) return false; /* airport */
      var dp = design || designPoint(x, z), dx = dp[0], dz = dp[1]; /* design-space zone boxes */
      if (dz > 350 && dz < 505 && dx > -285 && dx < 215) return false;       /* town */
      if (dz > 225 && dz < 445 && dx > 185 && dx < 490) return false;        /* city */
      if (dx > 450 && dz > 450) return false;                                /* port+industry */
      if (Math.abs(dz - 640) < 16 && dx > -520 && dx < 920) return false;    /* south arterial */
      if (dz > 640 && dz < 800 && dx > -480 && dx < 240) return false;       /* beach resort */
      if (Math.abs(dz - 268) < 14 && dx > -680 && dx < 680) return false;    /* rail corridor */
      if (Math.abs(dx - 150) < 26 && dz > -320 && dz < 60) return false;     /* lake+river */
      var clearBoxes = [[300, -30, 135, 82], [60, 205, 135, 78], [-650, 250, 130, 82],
        [-430, 40, 125, 78], [-420, 610, 130, 72], [700, 20, 140, 82],
        [790, -90, 300, 70], [-60, 196, 175, 48], [-650, 330, 165, 44],
        [-430, 115, 155, 42], [-420, 545, 165, 44]];
      for (var bi2 = 0; bi2 < clearBoxes.length; bi2++) {
        var cb = clearBoxes[bi2];
        if (Math.abs(dx - cb[0]) < cb[2] && Math.abs(dz - cb[1]) < cb[3]) return false;
      }
      for (var ci = 0; ci < SETTLEMENT_CLEAR.length; ci++) {
        var c = SETTLEMENT_CLEAR[ci];
        var dx = x - c[0], dz = z - c[1];
        if (dx * dx + dz * dz < c[2] * c[2]) return false;                   /* hamlets/farms */
      }
      return true;
    }
    function scatter(count, accept) {
      /* sample in DESIGN space: height is exact there and mapPoint is
         cheap, avoiding thousands of Newton inverse evaluations */
      var pts = [];
      var guard = 0;
      while (pts.length < count && guard++ < count * 60) {
        var dx = (r() - 0.5) * 2600, dz = (r() - 0.5) * 2400 + 80;
        var h = designHeight(dx, dz);
        var mp = mapPoint(dx, dz);
        if (!accept(mp[0], mp[1], h, [dx, dz])) continue;
        pts.push([mp[0], h, mp[1]]);
      }
      return pts;
    }
    var palm = palmTrunkGeo();
    var species = [
      { /* tall layered pine — the high slopes */
        trunk: pineTrunkGeo(30), canopy: pineCanopyGeo(6, 8.6, 13, 33, 101),
        mat: SD.mat.pineFoliage, n: 1320, hMin: 15, hMax: 188, maxSlope: 0.95,
        hue: [0.325, 0.365], sat: [0.30, 0.46], lit: [0.24, 0.37], sMin: 0.72, sMax: 1.42
      },
      { /* umbrella pine — mid slopes, wider flat layers */
        trunk: pineTrunkGeo(24), canopy: pineCanopyGeo(4, 10.6, 15, 26, 202),
        mat: SD.mat.pineFoliage, n: 860, hMin: 9, hMax: 152, maxSlope: 0.85,
        hue: [0.315, 0.355], sat: [0.32, 0.48], lit: [0.26, 0.39], sMin: 0.7, sMax: 1.3
      },
      { /* broadleaf — valleys and village fringe */
        trunk: broadTrunkGeo(13, 10.5), canopy: broadCanopyGeo(false, 303),
        mat: SD.mat.broadFoliage, n: 1040, hMin: 4.5, hMax: 118, maxSlope: 0.7,
        hue: [0.255, 0.315], sat: [0.34, 0.52], lit: [0.28, 0.42], sMin: 0.68, sMax: 1.34
      },
      { /* flat-top acacia — low warm ground */
        trunk: broadTrunkGeo(15, 12.5), canopy: broadCanopyGeo(true, 404),
        mat: SD.mat.broadFoliage, n: 580, hMin: 4.5, hMax: 78, maxSlope: 0.6,
        hue: [0.235, 0.29], sat: [0.36, 0.54], lit: [0.30, 0.44], sMin: 0.66, sMax: 1.22
      },
      { /* beach palm — the shoreline band */
        trunk: palm.geo, canopy: palmFrondGeo(palm.crownX, palm.crownY),
        mat: SD.mat.palmFrond, n: 520, hMin: 2.1, hMax: 16, maxSlope: 0.38,
        hue: [0.29, 0.34], sat: [0.36, 0.52], lit: [0.30, 0.44], sMin: 0.72, sMax: 1.28
      }
    ];
    species.forEach(function (sp, si) {
      var pts = scatter(sp.n, function (x, z, h, design) {
        if (h < sp.hMin || h > sp.hMax || !clearOfTown(x, z, design)) return false;
        if (slopeAt(x, z, design) > sp.maxSlope) return false;
        /* groves: dense inside noise patches, sparse strays outside */
        var grove = fbm(x * 0.0021 + si * 13.7, z * 0.0021 - si * 7.1, 3);
        var edge = fbm(x * 0.011 + si * 3, z * 0.011, 2);
        return grove > 0.46 ? edge > 0.30 : r() < 0.10;
      });
      /* LOD: split each species into quadrants so far forest can drop
         shadows/detail while near forest stays full. */
      var quads = [[], [], [], []];
      pts.forEach(function (q) { quads[(q[0] >= 0 ? 1 : 0) + (q[2] >= 0 ? 2 : 0)].push(q); });
      quads.forEach(function (qpts) {
      if (!qpts.length) return;
      var trunks = new THREE.InstancedMesh(sp.trunk, SD.mat.bark, qpts.length);
      var canopy = new THREE.InstancedMesh(sp.canopy, sp.mat, qpts.length);
      qpts.forEach(function (p, i) {
        var s = sp.sMin + r() * (sp.sMax - sp.sMin);
        dummy.position.set(p[0], p[1] - 0.6, p[2]);
        dummy.rotation.set((r() - 0.5) * 0.055, r() * Math.PI * 2, (r() - 0.5) * 0.055);
        dummy.scale.set(s * (0.88 + r() * 0.28), s * (0.88 + r() * 0.34), s * (0.88 + r() * 0.28));
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        canopy.setMatrixAt(i, dummy.matrix);
        col.setHSL(
          sp.hue[0] + r() * (sp.hue[1] - sp.hue[0]),
          sp.sat[0] + r() * (sp.sat[1] - sp.sat[0]),
          sp.lit[0] + r() * (sp.lit[1] - sp.lit[0]));
        if (si === 2 && r() < 0.035) col.setHSL(0.075, 0.52, 0.38); /* autumn accent */
        canopy.setColorAt(i, col);
        col.setHSL(0.07, 0.3, 0.42 + r() * 0.3);
        trunks.setColorAt(i, col);
      });
      trunks.castShadow = true;
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      registerLOD(trunks, qpts, 12500, 3400);
      registerLOD(canopy, qpts, 12500, 3400);
      scene.add(trunks);
      scene.add(canopy);
      });
    });

    /* ---- undergrowth: lumpy bushes, fallen logs, rocks, grass ---- */
    var bushGeo = mergeParts([
      { geo: blobGeo(2.9, 505), m: mat4(0, 1.9, 0, 0, 0, 0, 1, 0.72, 1) },
      { geo: blobGeo(2.0, 606), m: mat4(2.1, 1.4, 0.9, 0, 1.2, 0, 1, 0.7, 1) },
      { geo: blobGeo(1.8, 707), m: mat4(-2.0, 1.3, -0.8, 0, 2.4, 0, 1, 0.7, 1) }
    ]);
    var bushPts = scatter(1180, function (x, z, h) {
      return h > 3.5 && h < 140 && clearOfTown(x, z, arguments[3]);
    });
    var bushes = new THREE.InstancedMesh(bushGeo, SD.mat.broadFoliage, bushPts.length);
    bushPts.forEach(function (p, i) {
      var s = 0.65 + r() * 1.25;
      dummy.position.set(p[0], p[1] - 0.3, p[2]);
      dummy.rotation.set(0, r() * Math.PI * 2, 0);
      dummy.scale.set(s, s * (0.8 + r() * 0.4), s);
      dummy.updateMatrix();
      bushes.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.26 + r() * 0.07, 0.36 + r() * 0.18, 0.26 + r() * 0.16);
      bushes.setColorAt(i, col);
    });
    bushes.castShadow = true;
    bushes.receiveShadow = true;
    registerLOD(bushes, bushPts, 5200, 2600, 560);
    scene.add(bushes);

    var logGeo = mergeParts([
      { geo: new THREE.CylinderGeometry(1.05, 1.3, 13, 8), m: mat4(0, 0, 0, 0, 0, Math.PI / 2) },
      { geo: new THREE.CylinderGeometry(0.32, 0.5, 4.2, 6), m: mat4(2.6, 1.0, 0, 0, 0, -0.8) }
    ]);
    var logPts = scatter(240, function (x, z, h) {
      return h > 8 && h < 150 && clearOfTown(x, z, arguments[3]) && slopeAt(x, z, arguments[3]) < 0.55;
    });
    var logs = new THREE.InstancedMesh(logGeo, SD.mat.bark, logPts.length);
    logPts.forEach(function (p, i) {
      var s = 0.7 + r() * 0.9;
      dummy.position.set(p[0], p[1] + 0.75 * s, p[2]);
      dummy.rotation.set(0, r() * Math.PI * 2, (r() - 0.5) * 0.12);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      logs.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.07, 0.28, 0.4 + r() * 0.28);
      logs.setColorAt(i, col);
    });
    logs.castShadow = true;
    logs.receiveShadow = true;
    registerLOD(logs, logPts, 4200, 2200, 480);
    scene.add(logs);

    var rockGeo = jitterRadial(new THREE.IcosahedronGeometry(2.8, 1), 0.24, 808);
    var rockPts = scatter(720, function (x, z, h) { return h > 0.5; });
    var rocks = new THREE.InstancedMesh(rockGeo, SD.mat.stone, rockPts.length);
    rockPts.forEach(function (p, i) {
      var s = 0.5 + r() * 1.9;
      dummy.position.set(p[0], p[1] + 0.7 * s, p[2]);
      dummy.rotation.set(r() * 3, r() * 3, r() * 3);
      dummy.scale.set(s, s * 0.68, s * (0.8 + r() * 0.4));
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.09, 0.08 + r() * 0.1, 0.5 + r() * 0.34);
      rocks.setColorAt(i, col);
    });
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    registerLOD(rocks, rockPts, 9000, 3000, 900);
    scene.add(rocks);

    var grassMat = new THREE.MeshStandardMaterial({
      map: SD.tex.grass, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 1
    });
    var grassPts = scatter(3000, function (x, z, h) {
      return h > 3.5 && h < 95 && Math.abs(z - RUNWAY.z) > 36 && clearOfTown(x, z, arguments[3]);
    });
    var grass = new THREE.InstancedMesh(new THREE.PlaneGeometry(5.5, 4.2), grassMat, grassPts.length * 2);
    grassPts.forEach(function (p, i) {
      for (var k = 0; k < 2; k++) {
        dummy.position.set(p[0], p[1] + 1.9, p[2]);
        dummy.rotation.set(0, k * Math.PI / 2 + r() * 0.5, 0);
        var s = 0.8 + r() * 0.8;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        grass.setMatrixAt(i * 2 + k, dummy.matrix);
        col.setHSL(0.25 + r() * 0.06, 0.4, 0.36 + r() * 0.22);
        grass.setColorAt(i * 2 + k, col);
      }
    });
    registerLOD(grass, grassPts, 3600, 0, 420);
    scene.add(grass);
  }

  /* ---------- clouds, birds, smoke ---------- */
  function buildAtmosphere(scene, smokeSources) {
    var r = SD.rng(24680);
    var clouds = [];
    var cloudMat = new THREE.SpriteMaterial({
      map: SD.tex.cloud, transparent: true, depthWrite: false, opacity: 0.85, fog: false
    });
    for (var i = 0; i < 26; i++) {
      var sp = new THREE.Sprite(cloudMat);
      var ang = r() * 6.3, rad = 2600 + r() * 9000;
      sp.position.set(Math.cos(ang) * rad, 520 + r() * 320, Math.sin(ang) * rad);
      var w = 620 + r() * 900;
      sp.scale.set(w, w * 0.36, 1);
      sp.userData.drift = 2.2 + r() * 3.4;
      scene.add(sp);
      clouds.push(sp);
    }
    /* valley mist sheets drifting through the forest canopy */
    var mistMat = new THREE.MeshBasicMaterial({
      map: SD.tex.cloud, transparent: true, depthWrite: false, opacity: 0.15
    });
    for (var m = 0; m < 13; m++) {
      var mist = new THREE.Mesh(new THREE.PlaneGeometry(620 + r() * 420, 260 + r() * 180), mistMat);
      mist.rotation.x = -Math.PI / 2;
      mist.rotation.z = r() * 3;
      var mx = (r() - 0.5) * 5200, mz = -1100 + (r() - 0.5) * 3600;
      mist.position.set(mx, Math.max(heightAt(mx, mz), 14) + 26 + r() * 34, mz);
      mist.renderOrder = 3;
      scene.add(mist);
    }
    /* low mist puffs caught between the tree crowns on the slopes */
    var puffMat = new THREE.SpriteMaterial({
      map: SD.tex.cloud, transparent: true, depthWrite: false, opacity: 0.13, color: 0xf2e8da
    });
    for (var pf = 0; pf < 22; pf++) {
      var puff = new THREE.Sprite(puffMat);
      var px2 = (r() - 0.5) * 5400, pz2 = -900 + (r() - 0.5) * 3700;
      var ph = heightAt(px2, pz2);
      if (ph < 12) continue;
      puff.position.set(px2, ph + 30 + r() * 26, pz2);
      var pw = 190 + r() * 260;
      puff.scale.set(pw, pw * 0.30, 1);
      scene.add(puff);
    }
    /* chimney smoke: soft sprite columns */
    var smokes = [];
    var smokeMat = new THREE.SpriteMaterial({
      map: SD.tex.cloud, transparent: true, depthWrite: false, opacity: 0.34, color: 0xd8d4cc
    });
    smokeSources.forEach(function (src) {
      for (var p = 0; p < 7; p++) {
        var s = new THREE.Sprite(smokeMat);
        s.userData = { src: src, phase: p / 7 };
        scene.add(s);
        smokes.push(s);
      }
    });
    /* birds: two flapping chevrons per bird, circling the harbour */
    var birds = [];
    var birdMat = new THREE.MeshBasicMaterial({ color: 0x2c3438, side: THREE.DoubleSide });
    for (var b = 0; b < 14; b++) {
      var bird = new THREE.Group();
      [-1, 1].forEach(function (side) {
        var wing = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.5), birdMat);
        wing.position.x = side * 2.3;
        wing.rotation.x = -Math.PI / 2;
        wing.userData.side = side;
        bird.add(wing);
      });
      bird.userData = { phase: r() * 6.3, rad: 420 + r() * 720, h: 140 + r() * 150, speed: 0.05 + r() * 0.05 };
      scene.add(bird);
      birds.push(bird);
    }
    return { clouds: clouds, smokes: smokes, birds: birds };
  }

  /* ---------- mail rings ---------- */
  SD.RING_SPOTS = [
    { x: -180, y: 165, z: 210, label: 'Harbour Gate' },
    { x: -520, y: 176, z: -60, label: 'Pine Shoulder' },
    { x: -330, y: 262, z: -430, label: 'Massif Crown' },
    { x: 160, y: 210, z: -560, label: 'North Ridge' },
    { x: 560, y: 226, z: -260, label: 'East Peak' },
    { x: 430, y: 190, z: 300, label: 'Lighthouse Turn' }
  ];
  SD.RING_SPOTS.forEach(function (spot) {
    var mp = mapPoint(spot.x, spot.z);
    spot.x = mp[0]; spot.z = mp[1]; spot.y += 22;
  });

  function buildRings(scene) {
    var rings = [];
    SD.RING_SPOTS.forEach(function (spot, i) {
      var g = new THREE.Group();
      var torus = new THREE.Mesh(
        new THREE.TorusGeometry(26, 1.7, 12, 44),
        new THREE.MeshStandardMaterial({
          color: 0x8a6a2a, emissive: 0xffb83e, emissiveIntensity: 1.15,
          roughness: 0.32, metalness: 0.75
        }));
      torus.castShadow = false;
      g.add(torus);
      var inner = new THREE.Mesh(
        new THREE.TorusGeometry(22.5, 0.55, 8, 40),
        new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.85 }));
      g.add(inner);
      /* guide beacon column so the next ring reads from far away */
      var beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(2.6, 4, 380, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffcf7a, transparent: true, opacity: 0.13,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        }));
      beacon.position.y = -190;
      g.add(beacon);
      var next = SD.RING_SPOTS[(i + 1) % SD.RING_SPOTS.length];
      g.position.set(spot.x, spot.y, spot.z);
      g.lookAt(next.x, next.y, next.z);
      g.userData = { spot: spot, torus: torus, beacon: beacon, index: i };
      scene.add(g);
      rings.push(g);
    });
    return rings;
  }

  SD.mergeParts = mergeParts;
  SD.mat4 = mat4;

  SD.buildWorld = function (scene, sunset) {
    sceneRef = scene;
    var perf = SD.perf = {};
    function stage(name, fn) {
      var t0 = performance.now(); var out = fn(); perf[name] = Math.round(performance.now() - t0); return out;
    }
    stage('sky', function () { buildSky(scene, sunset); });
    stage('terrain', function () { buildTerrain(scene); });
    var sea = stage('sea', function () { return buildSea(scene); });
    var village = stage('village', function () { return buildVillage(scene, sunset); });
    var lighthouse = stage('lighthouse', function () { return buildLighthouse(scene, sunset); });
    var runway = stage('runway', function () { return buildRunway(scene, sunset); });
    var landmarks = stage('landmarks', function () { return SD.buildLandmarks ? SD.buildLandmarks(scene, sunset) : null; });
    stage('vegetation', function () { buildVegetation(scene); });
    var atmo = stage('atmosphere', function () { return buildAtmosphere(scene, village.smokeSources); });
    var rings = stage('rings', function () { return buildRings(scene); });

    var world = {
      rings: rings,
      lighthouse: lighthouse,
      update: function (t, dt, wind, planePos) {
        sea.sea.material.normalMap.offset.set(t * 0.008, t * 0.005);
        sea.foams.forEach(function (f, i) {
          f.material.opacity = 0.62 + Math.sin(t * 0.9 + i * 2.1) * 0.22;
          var s = 1 + Math.sin(t * 0.55 + i * 1.7) * 0.006;
          f.scale.set(s, 0.08, s);
        });
        lighthouse.beamPivot.rotation.y = t * 0.42;
        runway.sock.rotation.y = Math.atan2(wind.x, wind.z) + Math.PI / 2;
        runway.sock.rotation.z = Math.PI / 2.25 + Math.sin(t * 2.6) * 0.08;
        village.boats.forEach(function (b) {
          b.position.y = 1.1 + Math.sin(t * 0.9 + b.userData.bobPhase) * 0.32;
          b.rotation.z = Math.sin(t * 0.7 + b.userData.bobPhase) * 0.045;
        });
        atmo.clouds.forEach(function (cl) {
          cl.position.x += cl.userData.drift * dt;
          if (cl.position.x > 13500) cl.position.x = -13500;
        });
        atmo.smokes.forEach(function (s) {
          var ph = (t * 0.055 + s.userData.phase) % 1;
          s.position.set(
            s.userData.src.x + ph * 26 + Math.sin(t * 0.8 + ph * 9) * 2.4,
            s.userData.src.y + ph * 34,
            s.userData.src.z + ph * 9);
          var sc = 6 + ph * 30;
          s.scale.set(sc, sc * 0.72, 1);
          s.material.opacity = 0.34;
        });
        atmo.birds.forEach(function (bird) {
          var u = bird.userData;
          var a = t * u.speed + u.phase;
          var hb = mapPoint(-40, 724); bird.position.set(Math.cos(a) * u.rad + hb[0], u.h + Math.sin(t * 0.6 + u.phase) * 9, Math.sin(a) * u.rad + hb[1]);
          bird.rotation.y = -a;
          bird.children.forEach(function (wing) {
            wing.rotation.y = wing.userData.side * Math.sin(t * 7 + u.phase) * 0.55;
          });
        });
        rings.forEach(function (ring, i) {
          ring.rotation.z = Math.sin(t * 0.7 + i) * 0.02;
        });
        if (planePos && SD.LOD_ITEMS) {
          SD.LOD_ITEMS.forEach(function (m) {
            var L = m.userData.lod;
            var d = Math.hypot(planePos.x - L.x, planePos.z - L.z);
            m.visible = d < L.maxDist && planePos.y < L.maxAlt;
            if (L.shadowDist) m.castShadow = d < L.shadowDist;
          });
        }
        if (landmarks) landmarks.update(t, dt, planePos);
      },
      setRingState: function (index, state) {
        rings.forEach(function (ring, i) {
          var m = ring.userData.torus.material;
          if (i < index) { m.emissive.setHex(0x3f7a4a); m.emissiveIntensity = 0.5; ring.userData.beacon.visible = false; }
          else if (i === index) { m.emissive.setHex(0xffb83e); m.emissiveIntensity = 1.5; ring.userData.beacon.visible = true; }
          else { m.emissive.setHex(0x8a6a2a); m.emissiveIntensity = 0.35; ring.userData.beacon.visible = false; }
        });
      }
    };
    return world;
  };
})();

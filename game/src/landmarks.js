/* Sable Dawn — landmarks & living world layer (v4 rework).
   Port city, every settlement type, volcano/lake/river/delta,
   forest & plantation zones, transport + airport, industry,
   navigation landmarks, moving traffic. Merged by material;
   movers are a few groups animated in update(). Density values
   live in SD.WORLD_CONFIG: dense where people live, empty where
   they don't, readable from the air. */
(function () {
  'use strict';
  var SD = window.SD;

  SD.WORLD_CONFIG = {
    townHouses: 54, townSpacing: 36, hamletHouses: 26, loneFarms: 8,
    houseScale: [0.86, 1.18], cityTowers: 6, towerHeight: [70, 128],
    forestTrees: 4320, mapAreaScale: 20, mapLinearScale: 4.472, roadWidthTown: 24, roadWidthArterial: 26, roadWidthDirt: 11,
    zones: 'city|housing|port+industry east bay|airport plain|Eastfield Regional|village strips|Lakeview|Kestrel Vale|Westmere|Northwatch|Southgarden|Eastfield|coastal village|mountain village|farm|forest|mountain|water',
    riverWidth: [10, 26], lakeRadius: 118, volcanoHeight: 205,
    islets: 3, movingCars: 20, movingShips: 2, trains: 7,
    solarPanels: 180, windTurbines: 7
  };

  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function facadeTex(base, litRatio, seed) {
    var r = SD.rng(seed);
    return canvasTex(256, 512, function (x) {
      x.fillStyle = base; x.fillRect(0, 0, 256, 512);
      /* soft vertical shading so the slab stops reading as one flat box */
      var grad = x.createLinearGradient(0, 0, 256, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0.20)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.07)');
      grad.addColorStop(1, 'rgba(0,0,0,0.13)');
      x.fillStyle = grad; x.fillRect(0, 0, 256, 512);
      for (var row = 0; row < 24; row++) {
        /* floor slab line */
        x.fillStyle = 'rgba(0,0,0,0.18)';
        x.fillRect(0, 10 + row * 21, 256, 2);
        for (var col = 0; col < 8; col++) {
          var lit = r() < litRatio;
          var warm = r();
          x.fillStyle = lit
            ? (warm < 0.55 ? '#ffc37a' : warm < 0.85 ? '#ffe6b0' : '#cfe4ee')
            : (r() < 0.5 ? '#22343e' : '#2c4250');
          x.globalAlpha = lit ? 0.75 + r() * 0.25 : 0.9;
          /* some bays are wider / taller — no identical window grid */
          var ww = r() < 0.18 ? 25 : 17 + r() * 4;
          var wh = r() < 0.14 ? 15 : 11 + r() * 3;
          x.fillRect(13 + col * 30, 13 + row * 21, ww, wh);
          if (r() < 0.3) { /* half-drawn blind */
            x.fillStyle = 'rgba(20,26,30,0.45)';
            x.fillRect(13 + col * 30, 13 + row * 21, ww, wh * 0.45);
          }
        }
      }
      x.globalAlpha = 1;
      /* darker ground floor + parapet shadow break the repeat at both ends */
      x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(0, 478, 256, 34);
      x.fillStyle = 'rgba(255,240,210,0.20)'; x.fillRect(0, 0, 256, 5);
      x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(0, 5, 256, 4);
    });
  }

  SD.buildLandmarks = function (scene, sunset) {
    var r = SD.rng(777001);
    var group = new THREE.Group();
    var H = SD.designHeight; /* design coords; mat4 deforms once, y preserved */
    var mat4 = SD.mat4;
    var movers = { cars: [], ships: [], trains: [], spinners: [], blinkers: [], smokes: [], planes: [], routes: [] };

    var M = {
      glassTower: new THREE.MeshStandardMaterial({ map: facadeTex('#3d5a6b', 0.55, 11), roughness: 0.28, metalness: 0.5 }),
      office: new THREE.MeshStandardMaterial({ map: facadeTex('#8a7f6d', 0.42, 22), roughness: 0.7, metalness: 0.15 }),
      apartment: new THREE.MeshStandardMaterial({ map: facadeTex('#a08b74', 0.5, 33), roughness: 0.85 }),
      white: new THREE.MeshStandardMaterial({ color: 0xe9e6da, roughness: 0.8 }),
      concrete: new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.95 }),
      red: new THREE.MeshStandardMaterial({ color: 0xa83c30, roughness: 0.7 }),
      teal: new THREE.MeshStandardMaterial({ color: 0x2e6b6b, roughness: 0.6 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.7 }),
      solar: new THREE.MeshStandardMaterial({ color: 0x1d3f6e, roughness: 0.18, metalness: 0.65 }),
      water: new THREE.MeshStandardMaterial({ color: 0x1b6b8a, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.94 }),
      river: new THREE.MeshStandardMaterial({ color: 0x2a7d9c, roughness: 0.12, transparent: true, opacity: 0.92 }),
      lava: new THREE.MeshStandardMaterial({ color: 0x3a1408, emissive: 0xff5a1e, emissiveIntensity: 2.2, roughness: 0.9 }),
      darkRock: new THREE.MeshStandardMaterial({ color: 0x3c3833, roughness: 1 }),
      sand: new THREE.MeshStandardMaterial({ color: 0xd8c096, roughness: 1 }),
      savanna: new THREE.MeshStandardMaterial({ color: 0xc2a75e, roughness: 1 }),
      wheat: new THREE.MeshStandardMaterial({ color: 0xd9b95e, roughness: 1 }),
      tea: new THREE.MeshStandardMaterial({ color: 0x4a8a3e, roughness: 1 }),
      rice: new THREE.MeshStandardMaterial({ color: 0x7fb8a8, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.92 }),
      green: new THREE.MeshStandardMaterial({ color: 0x598c48, roughness: 1 }),
      container: [0xa84a38, 0x2e6b8a, 0x3f7a52, 0xc9862e, 0x6b5a8a].map(function (c) {
        return new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, metalness: 0.3 });
      }),
      ballast: new THREE.MeshStandardMaterial({ color: 0x6e675c, roughness: 1 }),
      dash: new THREE.MeshBasicMaterial({ color: 0xe8b93e }),
      tent: [0xc94f3d, 0x2e7d9c, 0xe0a83e, 0x4a9c5e, 0xd96b8a].map(function (c) {
        return new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, side: THREE.DoubleSide });
      })
    };

    var colMap = new Map();
    function A(mat, geo, x, y, z, rx, ry, rz, sx, sy, sz) {
      if (!colMap.has(mat)) colMap.set(mat, []);
      colMap.get(mat).push({ geo: geo, m: mat4(x, y, z, rx, ry, rz, sx, sy, sz) });
      var lmp = (!SD._rawCoords && Math.hypot(x, z) > 95) ? SD.mapPoint(x, z) : [x, z];
      SD.PLACEMENTS.push({ src: 'landmarks', mat: mat, x: lmp[0], y: y, z: lmp[1], dx: SD._rawCoords ? undefined : x, dz: SD._rawCoords ? undefined : z });
    }
    function box(mat, w, h, d, x, y, z, ry) {
      A(mat, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry || 0, 0);
    }
    function groundY(x, z) { return H(x, z); }
    function tower(mat, x, z, w, d, h, ry) {
      var y = groundY(x, z);
      /* deterministic per-tower variation from position (no rng stream
         shift, so the rest of the world — roads included — is untouched) */
      var hv = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      box(M.concrete, w + 3, 2, d + 3, x, y + 1, z, ry);
      A(mat, new THREE.BoxGeometry(w, h, d), x, y + 2 + h / 2, z, 0, ry || 0, 0);
      /* cornice slab: every tower gets a readable roofline, not a cut-off box */
      box(M.concrete, w + 1.6, 1.4, d + 1.6, x, y + 2 + h + 0.7, z, ry);
      if (hv < 0.34) { /* setback crown */
        box(mat, w * 0.62, 5 + hv * 9, d * 0.62, x, y + 2 + h + 1.4 + (5 + hv * 9) / 2, z, ry);
        box(M.concrete, w * 0.4, 2.4, d * 0.4, x, y + 2 + h + 1.4 + (5 + hv * 9) + 1.2, z, ry);
      } else if (hv < 0.58) { /* pitched cap */
        A(SD.mat.roofs[1], new THREE.ConeGeometry(Math.max(w, d) * 0.62, 6 + hv * 7, 4),
          x, y + 2 + h + 1.4 + (6 + hv * 7) / 2, z, 0, (ry || 0) + Math.PI / 4, 0);
      } else if (hv < 0.82) { /* plant room + antenna */
        box(M.concrete, w * 0.5, 4, d * 0.5, x, y + 2 + h + 3.4, z, ry);
        A(M.concrete, new THREE.CylinderGeometry(0.22, 0.34, 11, 5),
          x + w * 0.18, y + 2 + h + 5.4 + 5.5, z, 0, 0, 0);
        A(M.red, new THREE.SphereGeometry(0.65, 8, 6),
          x + w * 0.18, y + 2 + h + 16.6, z, 0, 0, 0);
      } else { /* water tank on legs */
        box(M.concrete, w * 0.44, 3, d * 0.44, x, y + 2 + h + 2.9, z, ry);
        A(M.teal, new THREE.CylinderGeometry(Math.min(w, d) * 0.2, Math.min(w, d) * 0.2, 4.6, 10),
          x, y + 2 + h + 4.4 + 2.3, z, 0, 0, 0);
        A(SD.mat.roofs[0], new THREE.ConeGeometry(Math.min(w, d) * 0.24, 2.2, 10),
          x, y + 2 + h + 9 + 1.1, z, 0, 0, 0);
      }
      /* entrance canopy on the street face */
      var ca = ry || 0;
      box(M.concrete, Math.min(w * 0.55, 16), 0.7, 4.5,
        x + Math.sin(ca) * (d / 2 + 2), y + 6.4, z + Math.cos(ca) * (d / 2 + 2), ca);
      return y + 2 + h;
    }
    function simpleHouse(x, z, ry, s, wallMat, roofMat, stilt) {
      var y = stilt ? 2.5 : groundY(x, z) - 0.4;
      var w = 13 * s, d = 11 * s, wh = 7.5 * s;
      if (stilt) {
        [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]].forEach(function (p) {
          A(SD.mat.darkWood, new THREE.CylinderGeometry(0.35, 0.45, 7, 6),
            x + p[0] * w * 0.42, 1.2, z + p[1] * d * 0.42);
        });
        y = 4.6;
      }
      var M4 = mat4(x, y, z, 0, ry, 0);
      function L(mat, geo, lx, ly, lz, rx, lry, rz) {
        if (!colMap.has(mat)) colMap.set(mat, []);
        colMap.get(mat).push({ geo: geo, m: M4.clone().multiply(mat4(lx, ly, lz, rx, lry, rz)) });
      }
      L(wallMat, new THREE.BoxGeometry(w, wh, d), 0, wh / 2, 0);
      var roofH = 4.6 * s, over = 1.5 * s;
      var slabLen = Math.sqrt(Math.pow(d / 2 + over, 2) + roofH * roofH);
      var ang = Math.atan2(roofH, d / 2 + over);
      [-1, 1].forEach(function (side) {
        L(roofMat, new THREE.BoxGeometry(w + over * 2, 0.45, slabLen),
          0, wh + roofH / 2, side * (d / 4 + over / 2), side * ang, 0, 0);
        var shape = new THREE.Shape();
        shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, roofH); shape.closePath();
        L(wallMat, new THREE.ShapeGeometry(shape), side * w / 2, wh, 0, 0, side * Math.PI / 2, 0);
      });
      L(SD.mat.glassLit, new THREE.BoxGeometry(2.2, 2.8, 0.25), -w * 0.25, 3.6 * s, d / 2 + 0.12);
      L(SD.mat.glassDark, new THREE.BoxGeometry(2.2, 2.8, 0.25), w * 0.25, 3.6 * s, d / 2 + 0.12);
      L(SD.mat.darkWood, new THREE.BoxGeometry(2.6, 4.6, 0.3), 0, 2.5 * s, d / 2 + 0.12);
    }

    /* ================= PORT CITY (NE of town, by the harbour) ================= */
    var cityX = 330, cityZ = 330;
    /* skyscrapers + offices + apartments + hotel */
    [[300, 300, 26, 26, 118], [348, 292, 22, 22, 92], [392, 318, 24, 24, 128],
     [318, 352, 20, 20, 74], [366, 362, 22, 20, 86], [414, 362, 20, 22, 66]].forEach(function (t, i) {
      tower(i % 2 ? M.office : M.glassTower, t[0], t[1], t[2], t[3], t[4], (r() - 0.5) * 0.3);
    });
    tower(M.glassTower, 452, 330, 24, 20, 96, 0.1); /* hotel by the coast road */
    box(M.gold, 16, 3, 1, 452, groundY(452, 330) + 84, 319.5);
    [[272, 330], [272, 372], [438, 292]].forEach(function (p) {
      tower(M.apartment, p[0], p[1], 26, 18, 52, 0);
    });
    /* ruko row: shophouses with signs along the city street */
    for (var ri = 0; ri < 8; ri++) {
      var rx = 268 + ri * 24, rz = 402;
      var ry = groundY(rx, rz);
      box(SD.mat.plaster[ri % SD.mat.plaster.length], 21, 17, 18, rx, ry + 8.5, rz);
      box(M.container[ri % M.container.length], 19, 3.2, 0.6, rx, ry + 13.5, rz + 9.3);
      box(SD.mat.glassDark, 17, 6, 0.5, rx, ry + 4.5, rz + 9.2);
      box(SD.mat.roofs[ri % SD.mat.roofs.length], 23, 1, 20, rx, ry + 17.6, rz);
    }
    /* mall */
    (function () {
      var x = 330, z = 448, y = groundY(x, z);
      box(M.white, 96, 22, 54, x, y + 11, z);
      box(M.glassTower, 70, 15, 1, x, y + 9, z + 27.4);
      box(M.teal, 40, 5, 1, x, y + 20, z + 27.6);
      for (var ci = 0; ci < 12; ci++) box(M.white, 1.4, 15, 1.4, x - 44 + ci * 8, y + 7.5, z + 29);
    })();
    /* hospital with red cross, school, university */
    (function () {
      var x = 448, z = 412, y = groundY(x, z);
      box(M.white, 52, 30, 30, x, y + 15, z);
      box(M.red, 3, 11, 1, x, y + 24, z + 15.4);
      box(M.red, 11, 3, 1, x, y + 24, z + 15.4);
      box(SD.mat.glassLit, 44, 4, 0.6, x, y + 8, z + 15.3);
      var sx = 252, sz = 448, sy = groundY(sx, sz);
      box(SD.mat.plaster[2], 44, 13, 20, sx, sy + 6.5, sz);
      A(SD.mat.roofs[0], new THREE.BoxGeometry(48, 1, 24), sx, sy + 13.8, sz, 0.12, 0, 0);
      box(M.green, 44, 0.5, 26, sx, sy + 0.5, sz + 26);
      var ux = 420, uz = 262, uy = groundY(ux, uz);
      box(SD.mat.plaster[6], 58, 20, 26, ux, uy + 10, uz);
      for (var ci = 0; ci < 8; ci++) {
        A(M.white, new THREE.CylinderGeometry(1, 1.2, 17, 8), ux - 25 + ci * 7.2, uy + 8.5, uz + 16);
      }
      A(SD.mat.roofs[1], new THREE.ConeGeometry(9, 10, 4), ux, uy + 26, uz, 0, Math.PI / 4, 0);
    })();
    /* traditional market: roofed los + coloured tents */
    (function () {
      var x = 238, z = 402, y = groundY(x, z);
      box(SD.mat.wood, 46, 1.2, 30, x, y + 0.6, z);
      for (var px = -20; px <= 20; px += 10) {
        A(SD.mat.darkWood, new THREE.CylinderGeometry(0.4, 0.5, 10, 6), x + px, y + 5, z - 13);
        A(SD.mat.darkWood, new THREE.CylinderGeometry(0.4, 0.5, 10, 6), x + px, y + 5, z + 13);
      }
      A(SD.mat.roofs[3], new THREE.BoxGeometry(52, 0.7, 19), x, y + 12.4, z - 7.5, 0.38, 0, 0);
      A(SD.mat.roofs[3], new THREE.BoxGeometry(52, 0.7, 19), x, y + 12.4, z + 7.5, -0.38, 0, 0);
      for (var ti = 0; ti < 10; ti++) {
        var tx = x - 24 + (ti % 5) * 12, tz = z + 26 + ((ti / 5) | 0) * 13;
        A(M.tent[ti % M.tent.length], new THREE.ConeGeometry(6.4, 4.6, 4),
          tx, groundY(tx, tz) + 6.4, tz, 0, Math.PI / 4, 0);
        box(SD.mat.wood, 8, 3.4, 6, tx, groundY(tx, tz) + 1.7, tz);
      }
    })();
    /* mosque: dome + minaret (generic, respectful) */
    (function () {
      var x = 486, z = 452, y = groundY(x, z);
      box(M.white, 34, 15, 34, x, y + 7.5, z);
      A(M.teal, new THREE.SphereGeometry(13, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), x, y + 15, z);
      A(M.gold, new THREE.ConeGeometry(1.6, 6, 8), x, y + 30, z);
      A(M.white, new THREE.CylinderGeometry(2.6, 3.4, 44, 10), x + 24, y + 22, z - 12);
      A(M.teal, new THREE.ConeGeometry(3.8, 9, 10), x + 24, y + 48.5, z - 12);
      box(SD.mat.glassLit, 26, 5, 0.6, x, y + 7, z + 17.3);
    })();
    /* stadium: oval bowl + floodlights */
    (function () {
      var x = 540, z = 250, y = groundY(x, z);
      A(M.concrete, new THREE.TorusGeometry(46, 9, 8, 36), x, y + 9, z, Math.PI / 2, 0, 0, 1.35, 1, 0.62);
      A(M.green, new THREE.CircleGeometry(44, 32), x, y + 2.2, z, -Math.PI / 2, 0, 0, 1.35, 1, 1);
      [[-58, -30], [58, -30], [-58, 30], [58, 30]].forEach(function (p) {
        A(SD.mat.metal, new THREE.CylinderGeometry(0.7, 1, 38, 6), x + p[0], y + 19, z + p[1]);
        box(SD.mat.glassLit, 9, 4, 1, x + p[0], y + 39, z + p[1], Math.atan2(-p[0], -p[1]));
      });
    })();
    /* SPBU petrol station */
    (function () {
      var x = 196, z = 452, y = groundY(x, z);
      box(M.white, 34, 1.6, 24, x, y + 13, z);
      box(M.red, 34, 2.4, 1, x, y + 13, z + 12.2);
      [[-14, -9], [14, -9], [-14, 9], [14, 9]].forEach(function (p) {
        A(M.white, new THREE.CylinderGeometry(0.8, 0.8, 13, 8), x + p[0], y + 6.5, z + p[1]);
      });
      for (var pi = 0; pi < 4; pi++) box(M.red, 2.4, 4.6, 1.6, x - 12 + pi * 8, y + 2.3, z);
      box(SD.mat.plaster[1], 20, 9, 12, x, y + 4.5, z - 20);
    })();
    /* city park: lawn, paths, fountain, benches, trees */
    (function () {
      var x = 330, z = 498, y = groundY(x, z);
      box(M.green, 84, 0.7, 44, x, y + 0.4, z);
      box(SD.mat.dirt, 84, 0.85, 5, x, y + 0.45, z);
      box(SD.mat.dirt, 5, 0.85, 44, x, y + 0.45, z);
      A(M.concrete, new THREE.CylinderGeometry(9, 10, 2, 18), x, y + 1.4, z);
      A(M.water, new THREE.CylinderGeometry(8, 8, 0.6, 18), x, y + 2.5, z);
      A(M.white, new THREE.ConeGeometry(2.6, 7, 10), x, y + 6, z);
      for (var ti = 0; ti < 10; ti++) {
        var tx = x - 36 + (ti % 5) * 18, tz = z + (ti < 5 ? -16 : 16);
        A(SD.mat.bark, new THREE.CylinderGeometry(0.5, 0.8, 7, 6), tx, y + 3.5, tz);
        A(SD.mat.broadFoliage, new THREE.SphereGeometry(4.6, 8, 6), tx, y + 9.5, tz, 0, r() * 3, 0, 1, 0.78, 1);
      }
      for (var bi = 0; bi < 6; bi++) box(SD.mat.wood, 5, 1, 1.6, x - 30 + bi * 12, y + 1.4, z + 5);
    })();
    /* amusement: ferris wheel (spinner) + coaster track */
    (function () {
      var x = -300, z = 688, y = groundY(x, z);
      var wheel = new THREE.Group();
      var rim = new THREE.Mesh(new THREE.TorusGeometry(26, 0.8, 8, 36),
        new THREE.MeshStandardMaterial({ color: 0xd96b8a, emissive: 0x88334d, emissiveIntensity: 0.7, roughness: 0.5 }));
      wheel.add(rim);
      for (var si = 0; si < 8; si++) {
        var a = si / 8 * Math.PI * 2;
        var spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 51, 5), SD.mat.metal);
        spoke.rotation.z = a;
        wheel.add(spoke);
        var cab = new THREE.Mesh(new THREE.BoxGeometry(4.6, 4, 4), M.tent[si % M.tent.length]);
        cab.position.set(Math.cos(a) * 26, Math.sin(a) * 26, 0);
        wheel.add(cab);
      }
      var wmp = SD.mapPoint(x, z);
      wheel.position.set(wmp[0], Math.max(SD.heightAt(wmp[0], wmp[1]), 2) + 30, wmp[1]);
      group.add(wheel);
      movers.spinners.push({ obj: wheel, axis: 'z', speed: 0.16 });
      [[-14, 0], [14, 0]].forEach(function (p) {
        A(SD.mat.metal, new THREE.CylinderGeometry(0.9, 1.2, 34, 6), x + p[0] * 0.6, y + 15, z, 0, 0, p[0] > 0 ? 0.42 : -0.42);
      });
      /* coaster: loop of track on pillars */
      var pts = [];
      for (var ci = 0; ci <= 40; ci++) {
        var ca = ci / 40 * Math.PI * 2;
        var cmp2 = SD.mapPoint(x + 62, z);
        pts.push(new THREE.Vector3(cmp2[0] + Math.cos(ca) * 44, Math.max(SD.heightAt(cmp2[0], cmp2[1]), 2) + 16 + Math.sin(ca * 3) * 9, cmp2[1] + Math.sin(ca) * 30));
      }
      var track = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 90, 0.55, 6, true), M.red);
      group.add(track);
      for (var pi2 = 0; pi2 < 10; pi2++) {
        var pa = pi2 / 10 * Math.PI * 2;
        A(SD.mat.metal, new THREE.CylinderGeometry(0.6, 0.8, 18, 6),
          x + 62 + Math.cos(pa) * 44, y + 9, z + Math.sin(pa) * 30);
      }
    })();
    /* statue + monument at the harbour gate */
    (function () {
      var x = 120, z = 656, y = groundY(x, z);
      box(M.concrete, 14, 8, 14, x, y + 4, z);
      A(M.gold, new THREE.CylinderGeometry(2.2, 3.6, 20, 10), x, y + 18, z);
      A(M.gold, new THREE.SphereGeometry(3.4, 12, 10), x, y + 30.5, z);
      A(M.gold, new THREE.BoxGeometry(17, 1.6, 4.4), x, y + 24, z, 0, 0.5, 0.32);
      var mx = -120, mz = 404, my = groundY(mx, mz);
      box(M.concrete, 18, 3, 18, mx, my + 1.5, mz);
      A(M.white, new THREE.ConeGeometry(3.2, 34, 4), mx, my + 20, mz, 0, Math.PI / 4, 0);
    })();

    /* ================= SETTLEMENT TYPES ================= */
    /* coastal stilt village over the water + walkway + nets */
    for (var si2 = 0; si2 < 11; si2++) {
      var sx2 = -260 + si2 * 44 + (r() - 0.5) * 12, sz2 = 724 + (r() - 0.5) * 16;
      simpleHouse(sx2, sz2, Math.PI + (r() - 0.5) * 0.3, 0.82, SD.mat.wood, SD.mat.roofs[3], true);
    }
    box(SD.mat.wood, 480, 1, 6, -40, 4.2, 712);
    for (var ni = 0; ni < 7; ni++) { /* drying nets on frames */
      var nx = -220 + ni * 62, nz = 700;
      box(SD.mat.darkWood, 0.5, 7, 0.5, nx - 6, groundY(nx, nz) + 3.5, nz);
      box(SD.mat.darkWood, 0.5, 7, 0.5, nx + 6, groundY(nx, nz) + 3.5, nz);
      A(new THREE.MeshStandardMaterial({ color: 0x8aa8a0, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
        new THREE.PlaneGeometry(12, 5.6), nx, groundY(nx, nz) + 4.4, nz);
    }
    /* dense kampung: tight small houses, narrow alleys (west of town) */
    for (var ki = 0; ki < 26; ki++) {
      var kx = -452 + (ki % 7) * 24;
      var kz = 448 + ((ki / 7) | 0) * 26;
      simpleHouse(kx, kz, ((ki / 7) | 0) % 2 ? Math.PI : 0, 0.72,
        SD.mat.plaster[(r() * 12) | 0], SD.mat.roofs[(r() * 5) | 0], false);
    }
    /* suburban rows: uniform houses, wide street (SW) */
    for (var ui = 0; ui < 14; ui++) {
      var ux2 = -640 + (ui % 7) * 34, uz2 = 352 + ((ui / 7) | 0) * 52;
      simpleHouse(ux2, uz2, ui < 7 ? 0 : Math.PI, 0.95, SD.mat.plaster[ui % 4], SD.mat.roofs[1], false);
    }
    (function () { /* suburban street: straight world slab + dashes */
      var smp = SD.mapPoint(-538, 378), sy = SD.heightAt(smp[0], smp[1]);
      SD._rawCoords = true;
      box(SD.mat.asphalt, 264, 0.5, 14, smp[0], sy + 0.6, smp[1]);
      for (var sd2 = -120; sd2 <= 120; sd2 += 24)
        box(M.dash, 11, 0.22, 1.1, smp[0] + sd2, sy + 0.95, smp[1]);
      SD._rawCoords = false;
    })();
    /* simple housing estate (east of airport road) */
    for (var hi2 = 0; hi2 < 12; hi2++) {
      simpleHouse(-190 + (hi2 % 6) * 30, 292 + ((hi2 / 6) | 0) * 40, hi2 < 6 ? 0 : Math.PI, 0.8,
        SD.mat.plaster[hi2 % 6], SD.mat.roofs[0], false);
    }
    /* luxury villas on the east hill: big house, lawn, pool */
    [[612, 330], [648, 392], [596, 428], [664, 322]].forEach(function (p) {
      var y = groundY(p[0], p[1]);
      box(M.green, 52, 0.8, 44, p[0], y + 0.4, p[1]);
      simpleHouse(p[0] - 8, p[1], -0.6, 1.55, M.white, SD.mat.roofs[1], false);
      box(M.water, 20, 0.9, 11, p[0] + 14, y + 0.9, p[1] + 10, -0.6);
      box(M.white, 22, 0.6, 13, p[0] + 14, y + 0.5, p[1] + 10, -0.6);
    });
    /* apartment complex blocks near the city */
    [[214, 300], [214, 344], [470, 250]].forEach(function (p) {
      tower(M.apartment, p[0], p[1], 30, 20, 58, 0.05);
      box(M.green, 40, 0.6, 30, p[0], groundY(p[0], p[1]) + 0.4, p[1] + 26);
    });
    /* mountain settlement: stone houses + terraced fields + switchbacks */
    [[-330, 108], [-286, 128], [-318, 152], [-262, 104], [-352, 140], [-292, 168]].forEach(function (p) {
      simpleHouse(p[0], p[1], 0.35, 0.85, SD.mat.stone, SD.mat.roofs[2], false);
    });
    for (var ti2 = 0; ti2 < 6; ti2++) { /* rice terraces, water reflecting dusk */
      var tx2 = -390 + ti2 * 9, tz2 = 196 + ti2 * 17;
      var tw = 120 - ti2 * 11;
      box(M.rice, tw, 1.6, 15, tx2 + tw / 4, groundY(tx2, tz2) + 1.2, tz2, 0.22);
      box(M.green, tw, 2.6, 2.2, tx2 + tw / 4, groundY(tx2, tz2) + 0.8, tz2 + 8.4, 0.22);
    }
    /* switchback road up to the mountain hamlet */
    (function () {
      /* switchbacks: each leg is one straight world run between mapped
         hairpins (legs are meant to zigzag; segments within a leg are
         collinear, only the height follows the slope) */
      var pts = [[-180, 300], [-300, 262], [-210, 224], [-330, 196], [-268, 158], [-306, 128]]
        .map(function (q) { return SD.mapPoint(q[0], q[1]); });
      SD._rawCoords = true;
      for (var i = 0; i < pts.length - 1; i++) {
        var ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
        var len = Math.hypot(bx - ax, bz - az);
        var segs = Math.max(1, Math.round(len / 36));
        for (var s = 0; s < segs; s++) {
          var mx = ax + (bx - ax) * (s + 0.5) / segs, mz = az + (bz - az) * (s + 0.5) / segs;
          A(SD.mat.asphalt, new THREE.PlaneGeometry(len / segs + 3, 10),
            mx, SD.heightAt(mx, mz) + 0.55, mz, -Math.PI / 2, 0, -Math.atan2(bz - az, bx - ax));
        }
        A(SD.mat.asphalt, new THREE.CircleGeometry(8.5, 16),
          bx, SD.heightAt(bx, bz) + 0.58, bz, -Math.PI / 2, 0, 0); /* hairpin pad */
      }
      SD._rawCoords = false;
    })();

    /* ================= WATERS & LANDFORMS ================= */
    /* volcano: lava flow, crater glow, smoke column */
    (function () {
      var vx = 560, vz = -520, vy = H(vx, vz);
      A(M.lava, new THREE.CircleGeometry(34, 20), vx, vy + 4, vz, -Math.PI / 2, 0, 0);
      for (var li = 0; li < 7; li++) {
        var t = li / 7;
        var lx = vx - 30 - t * 190, lz = vz + 40 + t * 210;
        A(M.lava, new THREE.PlaneGeometry(15 - t * 6, 52), lx, H(lx, lz) + 1.4, lz,
          -Math.PI / 2, 0, 0.72);
      }
      A(M.darkRock, new THREE.ConeGeometry(150, 60, 18, 1, true), vx, vy - 26, vz);
      for (var pi3 = 0; pi3 < 9; pi3++) {
        var sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: SD.tex.cloud, transparent: true, depthWrite: false, opacity: 0.4, color: 0xcfc8c0
        }));
        var vmp = SD.mapPoint(vx, vz);
        sp.userData = { src: new THREE.Vector3(vmp[0], SD.heightAt(vmp[0], vmp[1]) + 16, vmp[1]), phase: pi3 / 9, rise: 170 };
        group.add(sp);
        movers.smokes.push(sp);
      }
    })();
    /* lake + dam (PLTA) + waterfall + river to the delta */
    var lakeY = H(150, -150) + 13;
    A(M.water, new THREE.CircleGeometry(SD.WORLD_CONFIG.lakeRadius, 36), 150, lakeY, -150, -Math.PI / 2, 0, 0, 1.25, 1, 1);
    (function () { /* dam wall + turbine house at the lake outlet */
      var x = 52, z = -96, y = lakeY;
      box(M.concrete, 16, 30, 92, x, y - 8, z, 0.5);
      box(M.white, 30, 15, 24, x - 26, H(x - 26, z + 18) + 7.5, z + 18, 0.5);
      box(SD.mat.roofs[1], 34, 1.4, 28, x - 26, H(x - 26, z + 18) + 15.8, z + 18, 0.5);
      /* waterfall sheet below the dam */
      var fall = new THREE.Mesh(new THREE.PlaneGeometry(30, 44),
        new THREE.MeshStandardMaterial({ color: 0xdff2f8, transparent: true, opacity: 0.72, roughness: 0.15, side: THREE.DoubleSide }));
      var fmp2 = SD.mapPoint(x - 14, z + 6);
      fall.position.set(fmp2[0], y - 24, fmp2[1]);
      fall.rotation.y = 0.5;
      group.add(fall);
      var mist = new THREE.Sprite(new THREE.SpriteMaterial({
        map: SD.tex.cloud, transparent: true, depthWrite: false, opacity: 0.5
      }));
      mist.scale.set(70, 30, 1);
      var mmp2 = SD.mapPoint(x - 20, z + 10);
      mist.position.set(mmp2[0], y - 44, mmp2[1]);
      group.add(mist);
    })();
    function ribbon(oldPts, w0, w1, mat, lift) {
      var pts = oldPts.map(function (q) { return SD.mapPoint(q[0], q[1]); });
      SD._rawCoords = true;
      for (var i = 0; i < pts.length - 1; i++) {
        var ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
        var len = Math.hypot(bx - ax, bz - az);
        var segs = Math.max(1, Math.round(len / 44));
        for (var s = 0; s < segs; s++) {
          var t = (i + (s + 0.5) / segs) / (pts.length - 1);
          var mx = ax + (bx - ax) * (s + 0.5) / segs, mz = az + (bz - az) * (s + 0.5) / segs;
          A(mat, new THREE.PlaneGeometry(len / segs + 6, w0 + (w1 - w0) * t),
            mx, H(mx, mz) + (lift || 0.7), mz, -Math.PI / 2, 0, -Math.atan2(bz - az, bx - ax));
        }
      }
      SD._rawCoords = false;
    }
    /* big river: lake -> valley -> floodplain -> delta (west coast) */
    ribbon([[40, -80], [-60, 10], [-170, 90], [-300, 190], [-430, 300], [-560, 420], [-660, 540]],
      13, 27, M.river, 0.8);
    /* delta branches + mangroves + swamp */
    ribbon([[-660, 540], [-740, 600], [-800, 680]], 20, 15, M.river, 0.6);
    ribbon([[-660, 540], [-700, 640], [-720, 740]], 18, 13, M.river, 0.6);
    ribbon([[-430, 300], [-520, 330], [-640, 380]], 8, 11, M.river, 0.7); /* small river */
    for (var mi = 0; mi < 46; mi++) { /* mangrove: roots + canopy blob */
      var mx2 = -790 + r() * 190, mz2 = 560 + r() * 210;
      if (H(mx2, mz2) > 7) continue;
      A(SD.mat.darkWood, new THREE.CylinderGeometry(0.3, 1.1, 5, 5), mx2, 2.2, mz2);
      A(SD.mat.broadFoliage, new THREE.SphereGeometry(4.4 + r() * 2.4, 8, 6),
        mx2, 7.4, mz2, 0, r() * 3, 0, 1, 0.66, 1);
    }
    for (var swi = 0; swi < 7; swi++) { /* swamp pools on the floodplain */
      var swx = -480 + r() * 160, swz = 350 + r() * 130;
      A(M.rice, new THREE.CircleGeometry(16 + r() * 20, 16), swx, H(swx, swz) + 0.55, swz, -Math.PI / 2, 0, 0);
    }
    /* islets + strait (SE) and a desert islet (SW) */
    function islet(x, z, rad, hgt, mat) {
      A(mat, new THREE.ConeGeometry(rad, hgt, 18), x, hgt / 2 - 6, z, 0, r() * 3, 0, 1, 1, 0.82);
      A(M.sand, new THREE.CylinderGeometry(rad * 1.06, rad * 1.14, 4, 18), x, 0.4, z, 0, 0, 0, 1, 1, 0.82);
    }
    islet(1080, 620, 210, 74, M.green);
    islet(900, 900, 150, 46, M.green);
    islet(-1020, 780, 260, 40, M.sand); /* desert islet */
    for (var ci2 = 0; ci2 < 14; ci2++) { /* cacti on the desert islet */
      var cx2 = -1020 + (r() - 0.5) * 300, cz2 = 780 + (r() - 0.5) * 220;
      var cy2 = 34 * Math.max(0, 1 - Math.hypot(cx2 + 1020, cz2 - 780) / 260);
      A(M.green, new THREE.CylinderGeometry(1.1, 1.4, 9 + r() * 6, 7), cx2, cy2 + 4, cz2);
      A(M.green, new THREE.CylinderGeometry(0.7, 0.8, 5, 6), cx2 + 2.4, cy2 + 7, cz2, 0, 0, -0.7);
    }
    /* savanna patch + wheat + plateau farmland patches (biome zones) */
    A(M.savanna, new THREE.CircleGeometry(210, 26), 700, H(700, 60) + 1.1, 60, -Math.PI / 2, 0, 0, 1.3, 1, 1);
    for (var wi2 = 0; wi2 < 8; wi2++) {
      var wx2 = 700 + (r() - 0.5) * 330, wz2 = 60 + (r() - 0.5) * 260;
      if (H(wx2, wz2) < 4) continue;
      A(SD.mat.bark, new THREE.CylinderGeometry(0.7, 1.3, 13, 7), wx2, H(wx2, wz2) + 6.5, wz2);
      A(SD.mat.broadFoliage, new THREE.SphereGeometry(11, 9, 6), wx2, H(wx2, wz2) + 15, wz2, 0, 0, 0, 1.5, 0.34, 1.5);
    }
    for (var fi2 = 0; fi2 < 6; fi2++) {
      var fx2 = 760 + (fi2 % 3) * 110, fz2 = -170 + ((fi2 / 3) | 0) * 120;
      box(fi2 % 2 ? M.wheat : SD.mat.crop, 96, 1.4, 92, fx2, H(fx2, fz2) + 1.6, fz2, 0.08);
    }
    /* canyon: strata walls either side of the small river */
    for (var gi = 0; gi < 12; gi++) {
      var gx = -470 - gi * 16, gz = 318 + gi * 6;
      A(M.darkRock, new THREE.BoxGeometry(30, 34 + r() * 16, 12), gx, H(gx, gz) + 12, gz - 26, 0, 0.35, 0.14);
      A(SD.mat.stone, new THREE.BoxGeometry(30, 28 + r() * 14, 12), gx, H(gx, gz) + 9, gz + 30, 0, 0.35, -0.14);
    }

    /* ================= PLANTATIONS & FOREST ZONES ================= */
    function palmTree(x, z, s, mat) {
      var y = H(x, z);
      A(SD.mat.bark, new THREE.CylinderGeometry(0.45 * s, 0.7 * s, 15 * s, 6), x, y + 7.5 * s, z, 0.06, 0, 0.08);
      for (var fi = 0; fi < 7; fi++) {
        var a = fi / 7 * Math.PI * 2;
        A(mat || SD.mat.palmFrond, new THREE.PlaneGeometry(13 * s, 3.6 * s),
          x + Math.cos(a) * 5.4 * s, y + 15.6 * s, z + Math.sin(a) * 5.4 * s,
          -0.9, -a, 0);
      }
    }
    /* oil-palm grid (SE lowland) */
    for (var px4 = 0; px4 < 9; px4++) {
      for (var pz4 = 0; pz4 < 7; pz4++) {
        var ox = 560 + px4 * 34, oz = 470 + pz4 * 34;
        if (H(ox, oz) < 3 || H(ox, oz) > 42) continue;
        palmTree(ox, oz, 0.92);
      }
    }
    /* tea terraces (east slope): neat green contour steps */
    for (var tti = 0; tti < 7; tti++) {
      var ttx = 452 + tti * 13, ttz = 96 + tti * 22;
      box(M.tea, 150 - tti * 12, 2.4, 19, ttx, H(ttx, ttz) + 1.6, ttz, -0.5);
    }
    /* coffee shrubs in rows (mid slope) */
    for (var cfi = 0; cfi < 60; cfi++) {
      var cfx = -520 + (cfi % 12) * 17, cfz = 250 + ((cfi / 12) | 0) * 17;
      if (H(cfx, cfz) < 6) continue;
      A(SD.mat.broadFoliage, new THREE.SphereGeometry(3.1, 7, 5), cfx, H(cfx, cfz) + 2.6, cfz, 0, r() * 3, 0, 1, 0.72, 1);
    }
    /* orchard: round trees with fruit dots */
    for (var ofi = 0; ofi < 36; ofi++) {
      var ofx = -140 + (ofi % 9) * 26, ofz = 196 + ((ofi / 9) | 0) * 26;
      if (H(ofx, ofz) < 5) continue;
      var oy = H(ofx, ofz);
      A(SD.mat.bark, new THREE.CylinderGeometry(0.5, 0.8, 6.5, 6), ofx, oy + 3.2, ofz);
      A(SD.mat.broadFoliage, new THREE.SphereGeometry(5.4, 8, 6), ofx, oy + 9.4, ofz, 0, r() * 3, 0, 1, 0.86, 1);
      for (var di = 0; di < 4; di++) {
        A(M.tent[3], new THREE.SphereGeometry(0.55, 6, 5),
          ofx + (r() - 0.5) * 8, oy + 7.6 + r() * 3.4, ofz + (r() - 0.5) * 8);
      }
    }
    /* deciduous grove: orange/red canopy (north valley) */
    var autumn = new THREE.MeshStandardMaterial({ color: 0xc46a2e, roughness: 1 });
    var autumn2 = new THREE.MeshStandardMaterial({ color: 0xa83c30, roughness: 1 });
    for (var afi = 0; afi < 34; afi++) {
      var afx = -190 + r() * 240, afz = -60 + r() * 150;
      if (H(afx, afz) < 8 || H(afx, afz) > 130) continue;
      A(SD.mat.bark, new THREE.CylinderGeometry(0.6, 1, 11, 6), afx, H(afx, afz) + 5.5, afz);
      A(afi % 2 ? autumn : autumn2, new THREE.SphereGeometry(6.6 + r() * 3, 8, 6),
        afx, H(afx, afz) + 14.5, afz, 0, r() * 3, 0, 1, 0.8, 1);
    }
    /* lone landmark tree by the main street */
    A(SD.mat.bark, new THREE.CylinderGeometry(1.6, 2.6, 22, 8), -20, H(-20, 404) + 11, 404);
    A(SD.mat.broadFoliage, new THREE.SphereGeometry(15, 10, 8), -20, H(-20, 404) + 30, 404, 0, 0, 0, 1.25, 0.72, 1.25);


    /* ================= v5 ZONE GROUND + BUFFERS =================
       Each zone gets its own ground character and a planted buffer so
       boundaries read from the air: pale concrete city, gravel port /
       industry yard in the east bay only, green airport plain (world.js),
       promenade along the town shore, farm patchwork to the north. */
    function slab(mat, x, z, w, d, lift) {
      var geo = new THREE.PlaneGeometry(w, d, Math.max(2, Math.round(w / 70)), Math.max(2, Math.round(d / 70)));
      var pos = geo.attributes.position;
      var smp = SD.mapPoint(x, z);
      for (var i = 0; i < pos.count; i++) {
        pos.setZ(i, SD.heightAt(smp[0] + pos.getX(i), smp[1] + pos.getY(i)) - SD.heightAt(smp[0], smp[1]));
      }
      geo.computeVertexNormals();
      A(mat, geo, x, H(x, z) + (lift || 0.3), z, -Math.PI / 2, 0, 0);
    }
    var cityGround = new THREE.MeshStandardMaterial({ color: 0x8f8b80, roughness: 1 });
    var yardGround = new THREE.MeshStandardMaterial({ color: 0x7c766a, roughness: 1 });
    var bufferGreen = new THREE.MeshStandardMaterial({ color: 0x4d7a44, roughness: 1 });
    slab(cityGround, 350, 380, 380, 300, 0.28);          /* city */
    slab(yardGround, 690, 640, 430, 250, 0.3);           /* port + industry yard */
    slab(bufferGreen, 505, 560, 56, 360, 0.34);          /* planted buffer city|industry */
    slab(bufferGreen, -40, 692, 900, 42, 0.32);          /* shore promenade buffer */
    slab(bufferGreen, 0, 452, 900, 26, 0.3);             /* town|airport buffer */
    for (var bti = 0; bti < 26; bti++) {                 /* buffer tree line */
      var btx = 505 + (r() - 0.5) * 26, btz = 400 + bti * 13;
      A(SD.mat.bark, new THREE.CylinderGeometry(0.5, 0.8, 8, 6), btx, H(btx, btz) + 4, btz);
      A(SD.mat.broadFoliage, new THREE.SphereGeometry(6.4, 8, 6), btx, H(btx, btz) + 11, btz, 0, r() * 3, 0, 1, 0.8, 1);
    }
    /* port quay: long concrete apron on the water, east bay only */
    box(M.concrete, 430, 3.4, 64, 690, 1.8, 742);
    box(M.darkRock, 430, 1.2, 5, 690, 3.8, 772);
    for (var boll = 0; boll < 18; boll++) {
      A(SD.mat.metal, new THREE.CylinderGeometry(0.9, 1.1, 2.6, 8), 495 + boll * 23, 4.6, 766);
    }

    /* ================= INDUSTRY (separate zone, east port) ================= */
    (function () {
      var x = 600, z = 600;
      /* PLTU power plant: hall + tall chimney + steam */
      box(M.concrete, 74, 30, 44, x, H(x, z) + 15, z);
      box(M.teal, 76, 4, 46, x, H(x, z) + 32, z);
      A(M.red, new THREE.CylinderGeometry(4.6, 6.4, 86, 12), x + 52, H(x, z) + 43, z - 8);
      A(M.white, new THREE.CylinderGeometry(4.9, 5.2, 10, 12), x + 52, H(x, z) + 72, z - 8);
      for (var spi = 0; spi < 8; spi++) {
        var sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: SD.tex.cloud, transparent: true, depthWrite: false, opacity: 0.42
        }));
        var imp = SD.mapPoint(x + 52, z - 8);
        sp.userData = { src: new THREE.Vector3(imp[0], SD.heightAt(imp[0], imp[1]) + 88, imp[1]), phase: spi / 8, rise: 84 };
        group.add(sp);
        movers.smokes.push(sp);
      }
      /* refinery: distillation towers + pipes + storage tanks */
      for (var ti3 = 0; ti3 < 4; ti3++) {
        var tx3 = 690 + ti3 * 26, tz3 = 560;
        A(SD.mat.metal, new THREE.CylinderGeometry(5.5, 6.5, 52 + ti3 * 7, 12), tx3, H(tx3, tz3) + 28, tz3);
        A(M.red, new THREE.CylinderGeometry(5.8, 5.8, 3, 12), tx3, H(tx3, tz3) + 44 + ti3 * 7, tz3);
      }
      box(SD.mat.metal, 110, 2.4, 2.4, 728, H(728, 548) + 20, 548);
      for (var tki = 0; tki < 6; tki++) {
        var tkx = 668 + (tki % 3) * 40, tkz = 640 + ((tki / 3) | 0) * 42;
        A(M.white, new THREE.CylinderGeometry(15, 15, 17, 18), tkx, H(tkx, tkz) + 8.5, tkz);
        A(M.concrete, new THREE.ConeGeometry(15.6, 4.5, 18), tkx, H(tkx, tkz) + 19.2, tkz);
      }
      /* factory halls */
      [[540, 690], [620, 700]].forEach(function (p) {
        box(SD.mat.plaster[9], 64, 20, 38, p[0], H(p[0], p[1]) + 10, p[1]);
        A(SD.mat.roofs[1], new THREE.BoxGeometry(68, 1.2, 42), p[0], H(p[0], p[1]) + 21, p[1], 0.1, 0, 0);
        A(M.concrete, new THREE.CylinderGeometry(2.6, 3.4, 42, 10), p[0] + 38, H(p[0], p[1]) + 21, p[1]);
      });
      /* open-pit mine: circular terraces + haul truck */
      var mx3 = 820, mz3 = 330;
      for (var mti = 0; mti < 5; mti++) {
        A(mti % 2 ? M.darkRock : SD.mat.stone,
          new THREE.CylinderGeometry(86 - mti * 15, 92 - mti * 15, 7, 26),
          mx3, H(mx3, mz3) + 3.5 + mti * 6.4, mz3);
      }
      box(M.tent[2], 15, 7, 8, mx3 + 30, H(mx3, mz3) + 34, mz3 + 18, 0.6);
      box(M.darkRock, 8, 5, 8, mx3 + 38, H(mx3, mz3) + 37, mz3 + 14, 0.6);
      /* solar farm grid */
      for (var sxi = 0; sxi < 15; sxi++) {
        for (var szi = 0; szi < 8; szi++) {
          var sox = 600 + sxi * 17, soz = 150 + szi * 15;
          if (H(sox, soz) < 4) continue;
          A(M.solar, new THREE.BoxGeometry(13, 0.5, 9), sox, H(sox, soz) + 3.4, soz, -0.42, 0.2, 0);
          A(SD.mat.metal, new THREE.CylinderGeometry(0.35, 0.45, 3.2, 5), sox, H(sox, soz) + 1.6, soz);
        }
      }
    })();
    /* wind turbines on the west ridge (spinners) */
    for (var wti = 0; wti < SD.WORLD_CONFIG.windTurbines; wti++) {
      var wtx = -760 + wti * 58, wtz = 120 + Math.sin(wti * 1.4) * 46;
      var wty = H(wtx, wtz);
      if (wty < 8) continue;
      A(M.white, new THREE.CylinderGeometry(1.1, 2, 52, 8), wtx, wty + 26, wtz);
      var rotor = new THREE.Group();
      for (var bli = 0; bli < 3; bli++) {
        var blade = new THREE.Mesh(new THREE.BoxGeometry(1.7, 25, 0.5), M.white);
        blade.position.y = 12.5;
        var holder = new THREE.Group();
        holder.rotation.z = bli / 3 * Math.PI * 2;
        holder.add(blade);
        rotor.add(holder);
      }
      var tmp3 = SD.mapPoint(wtx, wtz);
      rotor.position.set(tmp3[0], SD.heightAt(tmp3[0], tmp3[1]) + 52, tmp3[1] + 2.4);
      group.add(rotor);
      movers.spinners.push({ obj: rotor, axis: 'z', speed: 0.85 + r() * 0.4 });
    }
    /* radio / comms towers with blinking red lights */
    [[-430, -300], [330, -430], [760, -240]].forEach(function (p) {
      var y = H(p[0], p[1]);
      A(SD.mat.metal, new THREE.CylinderGeometry(0.8, 3.4, 74, 6), p[0], y + 37, p[1]);
      box(SD.mat.metal, 13, 1, 1, p[0], y + 58, p[1]);
      box(SD.mat.metal, 9, 1, 1, p[0], y + 68, p[1], Math.PI / 2);
      var lamp = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2222, emissiveIntensity: 2.6 }));
      var lmp3 = SD.mapPoint(p[0], p[1]);
      lamp.position.set(lmp3[0], SD.heightAt(lmp3[0], lmp3[1]) + 75.5, lmp3[1]);
      group.add(lamp);
      movers.blinkers.push(lamp);
    });
    /* water tower + observation tower + windmill */
    (function () {
      var x = 180, z = 368, y = H(x, z);
      [[-7, -7], [7, -7], [-7, 7], [7, 7]].forEach(function (p) {
        A(SD.mat.metal, new THREE.CylinderGeometry(0.7, 0.9, 34, 6), x + p[0], y + 17, z + p[1]);
      });
      A(M.teal, new THREE.CylinderGeometry(11, 11, 13, 16), x, y + 40, z);
      A(M.concrete, new THREE.ConeGeometry(12, 6, 16), x, y + 49.5, z);
      var ox = -560, oz = -60, oy = H(ox, oz);
      A(SD.mat.wood, new THREE.CylinderGeometry(2.2, 4.2, 40, 8), ox, oy + 20, oz);
      box(SD.mat.wood, 15, 9, 15, ox, oy + 44, oz);
      A(SD.mat.roofs[0], new THREE.ConeGeometry(12, 8, 4), ox, oy + 52.5, oz, 0, Math.PI / 4, 0);
      box(SD.mat.glassLit, 13, 3.4, 0.6, ox, oy + 45, oz + 7.7);
      var wx3 = -668, wz3 = 300, wy3 = H(wx3, wz3);
      A(SD.mat.stone, new THREE.CylinderGeometry(6, 9, 30, 12), wx3, wy3 + 15, wz3);
      A(SD.mat.roofs[3], new THREE.ConeGeometry(8, 9, 12), wx3, wy3 + 34.5, wz3);
      var sails = new THREE.Group();
      for (var sli = 0; sli < 4; sli++) {
        var sail = new THREE.Mesh(new THREE.BoxGeometry(4.6, 21, 0.4), M.white);
        sail.position.y = 10.5;
        var sh = new THREE.Group();
        sh.rotation.z = sli / 4 * Math.PI * 2 + 0.4;
        sh.add(sail);
        sails.add(sh);
      }
      var smp3 = SD.mapPoint(wx3, wz3);
      sails.position.set(smp3[0], SD.heightAt(smp3[0], smp3[1]) + 28, smp3[1] + 8.6);
      group.add(sails);
      movers.spinners.push({ obj: sails, axis: 'z', speed: 0.34 });
    })();

    /* ================= TRANSPORT (v5) =================
       Elevated roads/bridges/viaducts are CONTINUOUS: ramps merge into
       ground roads at both ends, guard rails run the full length,
       pillars carry every span, markings never break. Railways run
       INLAND (valley / city / village corridor) — never on the beach;
       the shore is clean for the fishing village + beach tourism. */
    function elevatedPath(oldPts, width) {
      var pts = oldPts.map(function (q) {
        var mp = SD.mapPoint(q[0], q[2]);
        return [mp[0], q[1] + SD.heightAt(mp[0], mp[1]) - H(q[0], q[2]), mp[1]];
      });
      SD._rawCoords = true;
      for (var i = 0; i < pts.length - 1; i++) {
        var a = pts[i], b = pts[i + 1];
        var dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        var len = Math.hypot(dx, dz);
        var ang = Math.atan2(dz, dx), pitch = Math.atan2(dy, len);
        var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2;
        var segLen = Math.hypot(len, dy) + 2;
        A(SD.mat.asphalt, new THREE.BoxGeometry(segLen, 2.2, width), mx, my, mz, 0, -ang, pitch);
        [-1, 1].forEach(function (side) {
          var ox = -Math.sin(ang) * side * (width / 2 - 0.7);
          var oz = Math.cos(ang) * side * (width / 2 - 0.7);
          A(M.white, new THREE.BoxGeometry(segLen, 1.5, 0.7), mx + ox, my + 1.8, mz + oz, 0, -ang, pitch);
          A(M.red, new THREE.BoxGeometry(segLen, 0.5, 0.8), mx + ox, my + 2.7, mz + oz, 0, -ang, pitch);
        });
        A(M.dash,
          new THREE.BoxGeometry(segLen * 0.55, 0.24, 1.1), mx, my + 1.25, mz, 0, -ang, pitch);
        var gy = Math.max(SD.heightAt(mx, mz), 0); /* world coords */
        if (my - gy > 7) {
          A(M.concrete, new THREE.CylinderGeometry(2.4, 3.2, my - gy, 10),
            mx, (my + gy) / 2 - 1, mz);
          box(M.concrete, 8, 2.4, width - 2, mx, my - 2.4, mz, -ang);
        }
      }
      SD._rawCoords = false;
    }
    /* big cable bridge to the SE islet, ramps merging into ground roads */
    (function () {
      var west = [[548, 640], [612, 612], [664, 584], [700, 560]];
      var east = [[980, 620], [1036, 648], [1086, 686], [1120, 730]];
      function graded(list, deckY) {
        return list.map(function (p, i) {
          var t = i / (list.length - 1);
          var gy = Math.max(H(p[0], p[1]), 2) + 1.2;
          return [p[0], gy + (deckY - gy) * t * t * (3 - 2 * t), p[1]];
        });
      }
      elevatedPath(graded(west, 26), 17);
      elevatedPath([[700, 26, 560], [790, 27.5, 580], [880, 27.5, 600], [980, 26, 620]], 17);
      elevatedPath(graded(east.slice().reverse(), 26).reverse(), 17);
      [0.3, 0.7].forEach(function (t) {
        var tx = 700 + 280 * t, tz = 560 + 60 * t;
        /* box() goes through mat4 deformation; y is absolute deck height,
           so pre-compensate the terrain delta mat4 will add */
        var bmp4 = SD.mapPoint(tx, tz), dy4 = H(tx, tz) - SD.heightAt(bmp4[0], bmp4[1]);
        box(M.white, 5, 74, 5, tx, 34 + dy4, tz - 9, -0.21);
        box(M.white, 5, 74, 5, tx, 34 + dy4, tz + 9, -0.21);
        box(M.white, 4, 4, 23, tx, 62 + dy4, tz, -0.21);
      });
      var cableMat = new THREE.LineBasicMaterial({ color: 0xe8e2d2, transparent: true, opacity: 0.85 });
      [-8.4, 8.4].forEach(function (off) {
        var pts = [];
        for (var i = 0; i <= 24; i++) {
          var t = i / 24;
          var cpt = SD.mapPoint(700 + 280 * t, 560 + 60 * t);
          pts.push(new THREE.Vector3(cpt[0] - Math.sin(0.21) * off,
            60 + Math.abs(Math.sin(t * Math.PI * 2)) * -30 + 8,
            cpt[1] + Math.cos(0.21) * off));
        }
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
      });
      /* small river bridge on the mountain lane */
      var sx3 = -300, sz3 = 190;
      box(SD.mat.wood, 54, 1.8, 11, sx3, H(sx3, sz3) + 6.5, sz3, 0.62);
      box(SD.mat.darkWood, 54, 1.2, 0.8, sx3, H(sx3, sz3) + 9.4, sz3 - 5, 0.62);
      box(SD.mat.darkWood, 54, 1.2, 0.8, sx3, H(sx3, sz3) + 9.4, sz3 + 5, 0.62);
      [[-18, 0], [0, 0], [18, 0]].forEach(function (p) {
        A(SD.mat.darkWood, new THREE.CylinderGeometry(0.8, 1, 9, 6),
          sx3 + p[0] * Math.cos(0.62), H(sx3, sz3) + 2.5, sz3 - p[0] * Math.sin(0.62));
      });
    })();

    /* ---------- railways: inland, contoured, connected ---------- */
    function railCurve(pts) {
      var v = pts.map(function (p) {
        var mp = SD.mapPoint(p[0], p[1]);
        return new THREE.Vector3(mp[0], Math.max(SD.heightAt(mp[0], mp[1]), 2) + 1.7, mp[1]);
      });
      for (var pass = 0; pass < 3; pass++) {
        for (var i = 1; i < v.length - 1; i++) {
          v[i].y = (v[i - 1].y + v[i].y * 2 + v[i + 1].y) / 4;
        }
      }
      return new THREE.CatmullRomCurve3(v, false, 'catmullrom', 0.12);
    }
    function buildTrack(curve, doubleTrack) {
      var len = curve.getLength();
      var steps = Math.max(8, Math.round(len / 11));
      var offsets = doubleTrack ? [-5.2, 5.2] : [0];
      SD._rawCoords = true;
      offsets.forEach(function (off) {
        var railPtsL = [], railPtsR = [];
        for (var i = 0; i <= steps; i++) {
          var t = i / steps;
          var p = curve.getPointAt(t), tan = curve.getTangentAt(t);
          var nx = -tan.z, nz = tan.x;
          var cx = p.x + nx * off, cz = p.z + nz * off;
          var ang = Math.atan2(tan.z, tan.x);
          if (i < steps) {
            var p2 = curve.getPointAt((i + 0.5) / steps);
            A(M.ballast,
              new THREE.BoxGeometry(len / steps + 2.5, 1.1, 9.5),
              cx + (p2.x - p.x) / 2, p.y - 0.9, cz + (p2.z - p.z) / 2, 0, -ang, 0);
          }
          A(SD.mat.darkWood, new THREE.BoxGeometry(1.7, 0.55, 7.8), cx, p.y - 0.15, cz, 0, -ang, 0);
          railPtsL.push(new THREE.Vector3(cx + nx * 2.2, p.y + 0.35, cz + nz * 2.2));
          railPtsR.push(new THREE.Vector3(cx - nx * 2.2, p.y + 0.35, cz - nz * 2.2));
        }
        [railPtsL, railPtsR].forEach(function (rp) {
          var tube = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp), steps, 0.3, 5), SD.mat.metal);
          group.add(tube);
        });
      });
      SD._rawCoords = false;
      return curve;
    }
    function signal(x, z) {
      var y = H(x, z);
      A(SD.mat.metal, new THREE.CylinderGeometry(0.32, 0.42, 11, 6), x, y + 5.5, z);
      box(M.darkRock, 2.2, 4.6, 1.2, x, y + 12, z);
      A(new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff3322, emissiveIntensity: 2.4 }),
        new THREE.SphereGeometry(0.62, 7, 6), x, y + 13.2, z + 0.8);
      A(new THREE.MeshStandardMaterial({ color: 0x002200, emissive: 0x33ff66, emissiveIntensity: 2.4 }),
        new THREE.SphereGeometry(0.62, 7, 6), x, y + 10.9, z + 0.8);
    }
    function levelCrossing(x, z, ry) {
      box(SD.mat.asphalt, 20, 0.8, 22, x, H(x, z) + 1.1, z, ry || 0);
      [-11, 11].forEach(function (off) {
        var bx = x + off * Math.cos(ry || 0), bz = z - off * Math.sin(ry || 0);
        A(SD.mat.metal, new THREE.CylinderGeometry(0.4, 0.5, 9, 6), bx, H(bx, bz) + 4.5, bz);
        box(M.red, 13, 0.9, 0.7, bx - Math.sign(off) * 5.5, H(bx, bz) + 8.6, bz, ry || 0);
        box(M.white, 4, 1, 0.75, bx - Math.sign(off) * 8.5, H(bx, bz) + 8.6, bz, ry || 0);
        A(new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff3322, emissiveIntensity: 2.6 }),
          new THREE.SphereGeometry(0.7, 7, 6), bx, H(bx, bz) + 9.8, bz);
      });
    }
    function station(x, z, ry, big) {
      var y = H(x, z);
      box(M.concrete, big ? 120 : 64, 2.6, 14, x, y + 1.3, z + 13, ry);
      box(SD.mat.plaster[1], big ? 62 : 34, 14, 19, x, y + 7, z - 4, ry);
      A(SD.mat.roofs[1], new THREE.BoxGeometry(big ? 126 : 70, 1.1, 24), x, y + 17.5, z + 8, 0.1, ry, 0);
      box(M.teal, big ? 36 : 22, 3.6, 0.8, x, y + 13.8, z + 5.8, ry);
      box(M.darkRock, 20, 7, 0.7, x + (big ? 38 : 20), y + 9, z + 5.8, ry);
      box(SD.mat.glassLit, 18, 5.4, 0.5, x + (big ? 38 : 20), y + 9, z + 6.3, ry);
    }
    /* main line: inland valley -> city -> port siding (double track) */
    var mainCurve = buildTrack(railCurve([
      [-760, 330], [-580, 306], [-400, 322], [-220, 306], [-40, 322],
      [150, 310], [330, 318], [470, 352], [560, 452], [610, 560], [648, 648]
    ]), true);
    station(330, 300, 0, true);            /* city station */
    station(-520, 288, 0, false);         /* village station */
    [-640, -300, 40, 300, 520].forEach(function (sx) { signal(sx, 296 + (sx % 3) * 8); });
    levelCrossing(300, 316, 0);           /* city avenue crossing */
    levelCrossing(622, 640, 0.5);         /* port arterial crossing */
    /* branch line: west valley -> river bridge -> tunnel -> mountain village */
    var branchCurve = buildTrack(railCurve([
      [-580, 306], [-620, 240], [-560, 180], [-460, 150], [-360, 128],
      [-280, 104], [-210, 78], [-120, 60]
    ]), false);
    station(-150, 42, 0.2, false);
    (function () { /* tunnel through the ridge + portals */
      var ax = -392, az = 138, bx = -300, bz = 112;
      var mx = (ax + bx) / 2, mz = (az + bz) / 2;
      var ang = Math.atan2(bz - az, bx - ax);
      var tube = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 104, 14, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x4a443c, roughness: 1, side: THREE.DoubleSide }));
      tube.rotation.z = Math.PI / 2;
      tube.rotation.y = -ang;
      var tump = SD.mapPoint(mx, mz);
      tube.position.set(tump[0], SD.heightAt(tump[0], tump[1]) + 4, tump[1]);
      group.add(tube);
      [0, 1].forEach(function (e) {
        var px = e ? bx : ax, pz = e ? bz : az;
        A(M.darkRock, new THREE.TorusGeometry(12.5, 2.6, 8, 18), px, H(px, pz) + 7, pz, 0, -ang + Math.PI / 2, 0);
        box(SD.mat.stone, 30, 26, 4, px, H(px, pz) + 9, pz, -ang + Math.PI / 2);
      });
      /* river bridge on the branch (truss + pillars over the small river) */
      var rx3 = -520, rz3 = 330;
      [-14, 14].forEach(function (off) {
        box(SD.mat.metal, 64, 1.4, 1.4, rx3, H(rx3, rz3) + 13, rz3 + off * 0.42, 0.5);
        box(SD.mat.metal, 64, 1.4, 1.4, rx3, H(rx3, rz3) + 5, rz3 + off * 0.42, 0.5);
      });
      [[-24, 0], [0, 0], [24, 0]].forEach(function (p) {
        A(M.concrete, new THREE.CylinderGeometry(2.6, 3.4, 16, 8),
          rx3 + p[0] * 0.88, H(rx3, rz3) - 2, rz3 - p[0] * 0.48);
      });
    })();

    /* trains: many liveries, each on a fully connected track */
    var liveries = {
      red: new THREE.MeshStandardMaterial({ color: 0xb03a30, roughness: 0.45, metalness: 0.25 }),
      blue: new THREE.MeshStandardMaterial({ color: 0x2e5a9c, roughness: 0.45, metalness: 0.25 }),
      green: new THREE.MeshStandardMaterial({ color: 0x2e7a4a, roughness: 0.45, metalness: 0.25 }),
      orange: new THREE.MeshStandardMaterial({ color: 0xd8762e, roughness: 0.45, metalness: 0.25 }),
      yellow: new THREE.MeshStandardMaterial({ color: 0xe0b93e, roughness: 0.45, metalness: 0.25 }),
      teal: M.teal, white: M.white
    };
    function makeTrain(cars, locoMat, carMats, freight) {
      var train = new THREE.Group();
      for (var i = 0; i < cars; i++) {
        var car = new THREE.Group();
        var isLoco = i === 0;
        var body = new THREE.Mesh(new THREE.BoxGeometry(30, isLoco ? 8.6 : 7.6, 6.6),
          isLoco ? locoMat : carMats[(i - 1) % carMats.length]);
        body.position.y = 5.6;
        body.castShadow = true;
        car.add(body);
        if (freight && !isLoco) {
          var cont = new THREE.Mesh(new THREE.BoxGeometry(24, 6.2, 6.2),
            M.container[i % M.container.length]);
          cont.position.y = 8.6;
          car.add(cont);
        } else {
          var win = new THREE.Mesh(new THREE.BoxGeometry(28, 2.1, 6.8), SD.mat.glassDark);
          win.position.y = 8.2;
          car.add(win);
          var stripe = new THREE.Mesh(new THREE.BoxGeometry(30.2, 1.6, 6.8),
            isLoco ? M.white : locoMat);
          stripe.position.y = 6.4;
          car.add(stripe);
        }
        if (isLoco) {
          var cab = new THREE.Mesh(new THREE.BoxGeometry(8, 3.4, 6.2), SD.mat.glassDark);
          cab.position.set(8, 10.6, 0);
          car.add(cab);
          var light = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, 3.4), SD.mat.glassLit);
          light.position.set(15.2, 6.4, 0);
          car.add(light);
        }
        [[-11, -2.6], [11, -2.6], [-11, 2.6], [11, 2.6]].forEach(function (wp) {
          var wheel = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 0.9, 10), SD.mat.tyre);
          wheel.rotation.x = Math.PI / 2;
          wheel.position.set(wp[0], 1.7, wp[1]);
          car.add(wheel);
        });
        car.position.x = -i * 32.5;
        train.add(car);
      }
      group.add(train);
      return train;
    }
    movers.trains.push({ obj: makeTrain(4, liveries.red, [liveries.blue, M.white, liveries.teal]),
      curve: mainCurve, off: -5.2, speed: 0.0058, phase: 0.08, dir: 1 });
    movers.trains.push({ obj: makeTrain(4, liveries.blue, [M.white, liveries.orange, liveries.green]),
      curve: mainCurve, off: 5.2, speed: 0.0053, phase: 0.62, dir: -1 });
    movers.trains.push({ obj: makeTrain(6, liveries.yellow, [M.darkRock], true),
      curve: mainCurve, off: -5.2, speed: 0.004, phase: 0.86, dir: 1 });
    movers.trains.push({ obj: makeTrain(3, liveries.green, [liveries.orange, M.white]),
      curve: branchCurve, off: 0, speed: 0.0048, phase: 0.3, dir: 1 });

    /* high-speed viaduct inland, ramps descending to ground at both ends */
    (function () {
      var deckY = H(0, 268) + 29.5;
      var pts = [];
      pts.push([-880, Math.max(H(-880, 268), 2) + 2, 268]);
      pts.push([-760, deckY - 14, 268]);
      for (var vx2 = -640; vx2 <= 640; vx2 += 128) pts.push([vx2, deckY, 268]);
      pts.push([760, deckY - 14, 268]);
      pts.push([880, Math.max(H(880, 268), 2) + 2, 268]);
      elevatedPath(pts, 13);
      var hsrA = SD.mapPoint(-640, 268), hsrB = SD.mapPoint(640, 268);
      var hsrLen = Math.hypot(hsrB[0] - hsrA[0], hsrB[1] - hsrA[1]);
      var hsrMid = SD.mapPoint(0, 268);
      var hsrDeckY = deckY + H(hsrMid[0], hsrMid[1]) - H(0, 268);
      [-2.2, 2.2].forEach(function (off) {
        var rail = new THREE.Mesh(new THREE.BoxGeometry(hsrLen, 0.5, 0.7), SD.mat.metal);
        rail.position.set(hsrMid[0], hsrDeckY + 1.7, hsrMid[1] + off);
        rail.rotation.y = -Math.atan2(hsrB[1] - hsrA[1], hsrB[0] - hsrA[0]);
        group.add(rail);
      });
      var sleeperGeo = new THREE.BoxGeometry(3.2, 0.5, 7.4);
      var nSleep = Math.floor(hsrLen / 9);
      var sleepers = new THREE.InstancedMesh(sleeperGeo, SD.mat.darkWood, nSleep);
      var sDummy = new THREE.Object3D();
      for (var si3 = 0; si3 < nSleep; si3++) {
        var st = si3 / Math.max(1, nSleep - 1);
        sDummy.position.set(hsrA[0] + (hsrB[0] - hsrA[0]) * st, hsrDeckY + 1.25,
          hsrA[1] + (hsrB[1] - hsrA[1]) * st);
        sDummy.rotation.y = -Math.atan2(hsrB[1] - hsrA[1], hsrB[0] - hsrA[0]);
        sDummy.updateMatrix();
        sleepers.setMatrixAt(si3, sDummy.matrix);
      }
      group.add(sleepers);
    })();
    var hsrCurve = new THREE.CatmullRomCurve3([-620, 0, 620].map(function (hx) {
      var mp = SD.mapPoint(hx, 268);
      return new THREE.Vector3(mp[0], SD.heightAt(mp[0], mp[1]) + 31.2, mp[1]);
    }));
    movers.trains.push({ obj: makeTrain(5, liveries.white, [liveries.teal, liveries.white, liveries.teal, liveries.white]),
      curve: hsrCurve, off: 0, speed: 0.0105, phase: 0.45, dir: -1 });

    /* port: cranes, containers, cargo ship, ferry */
    (function () {
      [610, 720].forEach(function (cx3) {
        var cz3 = 730, cy3 = 3.6;
        [[-13, -8], [13, -8], [-13, 8], [13, 8]].forEach(function (p) {
          A(M.tent[2], new THREE.BoxGeometry(2.4, 46, 2.4), cx3 + p[0], cy3 + 23, cz3 + p[1]);
        });
        box(M.tent[2], 34, 3.4, 3, cx3, cy3 + 47, cz3 - 8);
        box(M.tent[2], 3, 3.4, 62, cx3, cy3 + 47, cz3 + 14);
        box(M.darkRock, 7, 6, 7, cx3, cy3 + 41, cz3 + 34);
      });
      for (var cti = 0; cti < 63; cti++) {
        var ctx = 545 + (cti % 9) * 18, ctz = 638 + ((cti / 9) | 0) * 9; /* on the bench */
        box(M.container[cti % M.container.length], 15, 6.4, 7.6,
          ctx, H(ctx, ctz) + 3.4 + (cti % 11 === 0 ? 6.4 : 0), ctz, (r() - 0.5) * 0.08);
      }
    })();
    function makeShip(len, hullMat, containers) {
      var ship = new THREE.Group();
      var hull = new THREE.Mesh(new THREE.CylinderGeometry(len * 0.09, len * 0.045, len, 10), hullMat);
      hull.rotation.z = Math.PI / 2;
      hull.scale.z = 0.62;
      hull.castShadow = true;
      ship.add(hull);
      var bridge = new THREE.Mesh(new THREE.BoxGeometry(len * 0.14, len * 0.13, len * 0.13), M.white);
      bridge.position.set(-len * 0.34, len * 0.1, 0);
      ship.add(bridge);
      if (containers) {
        for (var i = 0; i < 12; i++) {
          var c = new THREE.Mesh(new THREE.BoxGeometry(len * 0.13, len * 0.055, len * 0.11),
            M.container[i % M.container.length]);
          c.position.set(-len * 0.16 + (i % 4) * len * 0.15, len * 0.075 + ((i / 4) | 0) * len * 0.058, 0);
          ship.add(c);
        }
      }
      var wake = new THREE.Mesh(new THREE.PlaneGeometry(len * 1.5, len * 0.22),
        new THREE.MeshBasicMaterial({ color: 0xeaf4f8, transparent: true, opacity: 0.3, depthWrite: false }));
      wake.rotation.x = -Math.PI / 2;
      wake.position.set(-len * 1.05, 0.5, 0);
      ship.add(wake);
      return ship;
    }
    var cargo = makeShip(150, M.red, true);
    var cargoMp = SD.mapPoint(680, 835), ferryMp = SD.mapPoint(880, 760);
    cargo.position.set(cargoMp[0], 2.4, cargoMp[1]);
    cargo.rotation.y = 0.24;
    group.add(cargo);
    movers.ships.push({ obj: cargo, cx: cargoMp[0], cz: cargoMp[1], rad: 170, speed: 0.016, phase: 0 });
    var ferry = makeShip(86, M.white, false);
    ferry.position.set(ferryMp[0], 2, ferryMp[1]);
    group.add(ferry);
    movers.ships.push({ obj: ferry, cx: ferryMp[0], cz: ferryMp[1], rad: 170, speed: 0.024, phase: 2.4 });
    /* bus terminal + buses */
    (function () {
      var x = -430, z = 478, y = H(x, z);
      box(M.concrete, 96, 1, 44, x, y + 0.6, z);
      box(SD.mat.plaster[3], 52, 11, 16, x, y + 6.5, z - 26);
      A(SD.mat.roofs[1], new THREE.BoxGeometry(100, 1, 30), x, y + 14.5, z + 2, 0.08, 0, 0);
      for (var bi2 = 0; bi2 < 5; bi2++) {
        var bx = x - 36 + bi2 * 18;
        box(bi2 % 2 ? M.teal : M.tent[2], 7.4, 6.4, 21, bx, y + 4.4, z + 4);
        box(SD.mat.glassDark, 7.6, 2.2, 19, bx, y + 6.2, z + 4);
      }
    })();
    /* moving vehicles ONLY on fully connected roads: cars bounce at
       the ends of the main street, trucks run the port arterial */
    function makeVehicle(truck, mat) {
      var v = new THREE.Group();
      var body = new THREE.Mesh(new THREE.BoxGeometry(truck ? 17 : 11.5, truck ? 5.4 : 2.6, 5.4), mat);
      body.position.set(truck ? -3.4 : 0, truck ? 4.4 : 2.1, 0);
      body.castShadow = true;
      v.add(body);
      var cab = new THREE.Mesh(new THREE.BoxGeometry(truck ? 5.4 : 6.2, truck ? 5.6 : 2.3, 5),
        truck ? M.white : SD.mat.glassDark);
      cab.position.set(truck ? 7.6 : -0.4, truck ? 4.5 : 4.4, 0);
      v.add(cab);
      var lights = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 3.8), SD.mat.glassLit);
      lights.position.set(truck ? 10.5 : 5.9, 2.3, 0);
      v.add(lights);
      [[-4.4, -2.6], [4.4, -2.6], [-4.4, 2.6], [4.4, 2.6]].forEach(function (wp) {
        var wheel = new THREE.Mesh(new THREE.CylinderGeometry(truck ? 1.9 : 1.3, truck ? 1.9 : 1.3, 0.9, 10), SD.mat.tyre);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(wp[0] * (truck ? 1.7 : 1), truck ? 1.9 : 1.3, wp[1]);
        v.add(wheel);
      });
      group.add(v);
      return v;
    }
    /* straight polyline route (same nodes as the road ribbons):
       vehicles drive the straight runs, never cut corners */
    function straightRoute(pts) {
      var path = new THREE.CurvePath();
      var v = pts.map(function (q) {
        var mp = SD.mapPoint(q[0], q[1]);
        return new THREE.Vector3(mp[0], SD.heightAt(mp[0], mp[1]) + 0.6, mp[1]);
      });
      for (var i = 0; i < v.length - 1; i++)
        path.add(new THREE.LineCurve3(v[i], v[i + 1]));
      return path;
    }
    SD._straightRoute = straightRoute;
    for (var mci = 0; mci < SD.WORLD_CONFIG.movingCars; mci++) {
      var car = makeVehicle(false, M.container[mci % M.container.length]);
      movers.routes.push({ obj: car, kind: 'car', curve: straightRoute(SD.ROAD_ROUTES.main),
        lane: 6, phase: (mci / SD.WORLD_CONFIG.movingCars + (mci % 2) * 0.013) % 1,
        dir: mci % 2 ? -1 : 1, speed: 0.0058 + (mci % 5) * 0.0006 });
    }
    for (var tri = 0; tri < 5; tri++) {
      var truck = makeVehicle(true, M.container[tri % M.container.length]);
      movers.routes.push({ obj: truck, kind: 'car', curve: straightRoute(SD.ROAD_ROUTES.arterial),
        lane: 6.5, phase: 0.45 + tri * 0.09, dir: tri % 2 ? -1 : 1,
        speed: 0.0034 + tri * 0.0003 });
    }
    /* people: tiny walkers in market / station / park (instanced dots) */
    (function () {
      var geo = new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.85, 2.6, 3, 6)
        : new THREE.CylinderGeometry(0.85, 1, 4.4, 6);
      var people = new THREE.InstancedMesh(geo,
        new THREE.MeshStandardMaterial({ roughness: 0.9 }), 90);
      var dummy = new THREE.Object3D();
      var col = new THREE.Color();
      var hubs = [[238, 402], [-180, 706], [330, 498], [238, 500], [330, 322]];
      for (var i = 0; i < 90; i++) {
        var hub = hubs[i % hubs.length];
        var pmp5 = SD.mapPoint(hub[0], hub[1]);
        var px = pmp5[0] + (r() - 0.5) * 70, pz = pmp5[1] + (r() - 0.5) * 34;
        dummy.position.set(px, H(px, pz) + 2.6, pz);
        dummy.rotation.y = r() * 6.3;
        dummy.updateMatrix();
        people.setMatrixAt(i, dummy.matrix);
        col.setHSL(r(), 0.45, 0.42 + r() * 0.3);
        people.setColorAt(i, col);
      }
      group.add(people);
    })();



    /* ================= v5 CITY BLOCKS + DOWNTOWN =================
       Housing blocks: 4 houses per block ringed by a car road (grid),
       front gardens facing the loop. Downtown: many more towers plus
       wide tall mall/office/apartment slabs. Central park in the
       middle of the city. */
    (function () {
      var blockRoad = SD.mat.asphalt;
      function housingBlock(cx, cz) {
        /* loop road: ONE axis-aligned square in world coords so the
           four sides meet at exact right angles (v8 warped each side
           centre separately -> crooked, gapped corners) */
        var cmp9 = SD.mapPoint(cx, cz), cy9 = SD.heightAt(cmp9[0], cmp9[1]);
        SD._rawCoords = true;
        box(blockRoad, 97, 0.7, 13, cmp9[0], cy9 + 0.55, cmp9[1] - 42);
        box(blockRoad, 97, 0.7, 13, cmp9[0], cy9 + 0.55, cmp9[1] + 42);
        box(blockRoad, 13, 0.7, 97, cmp9[0] - 42, cy9 + 0.55, cmp9[1]);
        box(blockRoad, 13, 0.7, 97, cmp9[0] + 42, cy9 + 0.55, cmp9[1]);
        /* centre dashes on the straight loop */
        for (var dsh = -36; dsh <= 36; dsh += 18) {
          box(M.dash, 8, 0.24, 1.1, cmp9[0] + dsh, cy9 + 0.98, cmp9[1] - 42);
          box(M.dash, 8, 0.24, 1.1, cmp9[0] + dsh, cy9 + 0.98, cmp9[1] + 42);
          box(M.dash, 1.1, 0.24, 8, cmp9[0] - 42, cy9 + 0.98, cmp9[1] + dsh);
          box(M.dash, 1.1, 0.24, 8, cmp9[0] + 42, cy9 + 0.98, cmp9[1] + dsh);
        }
        SD._rawCoords = false;
        box(M.green, 72, 0.6, 72, cx, H(cx, cz) + 0.45, cz); /* shared green */
        [[-19, -19, 0], [19, -19, 0], [-19, 19, Math.PI], [19, 19, Math.PI]].forEach(function (h, i) {
          simpleHouse(cx + h[0], cz + h[1], h[2], 0.92,
            SD.mat.plaster[(i + Math.abs((cx / 10) | 0)) % 12], SD.mat.roofs[i % 5], false);
          box(M.green, 16, 0.5, 9, cx + h[0], H(cx + h[0], cz + h[1]) + 0.6,
            cz + h[1] + (h[2] ? 11 : -11)); /* front garden */
        });
        A(SD.mat.bark, new THREE.CylinderGeometry(0.5, 0.8, 9, 6), cx, H(cx, cz) + 4.5, cz);
        A(SD.mat.broadFoliage, new THREE.SphereGeometry(7, 8, 6), cx, H(cx, cz) + 12.5, cz, 0, r() * 3, 0, 1, 0.8, 1);
      }
      /* residential grid west of downtown, clear of airport/port */
      [[-120, 150], [0, 150], [120, 150], [-120, 40], [0, 40], [120, 40]].forEach(function (b) {
        housingBlock(b[0], b[1]);
      });
      /* downtown: extra towers + wide tall slabs */
      [[262, 262, 24, 24, 104], [402, 262, 26, 24, 88], [262, 452, 24, 22, 78],
       [438, 452, 22, 24, 98], [330, 240, 28, 26, 132]].forEach(function (t, i) {
        tower(i % 2 ? M.office : M.glassTower, t[0], t[1], t[2], t[3], t[4], 0);
      });
      [[330, 330, 92, 34, 58, M.apartment], [238, 372, 34, 76, 64, M.office],
       [424, 330, 36, 84, 72, M.apartment], [330, 452, 104, 36, 46, M.office]].forEach(function (t) {
        tower(t[5], t[0], t[1], t[2], t[3], t[4], 0); /* wide + tall */
      });
      /* central park in the middle of downtown */
      (function () {
        var x = 330, z = 392, y = H(x, z);
        box(M.green, 76, 0.8, 52, x, y + 0.5, z);
        box(SD.mat.dirt, 76, 0.95, 5, x, y + 0.55, z);
        box(SD.mat.dirt, 5, 0.95, 52, x, y + 0.55, z);
        A(M.concrete, new THREE.CylinderGeometry(10, 11, 2.2, 18), x, y + 1.6, z);
        A(M.water, new THREE.CylinderGeometry(9, 9, 0.7, 18), x, y + 2.8, z);
        A(M.white, new THREE.ConeGeometry(3, 8, 10), x, y + 6.5, z);
        for (var ti = 0; ti < 12; ti++) {
          var tx = x - 32 + (ti % 6) * 13, tz = z + (ti < 6 ? -19 : 19);
          A(SD.mat.bark, new THREE.CylinderGeometry(0.5, 0.8, 8, 6), tx, y + 4, tz);
          A(SD.mat.broadFoliage, new THREE.SphereGeometry(5.6, 8, 6), tx, y + 11, tz, 0, r() * 3, 0, 1, 0.8, 1);
        }
        for (var bi = 0; bi < 6; bi++) box(SD.mat.wood, 5.4, 1.1, 1.7, x - 28 + bi * 11, y + 1.5, z + 6);
      })();
    })();

    /* ================= BEACH TOURISM (west/central shore) =================
       Clean sand, umbrellas + mats, people relaxing, beach warungs,
       tour boats, small pier, promenade + dusk string lights. Far from
       the east industrial port and from every railway. */
    (function () {
      var sandMat = new THREE.MeshStandardMaterial({ color: 0xe2cda0, roughness: 1 });
      var geo = new THREE.PlaneGeometry(760, 86, 12, 2);
      var pos = geo.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        var bmp3 = SD.mapPoint(-140, 724);
        pos.setZ(i, SD.heightAt(bmp3[0] + pos.getX(i), bmp3[1] + pos.getY(i)) - SD.heightAt(bmp3[0], bmp3[1]));
      }
      geo.computeVertexNormals();
      A(sandMat, geo, -140, H(-140, 724) + 0.42, 724, -Math.PI / 2, 0, 0);
      box(SD.mat.wood, 720, 1.1, 9, -140, H(-140, 684) + 0.8, 684); /* promenade */
      for (var ui = 0; ui < 26; ui++) {
        var ux = -470 + ui * 27 + (r() - 0.5) * 10, uz = 716 + (r() - 0.5) * 34;
        var uy = Math.max(H(ux, uz), 1.2);
        A(SD.mat.darkWood, new THREE.CylinderGeometry(0.22, 0.3, 8.5, 5), ux, uy + 4.2, uz, 0.12, 0, 0.08);
        A(M.tent[ui % M.tent.length], new THREE.ConeGeometry(7.6, 3.2, 10), ux, uy + 9.2, uz);
        box(M.tent[(ui + 2) % M.tent.length], 8.5, 0.35, 5.4, ux + 3, uy + 0.5, uz + 4, r() * 0.8);
        if (ui % 2 === 0) { /* person relaxing on the mat */
          A(M.tent[(ui + 1) % M.tent.length], new THREE.CapsuleGeometry ?
            new THREE.CapsuleGeometry(0.9, 3.4, 3, 6) : new THREE.CylinderGeometry(0.9, 1, 5, 6),
            ux + 3, uy + 1.4, uz + 4, Math.PI / 2.3, r() * 3, 0);
        }
      }
      for (var wi = 0; wi < 6; wi++) { /* beach warungs */
        var wx = -440 + wi * 118, wz = 678;
        simpleHouse(wx, wz, Math.PI, 0.78, SD.mat.wood, SD.mat.roofs[3], false);
        box(M.tent[wi % M.tent.length], 17, 0.6, 8, wx, H(wx, wz) + 7.6, wz + 10, 0);
        box(SD.mat.wood, 14, 2.6, 3.4, wx, H(wx, wz) + 2.2, wz + 10);
      }
      for (var lpi = 0; lpi < 14; lpi++) { /* string-light poles */
        var lx = -470 + lpi * 52, lz = 680;
        A(SD.mat.darkWood, new THREE.CylinderGeometry(0.3, 0.4, 13, 6), lx, H(lx, lz) + 6.5, lz);
        A(SD.mat.glassLit, new THREE.SphereGeometry(0.85, 8, 6), lx + 13, H(lx, lz) + 11.4, lz);
        A(SD.mat.glassLit, new THREE.SphereGeometry(0.85, 8, 6), lx + 26, H(lx, lz) + 10.6, lz);
        A(SD.mat.glassLit, new THREE.SphereGeometry(0.85, 8, 6), lx + 39, H(lx, lz) + 11.4, lz);
      }
      for (var tbi = 0; tbi < 6; tbi++) { /* tour boats at the small pier */
        var tbx = -360 + tbi * 72, tbz = 792 + (tbi % 2) * 26;
        A(tbi % 2 ? M.teal : M.red, new THREE.CylinderGeometry(3.2, 1.4, 19, 8),
          tbx, 1.6, tbz, 0, r() * 0.7 - 0.35, Math.PI / 2);
        box(M.white, 7, 3.4, 5.4, tbx - 2, 4.4, tbz);
        box(M.tent[tbi % M.tent.length], 10, 0.5, 7, tbx, 6.6, tbz);
      }
    })();

    /* ================= AIRPORT FURNITURE ================= */
    function parkedPlane(x, z, ry, s, bodyMat) {
      var y = SD.RUNWAY.h;
      var M4 = mat4(x, y, z, 0, ry, 0, s, s, s);
      function L(mat, geo, lx, ly, lz, rx, lry, rz) {
        if (!colMap.has(mat)) colMap.set(mat, []);
        colMap.get(mat).push({ geo: geo, m: M4.clone().multiply(mat4(lx, ly, lz, rx, lry, rz)) });
      }
      L(bodyMat, new THREE.CylinderGeometry(4.6, 3.4, 52, 12), 0, 7, 0, 0, 0, Math.PI / 2);
      L(SD.mat.glassDark, new THREE.BoxGeometry(30, 2, 8.6), 2, 8.6, 0);
      L(bodyMat, new THREE.BoxGeometry(13, 1.1, 52), -2, 6.4, 0);
      L(M.teal, new THREE.BoxGeometry(9, 13, 1.1), -25, 13.5, 0, 0, 0, 0.3);
      L(bodyMat, new THREE.BoxGeometry(8, 0.9, 22), -25, 10.5, 0);
      [-13, 13].forEach(function (wz) {
        L(SD.mat.metal, new THREE.CylinderGeometry(2.5, 2.5, 8, 10), -1, 4.6, wz, 0, 0, Math.PI / 2);
      });
      [[-16, 0], [4, -4], [4, 4]].forEach(function (wp) {
        L(SD.mat.tyre, new THREE.CylinderGeometry(1.7, 1.7, 1.1, 10), wp[0], 1.7, wp[1], Math.PI / 2, 0, 0);
      });
      /* nav lights: red left, green right */
      L(new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2222, emissiveIntensity: 2.4 }),
        new THREE.SphereGeometry(0.8, 7, 6), -2, 6.8, -26);
      L(new THREE.MeshStandardMaterial({ color: 0x003300, emissive: 0x22ff66, emissiveIntensity: 2.4 }),
        new THREE.SphereGeometry(0.8, 7, 6), -2, 6.8, 26);
    }
    (function () {
      var ry7 = SD.RUNWAY.h;
      /* passenger terminal + jet bridges + parked airliners */
      box(M.white, 120, 20, 34, 238, ry7 + 10, 492);
      box(M.glassTower, 104, 12, 1.2, 238, ry7 + 9, 509.6);
      A(M.teal, new THREE.BoxGeometry(126, 2, 40), 238, ry7 + 21, 492, 0.06, 0, 0);
      [196, 238, 280].forEach(function (jx) {
        box(M.concrete, 4.4, 4.4, 26, jx, ry7 + 8, 522, 0.18);
      });
      parkedPlane(196, 512, Math.PI / 2 + 0.16, 0.92, M.white);
      parkedPlane(282, 512, Math.PI / 2 - 0.12, 0.92, M.white);
      /* ATC tower with glass cab */
      A(M.concrete, new THREE.CylinderGeometry(3.4, 5.2, 46, 10), 318, ry7 + 23, 470);
      A(SD.mat.glassDark, new THREE.CylinderGeometry(8.4, 6.8, 7, 10), 318, ry7 + 49.5, 470);
      A(M.concrete, new THREE.CylinderGeometry(9.4, 9.4, 1.6, 10), 318, ry7 + 53.8, 470);
      var radar = new THREE.Group();
      var dish = new THREE.Mesh(new THREE.BoxGeometry(13, 3.4, 1), M.white);
      dish.position.y = 2.4;
      radar.add(dish);
      var radMp = SD.mapPoint(318, 470);
      radar.position.set(radMp[0], ry7 + 54.6, radMp[1]);
      group.add(radar);
      movers.spinners.push({ obj: radar, axis: 'y', speed: 0.9 });
      /* cargo terminal + service vehicles */
      box(SD.mat.plaster[9], 62, 17, 34, 96, ry7 + 8.5, 452);
      box(SD.mat.darkWood, 40, 11, 0.8, 96, ry7 + 6.5, 469.4);
      for (var svi = 0; svi < 5; svi++) {
        box(M.white, 8.6, 3.6, 4.4, 150 + svi * 30, ry7 + 2.6, 526 + (svi % 2) * 12, svi * 0.4);
        box(M.tent[2], 6.4, 2.2, 3.6, 158 + svi * 30, ry7 + 1.8, 532 + (svi % 2) * 10, svi * 0.3);
      }
      /* helipad + helicopter */
      A(M.concrete, new THREE.CylinderGeometry(17, 17, 1, 24), 330, ry7 + 0.6, 548);
      box(M.white, 2.2, 0.5, 13, 324.5, ry7 + 1.3, 548);
      box(M.white, 2.2, 0.5, 13, 335.5, ry7 + 1.3, 548);
      box(M.white, 11, 0.5, 2.2, 330, ry7 + 1.3, 548);
      (function () {
        var heli = new THREE.Group();
        var body = new THREE.Mesh(new THREE.SphereGeometry(5.4, 12, 10), M.teal);
        body.scale.set(1.5, 0.92, 0.95);
        body.position.y = 5.6;
        heli.add(body);
        var tail = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 17, 8), M.teal);
        tail.rotation.z = Math.PI / 2 - 0.1;
        tail.position.set(-13, 6.4, 0);
        heli.add(tail);
        var rotor = new THREE.Group();
        for (var bi3 = 0; bi3 < 2; bi3++) {
          var blade = new THREE.Mesh(new THREE.BoxGeometry(30, 0.35, 1.7), M.darkRock);
          blade.rotation.y = bi3 * Math.PI / 2;
          rotor.add(blade);
        }
        rotor.position.y = 11.4;
        heli.add(rotor);
        movers.spinners.push({ obj: rotor, axis: 'y', speed: 7 });
        var heliMp = SD.mapPoint(330, 548);
        heli.position.set(heliMp[0], ry7 + 1.2, heliMp[1]);
        heli.rotation.y = 0.7;
        group.add(heli);
      })();
      /* military corner: hangar + generic jets */
      box(SD.mat.plaster[8], 56, 16, 36, -352, ry7 + 8, 492);
      A(SD.mat.roofs[1], new THREE.BoxGeometry(60, 1.2, 40), -352, ry7 + 17, 492, 0.1, 0, 0);
      [[-330, 512], [-372, 512]].forEach(function (p) {
        parkedPlane(p[0], p[1], Math.PI / 2, 0.52, M.concrete);
      });
      /* v8 airfields (below) replace the old dirt strips here: the old
         pair sat at the opposite rotation sign and crossed the new
         runways, so they are intentionally not built any more */
    })();
    /* AI traffic: one plane flying the circuit, one taxiing, one departing */
    function aiPlane(s) {
      var g = new THREE.Group();
      var body = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.4, 38, 10), M.white);
      body.rotation.z = Math.PI / 2;
      g.add(body);
      var wing = new THREE.Mesh(new THREE.BoxGeometry(9, 0.8, 38), M.white);
      wing.position.set(-1, -0.4, 0);
      g.add(wing);
      var tail = new THREE.Mesh(new THREE.BoxGeometry(6.4, 9, 0.8), M.teal);
      tail.position.set(-18, 4.6, 0);
      tail.rotation.z = 0.3;
      g.add(tail);
      var rl = new THREE.Mesh(new THREE.SphereGeometry(0.7, 6, 5),
        new THREE.MeshStandardMaterial({ emissive: 0xff2222, emissiveIntensity: 3, color: 0x330000 }));
      rl.position.set(-1, 0, -19);
      g.add(rl);
      var gl = rl.clone();
      gl.material = new THREE.MeshStandardMaterial({ emissive: 0x22ff66, emissiveIntensity: 3, color: 0x003300 });
      gl.position.z = 19;
      g.add(gl);
      var strobe = new THREE.Mesh(new THREE.SphereGeometry(0.8, 6, 5),
        new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 3, color: 0x333333 }));
      strobe.position.set(-19, 2, 0);
      g.add(strobe);
      movers.blinkers.push(strobe);
      g.scale.setScalar(s || 1);
      group.add(g);
      return g;
    }
    movers.planes.push({ obj: aiPlane(1), kind: 'circuit', phase: 0 });
    movers.planes.push({ obj: aiPlane(0.8), kind: 'depart', phase: 0.45 });
    movers.planes.push({ obj: aiPlane(0.7), kind: 'taxi', phase: 0.2 });

    /* ================= v8 NEW TOWNS, AIRFIELDS, DETAILS =================
       Six new settlements on flattened benches, a second regional
       airport, four village strips, a northern rail line, an east
       river with bridges, fields/gardens and town landmarks. All in
       design coords, deformed once; benches keep everything on land. */
    movers.routes = movers.routes || [];
    function townLabel(text, x, z, y) {
      var c = document.createElement('canvas'); c.width = 512; c.height = 96;
      var g = c.getContext('2d');
      g.fillStyle = 'rgba(6,24,42,0.72)'; g.fillRect(56, 18, 400, 58);
      g.strokeStyle = 'rgba(255,214,150,0.8)'; g.lineWidth = 3; g.strokeRect(56, 18, 400, 58);
      g.fillStyle = '#ffe2a0'; g.font = '700 34px system-ui'; g.textAlign = 'center';
      g.fillText(text.toUpperCase(), 256, 58);
      var tex = new THREE.CanvasTexture(c);
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      var mp = SD.mapPoint(x, z);
      sp.position.set(mp[0], y, mp[1]);
      sp.scale.set(132, 25, 1);
      sp.userData.lodLabel = true;
      group.add(sp);
      movers.routes.push({ obj: sp, kind: 'label' });
      return sp;
    }
    function buildAirfield(a) {
      /* Build in WORLD coords along the deformed runway axis: placing
         each marking in design coords and deforming it separately
         bent the centreline/thresholds off the runway box axis. */
      var x = a.x, z = a.z, y = a.h, ry = -a.worldHeading;
      var cos = a.axisX, sin = a.axisZ;
      function L(dx, dz) { return [x + dx * cos - dz * sin, z + dx * sin + dz * cos]; }
      SD._rawCoords = true;
      box(SD.mat.asphalt, a.len, 1.1, a.wid, x, y + 0.55, z, ry);
      box(M.concrete, a.len * 0.34, 0.9, a.wid * 1.9, L(0, a.wid * 1.25)[0], y + 0.45, L(0, a.wid * 1.25)[1], ry); /* apron */
      box(SD.mat.asphalt, a.len * 0.72, 0.8, 13, L(0, a.wid * 0.82)[0], y + 0.4, L(0, a.wid * 0.82)[1], ry); /* taxiway */
      [-1, 1].forEach(function (e) {
        for (var ti = -2; ti <= 2; ti++) {
          var tp = L(e * (a.len / 2 - 22), ti * a.wid * 0.16);
          box(M.white, 30, 0.5, 3.2, tp[0], y + 1.25, tp[1], ry); /* threshold bars */
        }
        var np = L(e * (a.len / 2 - 58), 0);
        box(M.white, 22, 0.5, 9, np[0], y + 1.25, np[1], ry); /* runway number block */
      });
      for (var di = -5; di <= 5; di++) {
        var dp2 = L(di * a.len / 12, 0);
        box(M.dash, 24, 0.45, 2.2, dp2[0], y + 1.22, dp2[1], ry); /* centreline */
      }
      for (var li2 = -6; li2 <= 6; li2++) {
        [-1, 1].forEach(function (side) {
          var ep = L(li2 * a.len / 13, side * (a.wid / 2 + 3));
          A(SD.mat.glassLit, new THREE.SphereGeometry(0.9, 7, 6), ep[0], y + 1.6, ep[1]);
        });
      }
      /* terminal / hangar / tower sized by kind */
      var tp2 = L(-a.len * 0.18, a.wid * 1.75);
      box(M.white, a.kind === 'airport' ? 86 : 38, a.kind === 'airport' ? 17 : 10,
        a.kind === 'airport' ? 28 : 18, tp2[0], y + (a.kind === 'airport' ? 8.5 : 5), tp2[1], ry);
      var gp = L(-a.len * 0.18, a.wid * 1.75 - (a.kind === 'airport' ? 14.4 : 9.4));
      box(M.glassTower, a.kind === 'airport' ? 72 : 28, 6, 1, gp[0], y + 7, gp[1], ry);
      var hp = L(a.len * 0.22, a.wid * 1.7);
      box(SD.mat.plaster[8], 44, 13, 30, hp[0], y + 6.5, hp[1], ry);
      A(SD.mat.roofs[1], new THREE.BoxGeometry(48, 1.1, 34), hp[0], y + 13.6, hp[1], 0.08, ry, 0);
      if (a.kind === 'airport') {
        var cp = L(a.len * 0.38, a.wid * 1.65);
        A(M.concrete, new THREE.CylinderGeometry(3, 4.6, 38, 10), cp[0], y + 19, cp[1]);
        A(SD.mat.glassDark, new THREE.CylinderGeometry(7.6, 6.2, 6.4, 10), cp[0], y + 41, cp[1]);
        A(M.concrete, new THREE.CylinderGeometry(8.6, 8.6, 1.4, 10), cp[0], y + 44.8, cp[1]);
      }
      /* parked light aircraft on apron */
      [-0.08, 0.1].forEach(function (fx, i) {
        var pp = L(a.len * fx, a.wid * 1.28);
        box(M.white, 24, 3.4, 4.6, pp[0], y + 3.4, pp[1], ry + (i ? 0.5 : -0.4));
        box(i ? M.teal : M.red, 6, 0.7, 25, pp[0], y + 5.2, pp[1], ry + (i ? 0.5 : -0.4));
        box(M.teal, 5, 6, 0.8, pp[0] - 11, y + 6, pp[1], ry);
      });
      SD._rawCoords = false;
      townLabel(a.name + ' ' + a.code, a.dx, a.dz - a.wid * 2.1, y + 92);
    }
    SD.AIRFIELDS.slice(1).forEach(buildAirfield);
    townLabel('Sable Intl SBL', 0, 470, 104);

    function buildTown(t, opts) {
      var x = t.x, z = t.z, y = H(x, z);
      box(M.concrete, 190, 0.7, 118, x, y + 0.35, z); /* town ground */
      for (var hi = 0; hi < 12; hi++) {
        var hx = x - 84 + (hi % 6) * 34, hz = z + (hi < 6 ? -34 : 34);
        if (Math.abs(hx - x) < 20) continue;
        simpleHouse(hx, hz, hi < 6 ? 0 : Math.PI, 0.86 + (hi % 3) * 0.08,
          SD.mat.plaster[(hi + opts.seed) % 12], SD.mat.roofs[(hi + opts.seed) % 5], false);
        box(M.green, 17, 0.5, 9, hx, H(hx, hz) + 0.55, hz + (hi < 6 ? 11 : -11)); /* garden */
      }
      /* market */
      var mx = x - 62, mz = z + 58;
      box(SD.mat.wood, 42, 1.1, 26, mx, H(mx, mz) + 0.6, mz);
      A(SD.mat.roofs[3], new THREE.BoxGeometry(48, 0.7, 17), mx, H(mx, mz) + 11.5, mz - 6.5, 0.36, 0, 0);
      A(SD.mat.roofs[3], new THREE.BoxGeometry(48, 0.7, 17), mx, H(mx, mz) + 11.5, mz + 6.5, -0.36, 0, 0);
      for (var ti3 = 0; ti3 < 6; ti3++) {
        A(M.tent[(ti3 + opts.seed) % M.tent.length], new THREE.ConeGeometry(5.8, 4.2, 4),
          mx - 18 + (ti3 % 3) * 18, H(mx, mz) + 5.8, mz + 24 + ((ti3 / 3) | 0) * 12, 0, Math.PI / 4, 0);
      }
      /* school + yard */
      var sx = x + 62, sz = z - 56;
      box(SD.mat.plaster[2], 40, 12, 19, sx, H(sx, sz) + 6, sz);
      A(SD.mat.roofs[0], new THREE.BoxGeometry(44, 1, 23), sx, H(sx, sz) + 12.6, sz, 0.1, 0, 0);
      box(M.green, 42, 0.5, 24, sx, H(sx, sz) + 0.5, sz + 24);
      /* clinic / hospital */
      var hx2 = x + 66, hz2 = z + 56;
      box(M.white, opts.big ? 48 : 34, opts.big ? 24 : 15, 24, hx2, H(hx2, hz2) + (opts.big ? 12 : 7.5), hz2);
      box(M.red, 2.6, 9, 0.8, hx2, H(hx2, hz2) + (opts.big ? 19 : 11), hz2 + 12.4);
      box(M.red, 9, 2.6, 0.8, hx2, H(hx2, hz2) + (opts.big ? 19 : 11), hz2 + 12.4);
      /* SPBU */
      var px = x - 66, pz = z - 56;
      box(M.white, 30, 1.5, 21, px, H(px, pz) + 12, pz);
      box(M.red, 30, 2.2, 0.9, px, H(px, pz) + 12, pz + 10.8);
      [[-12, -8], [12, -8], [-12, 8], [12, 8]].forEach(function (p) {
        A(M.white, new THREE.CylinderGeometry(0.7, 0.8, 12, 8), px + p[0], H(px, pz) + 6, pz + p[1]);
      });
      for (var pi4 = 0; pi4 < 3; pi4++) box(M.red, 2.2, 4.2, 1.5, px - 8 + pi4 * 8, H(px, pz) + 2.1, pz);
      /* place of worship: dome + minaret (generic) */
      var wx = x, wz = z - 58;
      box(M.white, 28, 13, 28, wx, H(wx, wz) + 6.5, wz);
      A(M.teal, new THREE.SphereGeometry(10.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), wx, H(wx, wz) + 13, wz);
      A(M.white, new THREE.CylinderGeometry(2, 2.8, 36, 9), wx + 19, H(wx, wz) + 18, wz - 9);
      A(M.teal, new THREE.ConeGeometry(3.2, 7.5, 9), wx + 19, H(wx, wz) + 39.5, wz - 9);
      /* fields / gardens / orchard around town */
      for (var fi3 = 0; fi3 < 5; fi3++) {
        var fx3 = x - 150 + fi3 * 74, fz3 = z + (fi3 % 2 ? 104 : -104);
        if (H(fx3, fz3) < 3) continue;
        box([M.rice, SD.mat.crop, M.wheat, M.tea, M.green][(fi3 + opts.seed) % 5],
          62, 1.1, 42, fx3, H(fx3, fz3) + 0.9, fz3, (fi3 % 3 - 1) * 0.12);
      }
      for (var oi = 0; oi < 14; oi++) {
        var ox2 = x - 120 + (oi % 7) * 40, oz2 = z + (oi < 7 ? -86 : 86);
        if (H(ox2, oz2) < 3) continue;
        A(SD.mat.bark, new THREE.CylinderGeometry(0.5, 0.8, 7, 6), ox2, H(ox2, oz2) + 3.5, oz2);
        A(SD.mat.broadFoliage, new THREE.SphereGeometry(5.8, 8, 6), ox2, H(ox2, oz2) + 10, oz2, 0, r() * 3, 0, 1, 0.82, 1);
      }
      townLabel(t.name, x, z, y + 86);
    }
    buildTown({ name: 'Lakeview', x: 300, z: -30 }, { seed: 1, big: true });
    buildTown({ name: 'Kestrel Vale', x: 60, z: 205 }, { seed: 2 });
    buildTown({ name: 'Westmere', x: -650, z: 250 }, { seed: 3 });
    buildTown({ name: 'Northwatch', x: -430, z: 40 }, { seed: 4 });
    buildTown({ name: 'Southgarden', x: -420, z: 610 }, { seed: 5 });
    buildTown({ name: 'Eastfield', x: 700, z: 20 }, { seed: 6, big: true });
    townLabel('Sable City', 330, 330, H(330, 330) + 190);
    townLabel('East Port', 690, 640, 112);
    townLabel('Beach Resort', -140, 724, 92);

    /* east river: lake -> Lakeview -> Eastfield -> south floodplain */
    ribbon([[220, -110], [320, -20], [450, 55], [590, 135], [700, 250], [760, 390]], 10, 20, M.river, 0.8);
    /* north river: ridge -> Northwatch -> Westmere valley */
    ribbon([[-90, -500], [-210, -330], [-330, -150], [-430, 10], [-560, 150], [-650, 300]], 8, 16, M.river, 0.8);
    /* bridges where highways cross the new rivers (continuous decks) */
    /* bridge deck heading = the straight highway run it carries */
    [[[450, 55], [300, -30], [700, 20]], [[590, 135], [700, 20], [580, 380]],
     [[-430, 10], [-560, 150], [-430, 40]], [[-560, 150], [-650, 250], [-430, 40]]
    ].forEach(function (b) {
      var c = SD.mapPoint(b[0][0], b[0][1]);
      var pa = SD.mapPoint(b[1][0], b[1][1]), pb = SD.mapPoint(b[2][0], b[2][1]);
      var ang = Math.atan2(pb[1] - pa[1], pb[0] - pa[0]);
      var ux = Math.cos(ang), uz = Math.sin(ang), vx = -uz, vz = ux;
      var by = SD.heightAt(c[0], c[1]) + 7;
      SD._rawCoords = true;
      box(SD.mat.asphalt, 96, 2, 17, c[0], by, c[1], -ang);
      [-1, 1].forEach(function (side) {
        box(M.white, 96, 1.4, 0.8, c[0] + vx * side * 8, by + 1.8, c[1] + vz * side * 8, -ang);
        box(M.red, 96, 0.5, 0.9, c[0] + vx * side * 8, by + 2.7, c[1] + vz * side * 8, -ang);
      });
      box(M.dash, 52, 0.24, 1.1, c[0], by + 1.15, c[1], -ang);
      [-32, 0, 32].forEach(function (off) {
        A(M.concrete, new THREE.CylinderGeometry(2.2, 3, 16, 8),
          c[0] + ux * off, by - 8, c[1] + uz * off);
        box(M.concrete, 3, 2, 19, c[0] + ux * off, by - 2, c[1] + uz * off, -ang);
      });
      SD._rawCoords = false;
    });
    /* northern rail line linking the new towns (inland) */
    var northCurve = buildTrack(railCurve([
      [-650, 292], [-560, 190], [-430, 82], [-306, 104], [-120, 150],
      [60, 238], [300, 34], [500, 42], [700, 62], [790, -28]
    ]), false);
    station(60, 252, 0, false);
    station(300, 48, 0, false);
    station(700, 76, 0, true);
    [-520, -180, 180, 560].forEach(function (sx2) { signal(sx2, sx2 < 0 ? 120 : 58); });
    levelCrossing(60, 240, 0);
    levelCrossing(700, 64, 0);
    movers.trains.push({ obj: makeTrain(4, liveries.orange, [liveries.teal, M.white, liveries.blue]),
      curve: northCurve, off: 0, speed: 0.0046, phase: 0.22, dir: 1 });
    movers.trains.push({ obj: makeTrain(5, liveries.teal, [M.darkRock], true),
      curve: northCurve, off: 0, speed: 0.0036, phase: 0.74, dir: -1 });
    /* town landmarks: radio tower, geothermal plant, quarry, stadium */
    (function () {
      var x = 382, z = -92, y = H(x, z);
      A(SD.mat.metal, new THREE.CylinderGeometry(0.9, 3.8, 88, 6), x, y + 44, z);
      box(SD.mat.metal, 16, 1.1, 1.1, x, y + 68, z);
      box(SD.mat.metal, 11, 1.1, 1.1, x, y + 80, z, Math.PI / 2);
      var lamp2 = new THREE.Mesh(new THREE.SphereGeometry(1.7, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2222, emissiveIntensity: 2.8 }));
      var lmp4 = SD.mapPoint(x, z);
      lamp2.position.set(lmp4[0], SD.heightAt(lmp4[0], lmp4[1]) + 89.5, lmp4[1]);
      group.add(lamp2);
      movers.blinkers.push(lamp2);
      /* geothermal plant near Northwatch */
      var gx = -512, gz = -28, gy = H(gx, gz);
      box(M.white, 58, 20, 34, gx, gy + 10, gz);
      A(M.teal, new THREE.BoxGeometry(62, 2.4, 38), gx, gy + 21, gz, 0.08, 0, 0);
      [-18, 0, 18].forEach(function (off) {
        A(M.concrete, new THREE.CylinderGeometry(5, 7, 30, 12), gx + off, gy + 15, gz - 30);
      });
      /* quarry terraces near Westmere */
      var qx = -742, qz = 168;
      for (var qi = 0; qi < 4; qi++) {
        A(qi % 2 ? M.darkRock : SD.mat.stone,
          new THREE.CylinderGeometry(62 - qi * 12, 68 - qi * 12, 6, 22),
          qx, H(qx, qz) + 3 + qi * 5.6, qz);
      }
      box(M.tent[2], 14, 6.5, 8, qx + 22, H(qx, qz) + 27, qz + 14, 0.5);
      /* Eastfield stadium */
      var ex = 612, ez = -58, ey = H(ex, ez);
      A(M.concrete, new THREE.TorusGeometry(40, 8, 8, 34), ex, ey + 8, ez, Math.PI / 2, 0, 0, 1.3, 1, 0.6);
      A(M.green, new THREE.CircleGeometry(38, 30), ex, ey + 2, ez, -Math.PI / 2, 0, 0, 1.3, 1, 1);
      [[-50, -26], [50, -26], [-50, 26], [50, 26]].forEach(function (p) {
        A(SD.mat.metal, new THREE.CylinderGeometry(0.6, 0.9, 34, 6), ex + p[0], ey + 17, ez + p[1]);
        box(SD.mat.glassLit, 8.5, 3.8, 1, ex + p[0], ey + 35, ez + p[1], Math.atan2(-p[0], -p[1]));
      });
      /* plantation grids: palm + tea near Eastfield/Southgarden */
      for (var ppi2 = 0; ppi2 < 7; ppi2++) {
        for (var ppj = 0; ppj < 5; ppj++) {
          var ppx = 560 + ppi2 * 30, ppz = 300 + ppj * 30;
          if (H(ppx, ppz) > 3 && H(ppx, ppz) < 60) palmTree(ppx, ppz, 0.9);
          var ttx2 = -520 + ppi2 * 26, ttz2 = 660 + ppj * 22;
          if (H(ttx2, ttz2) > 3) box(M.tea, 22, 1.6, 15, ttx2, H(ttx2, ttz2) + 1.1, ttz2, 0.1);
        }
      }
    })();
    /* intercity cars on the new highways (route-following, connected) */
    function routeCurve(pts) { return SD._straightRoute(pts); }
    [[[-40, 396], [0, 300], [60, 205], [180, 90], [300, -30], [470, -10], [700, 20]],
     [[-40, 430], [-260, 360], [-650, 250], [-560, 150], [-430, 40]],
     [[330, 330], [150, 310], [60, 205], [-120, 180], [-306, 128]],
     [[-420, 610], [-300, 660], [-140, 684], [120, 660], [430, 640], [690, 640]]
    ].forEach(function (pts, ri2) {
      var curve = routeCurve(pts);
      for (var ci3 = 0; ci3 < 3; ci3++) {
        var veh = makeVehicle(ci3 === 2, M.container[(ri2 + ci3) % M.container.length]);
        movers.routes.push({ obj: veh, kind: 'car', curve: curve, lane: 5.5,
          phase: (ci3 * 0.31 + ri2 * 0.13) % 1, dir: ci3 % 2 ? -1 : 1,
          speed: 0.0038 + ci3 * 0.0007 });
      }
    });
    /* ships on real routes: port <-> SE islet, beach <-> islet */
    movers.ships[0].route = routeCurve([[690, 820], [820, 800], [980, 700], [1080, 650]]);
    movers.ships[0].phase = 0.1; movers.ships[0].dir = 1; movers.ships[0].speed = 0.0022;
    movers.ships[1].route = routeCurve([[-140, 810], [180, 850], [560, 830], [900, 760], [1080, 660]]);
    movers.ships[1].phase = 0.55; movers.ships[1].dir = -1; movers.ships[1].speed = 0.0016;
    /* AI planes fly airfield-to-airfield routes with takeoff/landing */
    movers.planes.forEach(function (p, i) {
      p.kind = 'route';
      p.from = SD.AIRFIELDS[i % SD.AIRFIELDS.length];
      p.to = SD.AIRFIELDS[(i + 2) % SD.AIRFIELDS.length];
      p.phase = i * 0.33;
      p.speed = 0.0085 + i * 0.0012;
    });
    movers.planes.push({ obj: aiPlane(0.62), kind: 'route',
      from: SD.AIRFIELDS[1], to: SD.AIRFIELDS[0], phase: 0.72, speed: 0.0078 });

    /* ================= v12 BIOME & FIELD VARIETY =================
       Anti-generic pass: patchwork field districts with hedgerows and
       poplar windbreaks, coastal tambak ponds, silo/grain landmarks,
       glasshouses, climate-specific houses (steep A-frame alpine,
       flat-roof whitewash coast), lake jetty + reeds, river willows,
       flowering street trees, windpumps, an alpine observatory and
       two extra navigation beacons. Own rng stream; every solid part
       is height-guarded so the placement audit stays clean, and all
       parts merge by material like the rest of the landmarks. */
    (function biomeVariety() {
      var vr = SD.rng(120122);
      var ploughed = new THREE.MeshStandardMaterial({ color: 0x6e5638, roughness: 1 });
      var fallow = new THREE.MeshStandardMaterial({ color: 0xb3a06a, roughness: 1 });
      var youngCrop = new THREE.MeshStandardMaterial({ color: 0x7fae4e, roughness: 1 });
      var lavender = new THREE.MeshStandardMaterial({ color: 0x8a7aa8, roughness: 1 });
      var sunflower = new THREE.MeshStandardMaterial({ color: 0xc9a83e, roughness: 1 });
      var hedge = new THREE.MeshStandardMaterial({ color: 0x35582e, roughness: 1 });
      var siloMat = new THREE.MeshStandardMaterial({ color: 0xcac2b2, roughness: 0.55, metalness: 0.45 });
      var glasshouse = new THREE.MeshStandardMaterial({
        color: 0x9fd4d8, roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.55 });
      var blossomPink = new THREE.MeshStandardMaterial({ color: 0xd89ab0, roughness: 1 });
      var blossomGold = new THREE.MeshStandardMaterial({ color: 0xd9b95e, roughness: 1 });
      function slopeH(x, z) {
        return Math.max(Math.abs(H(x + 14, z) - H(x - 14, z)),
          Math.abs(H(x, z + 14) - H(x, z - 14))) / 28;
      }
      function poplar(x, z, s) {
        var y = H(x, z);
        if (y < 2.5) return;
        A(SD.mat.bark, new THREE.CylinderGeometry(0.45 * s, 0.8 * s, 10 * s, 6), x, y + 5 * s, z);
        A(SD.mat.pineFoliage, new THREE.SphereGeometry(4.8 * s, 8, 7),
          x, y + 19 * s, z, 0, vr() * 3, 0, 0.58, 2.15, 0.58);
      }
      function windbreak(x, z, len, vertical) {
        var n = Math.max(2, Math.round(len / 17));
        for (var i = 0; i <= n; i++) {
          var t = -len / 2 + len * i / n;
          poplar(vertical ? x : x + t, vertical ? z + t : z, 0.9 + vr() * 0.3);
        }
      }
      function hedgerow(x, z, len, vertical) {
        var n = Math.max(2, Math.round(len / 16));
        for (var i = 0; i < n; i++) {
          var t = -len / 2 + len * (i + 0.5) / n;
          var hx = vertical ? x : x + t, hz = vertical ? z + t : z;
          if (H(hx, hz) < 1.2) continue;
          box(hedge, vertical ? 2.6 : len / n + 1.5, 2.6 + vr() * 1.2,
            vertical ? len / n + 1.5 : 2.6, hx, H(hx, hz) + 1.2, hz);
        }
      }
      /* one patchwork field: terrain-following slab + hedges on two
         sides, so districts read as worked land, not green paint */
      function fieldCell(x, z, w, d, mat) {
        if (H(x, z) < 3 || slopeH(x, z) > 0.42) return false;
        var corners = [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2],
          [x - w / 2, z + d / 2], [x + w / 2, z + d / 2]];
        for (var ci = 0; ci < 4; ci++) if (H(corners[ci][0], corners[ci][1]) < 0.8) return false;
        slab(mat, x, z, w, d, 0.55);
        hedgerow(x, z - d / 2, w, false);
        hedgerow(x - w / 2, z, d, true);
        return true;
      }
      var fieldMats = [M.wheat, SD.mat.crop, youngCrop, ploughed, M.tea, fallow, lavender, sunflower];
      /* Southgarden farm district (west of town, off the beach road) */
      [[-545, 545], [-475, 542], [-548, 598], [-478, 596]].forEach(function (c, i) {
        fieldCell(c[0], c[1], 62, 44, fieldMats[i % fieldMats.length]);
      });
      windbreak(-580, 570, 110, true);
      /* valley fields south of the mountain road, north of the orchard */
      [[-95, 155], [-25, 138]].forEach(function (c, i) {
        fieldCell(c[0], c[1], 62, 42, fieldMats[(i + 4) % fieldMats.length]);
      });
      windbreak(-60, 182, 120, false);
      /* east coastal fields between the villas and the oil palms */
      [[662, 448], [716, 416]].forEach(function (c, i) {
        fieldCell(c[0], c[1], 56, 40, i ? M.rice : sunflower);
      });
      /* delta rice paddies west of the fishing hamlet */
      [[-702, 535], [-655, 575]].forEach(function (c) {
        fieldCell(c[0], c[1], 50, 38, M.rice);
      });
      /* hay bales + a scarecrow in the Southgarden wheat */
      for (var hb = 0; hb < 7; hb++) {
        var hbx = -565 + vr() * 42, hbz = 532 + vr() * 26;
        A(M.wheat, new THREE.CylinderGeometry(2.6, 2.6, 4.4, 10),
          hbx, H(hbx, hbz) + 2.6, hbz, 0, vr() * 3, Math.PI / 2);
      }
      (function scarecrow(x, z) {
        var y = H(x, z);
        A(SD.mat.darkWood, new THREE.CylinderGeometry(0.28, 0.36, 9, 5), x, y + 4.5, z);
        box(SD.mat.darkWood, 7.5, 0.5, 0.5, x, y + 7.4, z, 0.4);
        box(M.tent[0], 3.4, 4.6, 1.6, x, y + 5.6, z, 0.4);
        A(M.wheat, new THREE.ConeGeometry(2.6, 1.8, 9), x, y + 9.6, z);
      })(-532, 552);

      /* ---- silo cluster + gambrel barn (Southgarden grain landmark) ---- */
      function silo(x, z, hgt, rad) {
        var y = H(x, z);
        A(siloMat, new THREE.CylinderGeometry(rad, rad, hgt, 14), x, y + hgt / 2, z);
        A(M.red, new THREE.ConeGeometry(rad * 1.12, rad * 0.85, 14), x, y + hgt + rad * 0.42, z);
        box(SD.mat.metal, 0.7, hgt * 0.92, 0.7, x + rad + 0.5, y + hgt * 0.46, z);
        return y;
      }
      (function grainYard(x, z) {
        var y = H(x, z);
        box(M.ballast, 66, 1, 52, x, y + 0.5, z); /* gravel yard */
        silo(x - 18, z - 10, 42, 8.5);
        silo(x - 2, z - 12, 36, 7.5);
        silo(x + 12, z - 10, 30, 6.5);
        /* elevator tower + conveyor up to the tallest silo */
        box(siloMat, 11, 48, 11, x + 24, y + 24, z - 10);
        A(M.red, new THREE.ConeGeometry(8.6, 6, 4), x + 24, y + 51, z - 10, 0, Math.PI / 4, 0);
        A(SD.mat.metal, new THREE.BoxGeometry(46, 2.2, 2.6), x + 2, y + 43, z - 10, 0, 0, 0.1);
        /* gambrel barn: red walls, two-pitch roof, white door cross */
        var bx = x - 6, bz = z + 16, by = H(bx, bz);
        box(M.red, 34, 13, 22, bx, by + 6.5, bz);
        box(M.red, 30, 6, 17, bx, by + 16, bz);
        [-1, 1].forEach(function (side) {
          A(SD.mat.roofs[1], new THREE.BoxGeometry(36, 0.6, 9.5),
            bx, by + 15.6, bz + side * 9.6, side * 0.72, 0, 0);
          A(SD.mat.roofs[1], new THREE.BoxGeometry(32, 0.6, 10.5),
            bx, by + 20.6, bz + side * 4.4, side * 0.34, 0, 0);
        });
        box(M.white, 10, 10, 0.6, bx, by + 5.6, bz + 11.3);
        box(M.red, 11, 1.4, 0.7, bx, by + 5.6, bz + 11.4, 0);
        box(M.white, 3.4, 3.4, 0.6, bx, by + 15.8, bz + 8.8);
        for (var fp = 0; fp < 9; fp++) { /* yard fence */
          var fpx = x - 32 + fp * 8;
          box(SD.mat.wood, 0.55, 4.2, 0.55, fpx, H(fpx, z + 26) + 2.1, z + 26);
        }
        box(SD.mat.wood, 66, 0.5, 0.4, x, y + 3.6, z + 26);
      })(-628, 588);
      /* smaller silo pair by the valley fields */
      silo(-148, 128, 30, 6.5);
      silo(-134, 124, 25, 5.5);

      /* ---- glasshouses north of the Southgarden–beach road ---- */
      [-332, -296, -260].forEach(function (gx) {
        var gz = 622, gy = H(gx, gz);
        box(youngCrop, 30, 1.6, 17, gx, gy + 0.9, gz); /* crop rows inside */
        box(M.white, 31, 4.5, 18, gx, gy + 2.4, gz);
        [-1, 1].forEach(function (side) {
          A(glasshouse, new THREE.BoxGeometry(31, 0.4, 11),
            gx, gy + 7.6, gz + side * 4.4, side * 0.52, 0, 0);
        });
        for (var rib = -2; rib <= 2; rib++)
          box(M.white, 0.7, 5.5, 18.6, gx + rib * 7.4, gy + 6.4, gz);
      });

      /* ---- tambak: aquaculture ponds east of the beach resort ---- */
      [[272, 698], [334, 698], [272, 732], [334, 732]].forEach(function (p, i) {
        slab(i % 2 ? M.rice : M.water, p[0], p[1], 54, 28, 0.5);
        /* bunds (raised earth banks) on all four sides */
        hedgerow(p[0], p[1] - 15, 56, false);
        hedgerow(p[0], p[1] + 15, 56, false);
        hedgerow(p[0] - 28, p[1], 30, true);
        hedgerow(p[0] + 28, p[1], 30, true);
        /* paddle-wheel aerator */
        var ay = H(p[0], p[1]);
        box(M.white, 7, 0.8, 2.2, p[0] - 12, ay + 1.6, p[1]);
        box(M.teal, 1.2, 3.2, 4.6, p[0] - 12, ay + 1.8, p[1]);
      });
      simpleHouse(228, 714, -0.5, 0.72, SD.mat.wood, SD.mat.roofs[3], true); /* pond hut on stilts */
      for (var mg = 0; mg < 16; mg++) { /* mangrove fringe south of the ponds */
        var mgx = 238 + mg * 9 + vr() * 5, mgz = 756 + vr() * 10;
        if (H(mgx, mgz) < 0.8) continue;
        A(SD.mat.darkWood, new THREE.CylinderGeometry(0.35, 1.15, 6, 5), mgx, 2.6, mgz);
        [-0.5, 0, 0.5].forEach(function (tilt) {
          A(SD.mat.darkWood, new THREE.CylinderGeometry(0.22, 0.4, 5, 5),
            mgx + tilt * 3.4, 1.6, mgz, 0, 0, tilt);
        });
        A(SD.mat.broadFoliage, new THREE.SphereGeometry(4.6 + vr() * 2, 8, 6),
          mgx, 8.2, mgz, 0, vr() * 3, 0, 1.15, 0.62, 1.15);
      }
      /* banana palms behind the ponds + by Southgarden houses */
      [[252, 672], [312, 670], [368, 676], [-368, 580], [-352, 596], [-388, 566]].forEach(function (p) {
        if (H(p[0], p[1]) > 3) palmTree(p[0], p[1], 0.58, M.tea);
      });

      /* ---- climate houses: steep A-frame alpine cabins ---- */
      function aFrame(x, z, ry) {
        var y = H(x, z) - 0.4;
        box(SD.mat.stone, 17, 2.4, 15, x, y + 1.2, z, ry);
        var M4 = mat4(x, y, z, 0, ry, 0);
        function L(mat, geo, lx, ly, lz, rx, lry, rz) {
          if (!colMap.has(mat)) colMap.set(mat, []);
          colMap.get(mat).push({ geo: geo, m: M4.clone().multiply(mat4(lx, ly, lz, rx, lry, rz)) });
        }
        [-1, 1].forEach(function (side) { /* roof planes reach the ground */
          L(SD.mat.roofs[2], new THREE.BoxGeometry(16, 0.55, 17.5),
            0, 8.6, side * 4.1, side * 1.02, 0, 0);
        });
        L(SD.mat.wood, new THREE.BoxGeometry(15, 9, 11), 0, 6.4, 0);
        L(SD.mat.glassLit, new THREE.BoxGeometry(7, 6.4, 0.4), 0, 6.8, 5.7);
        L(SD.mat.darkWood, new THREE.BoxGeometry(3, 6.4, 0.4), -4.6, 5.4, 5.7);
        L(SD.mat.brick, new THREE.BoxGeometry(1.8, 6, 1.8), 4.8, 15.5, 0);
        for (var li = 0; li < 5; li++)
          L(SD.mat.wood, new THREE.CylinderGeometry(0.6, 0.6, 4.4, 6),
            9.6, 1.6 + (li > 2 ? 1.1 : 0), -2 + (li % 3) * 1.4, 0, 0, Math.PI / 2);
      }
      aFrame(-318, 18, 0.5);
      aFrame(-312, 78, -0.35);
      aFrame(-292, 232, 0.9); /* east of the rice terraces, off the switchbacks */
      /* ---- flat-roof whitewash coastal houses with pergolas ---- */
      function coastalHouse(x, z, ry) {
        var y = H(x, z);
        if (y < 2.2) return;
        box(M.white, 19, 10.5, 16, x, y + 5.2, z, ry);
        box(M.white, 20.4, 1.5, 17.4, x, y + 11.2, z, ry); /* parapet slab */
        box(M.teal, 6, 4.6, 0.6, x - 4.5, y + 5.6, z + 8.2, ry); /* blue shutters */
        box(M.teal, 6, 4.6, 0.6, x + 4.5, y + 5.6, z + 8.2, ry);
        box(SD.mat.glassDark, 3.4, 6.8, 0.6, x, y + 3.8, z + 8.2, ry);
        A(M.teal, new THREE.CylinderGeometry(2.6, 2.6, 3.6, 10), x + 6, y + 13.6, z - 4);
        /* pergola on the sea side */
        [[-7, 13], [7, 13], [-7, 19], [7, 19]].forEach(function (p) {
          A(SD.mat.wood, new THREE.CylinderGeometry(0.4, 0.5, 8, 6), x + p[0], y + 4, z + p[1]);
        });
        for (var sl = 0; sl < 6; sl++)
          box(SD.mat.wood, 16.5, 0.45, 1.5, x, y + 8.2, z + 12.4 + sl * 1.5, ry);
      }
      coastalHouse(408, 690, -0.15);
      coastalHouse(448, 678, 0.1);
      coastalHouse(-548, 628, 0.3); /* inland: pergola slats cleared the waterline (audit) */
      coastalHouse(-582, 612, -0.2);

      /* ---- lake shore: jetty, rowboats, reed ring, fishing hut ---- */
      (function lakeShore() {
        var deckY = lakeY + 1.6;
        box(SD.mat.wood, 7, 1, 62, 118, deckY, -62, 0.18); /* jetty into the lake */
        for (var pi = 0; pi < 6; pi++) {
          var px = 118 - Math.sin(0.18) * (-26 + pi * 11), pz = -62 + (-26 + pi * 11);
          [-3, 3].forEach(function (off) {
            A(SD.mat.darkWood, new THREE.CylinderGeometry(0.5, 0.65, 22, 6),
              px + off, deckY - 10, pz);
          });
        }
        [[104, -84, 0.4], [132, -76, -0.3], [112, -104, 1.1]].forEach(function (b, i) {
          A(i % 2 ? M.teal : M.red, new THREE.CylinderGeometry(2.4, 1, 13, 8),
            b[0], lakeY + 1.1, b[1], 0, b[2], Math.PI / 2);
          box(SD.mat.wood, 5.5, 0.7, 3.6, b[0], lakeY + 2.6, b[1], b[2]);
        });
        for (var ri = 0; ri < 42; ri++) { /* reed ring on the waterline */
          var a = ri / 42 * Math.PI * 2 + vr() * 0.12;
          var rx2 = 150 + Math.cos(a) * 138, rz2 = -150 + Math.sin(a) * 110;
          if (vr() < 0.3) continue;
          A(SD.mat.broadFoliage, new THREE.ConeGeometry(2.6 + vr() * 1.6, 8 + vr() * 4, 7),
            rx2, lakeY + 3.4, rz2, (vr() - 0.5) * 0.16, 0, (vr() - 0.5) * 0.16);
        }
        simpleHouse(88, -24, 2.6, 0.8, SD.mat.wood, SD.mat.roofs[3], false);
        windbreak(60, -44, 70, false);
      })();
      /* river willows + bamboo at the east-river bend */
      [[428, 82], [402, 108], [452, 118], [-168, 116], [-196, 84]].forEach(function (p) {
        var y = H(p[0], p[1]);
        if (y < 3) return;
        A(SD.mat.bark, new THREE.CylinderGeometry(0.9, 1.6, 13, 7), p[0], y + 6.5, p[1], 0.1, 0, 0.16);
        A(SD.mat.broadFoliage, new THREE.SphereGeometry(10.5, 9, 7),
          p[0] + 2, y + 15.5, p[1], 0, vr() * 3, 0, 1.35, 0.52, 1.35);
        A(SD.mat.broadFoliage, new THREE.SphereGeometry(7.5, 8, 6),
          p[0] - 6, y + 12.5, p[1] + 4, 0, vr() * 3, 0, 1.2, 0.5, 1.2);
      });
      for (var bb = 0; bb < 26; bb++) {
        var bbx = 468 + (vr() - 0.5) * 30, bbz = 72 + (vr() - 0.5) * 26;
        if (H(bbx, bbz) < 3) continue;
        A(M.tea, new THREE.CylinderGeometry(0.32, 0.42, 17 + vr() * 6, 5),
          bbx, H(bbx, bbz) + 9, bbz, (vr() - 0.5) * 0.14, 0, (vr() - 0.5) * 0.14);
        A(SD.mat.broadFoliage, new THREE.SphereGeometry(3.4, 7, 5),
          bbx, H(bbx, bbz) + 18.5, bbz, 0, vr() * 3, 0, 1, 0.7, 1);
      }
      /* flowering street trees on the city avenue + park corners */
      [[245, 386], [345, 386], [435, 386], [292, 478], [368, 478], [292, 518], [368, 518]]
        .forEach(function (p, i) {
          var y = H(p[0], p[1]);
          A(SD.mat.bark, new THREE.CylinderGeometry(0.55, 0.9, 9, 6), p[0], y + 4.5, p[1]);
          A(i % 2 ? blossomGold : blossomPink, new THREE.SphereGeometry(6.8, 9, 7),
            p[0], y + 13.5, p[1], 0, vr() * 3, 0, 1.15, 0.72, 1.15);
          box(M.ballast, 7, 0.5, 7, p[0], y + 0.4, p[1]); /* tree pit */
        });

      /* ---- American windpumps (multi-blade, spinning) ---- */
      function windpump(x, z) {
        var y = H(x, z);
        [[-4, -4], [4, -4], [-4, 4], [4, 4]].forEach(function (p) {
          A(SD.mat.metal, new THREE.CylinderGeometry(0.35, 0.5, 30, 5),
            x + p[0] * 0.45, y + 15, z + p[1] * 0.45, p[1] * 0.028, 0, -p[0] * 0.028);
        });
        box(SD.mat.metal, 7, 0.6, 7, x, y + 17, z);
        var rotor = new THREE.Group();
        for (var bl = 0; bl < 12; bl++) {
          var blade = new THREE.Mesh(new THREE.BoxGeometry(2.4, 8.6, 0.25), siloMat);
          blade.position.y = 5.2;
          var holder = new THREE.Group();
          holder.rotation.z = bl / 12 * Math.PI * 2;
          holder.add(blade);
          rotor.add(holder);
        }
        var tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5.5, 8), M.red);
        tail.position.set(0, 0, -8);
        rotor.add(tail);
        var mp = SD.mapPoint(x, z);
        rotor.position.set(mp[0], SD.heightAt(mp[0], mp[1]) + 31.5, mp[1] + 2.2);
        group.add(rotor);
        movers.spinners.push({ obj: rotor, axis: 'z', speed: 0.9 + vr() * 0.5 });
        A(M.teal, new THREE.CylinderGeometry(4.6, 4.6, 5, 12), x + 9, y + 2.5, z + 4); /* stock tank */
      }
      windpump(-452, 572);
      windpump(688, 478);

      /* ---- alpine observatory on the east-peak shoulder ---- */
      (function observatory(x, z) {
        var y = H(x, z);
        A(M.concrete, new THREE.CylinderGeometry(21, 24, 4, 18), x, y + 1, z); /* platform */
        A(M.white, new THREE.CylinderGeometry(11, 12.5, 15, 16), x, y + 10.5, z);
        A(siloMat, new THREE.SphereGeometry(11.6, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
          x, y + 18, z);
        box(M.darkRock, 4.6, 12, 1.2, x, y + 23.5, z + 10.6, 0); /* dome slit */
        box(M.white, 20, 8, 13, x + 24, y + 6, z + 8, 0.4); /* annex */
        A(SD.mat.roofs[1], new THREE.BoxGeometry(22, 0.8, 15), x + 24, y + 10.4, z + 8, 0.1, 0.4, 0);
        var padY = H(x - 30, z + 18); /* helipad terraced into its own ground */
        A(M.darkRock, new THREE.CylinderGeometry(13, 15, 3.4, 20), x - 30, padY + 0.8, z + 18);
        A(M.dash, new THREE.CylinderGeometry(9, 9, 0.5, 20), x - 30, padY + 2.6, z + 18);
        A(M.darkRock, new THREE.CylinderGeometry(7.4, 7.4, 0.6, 20), x - 30, padY + 2.65, z + 18);
        poplar(x + 34, z - 14, 0.8);
        poplar(x - 38, z - 10, 0.75);
      })(402, -138);

      /* ---- extra navigation beacons: SE islet + west cape ---- */
      function beacon(x, z, baseY, hgt) {
        for (var i = 0; i < 4; i++) {
          A(i % 2 ? M.red : M.white,
            new THREE.CylinderGeometry(3.4 - i * 0.4, 3.9 - i * 0.4, hgt / 4, 12),
            x, baseY + hgt / 8 + i * hgt / 4, z);
        }
        A(SD.mat.metal, new THREE.CylinderGeometry(3.4, 3.4, 1, 12), x, baseY + hgt + 0.5, z);
        A(SD.mat.glassLit, new THREE.SphereGeometry(2.1, 10, 8), x, baseY + hgt + 3.4, z);
        A(M.darkRock, new THREE.ConeGeometry(3.2, 3.4, 10), x, baseY + hgt + 6.4, z);
        box(M.white, 12, 7, 10, x - 10, baseY + 3.5, z + 10, 0.3); /* keeper hut, along the contour */
        A(M.red, new THREE.BoxGeometry(14, 0.7, 12), x - 10, baseY + 7.6, z + 10, 0.14, 0.3, 0);
      }
      beacon(1036, 578, 44, 34);       /* SE islet cone flank */
      beacon(-824, 428, H(-824, 428), 30); /* west cape, by the far-west cottages */
    })();

    /* build all merged parts */
    colMap.forEach(function (parts, mat) {
      var mesh = new THREE.Mesh(SD.mergeParts(parts), mat);
      mesh.castShadow = !mat.transparent;
      mesh.receiveShadow = !mat.transparent;
      group.add(mesh);
    });
    scene.add(group);

    SD.movers = movers; /* QA: traffic float/sink sampling */
    return {
      group: group,
      update: function (t, dt, planePos) {
        movers.cars.forEach(function (c) {
          c.obj.position.x += c.dir * c.speed * dt;
          if (c.obj.position.x > c.max) { c.obj.position.x = c.max; c.dir = -1; }
          if (c.obj.position.x < c.min) { c.obj.position.x = c.min; c.dir = 1; }
          c.obj.rotation.y = c.dir > 0 ? 0 : Math.PI;
          c.obj.position.z = c.dir > 0 ? c.laneA : c.laneB;
        });
        movers.ships.forEach(function (s) {
          if (s.route) {
            s.phase += s.dir * s.speed * dt;
            if (s.phase > 0.98) { s.phase = 0.98; s.dir = -1; }
            if (s.phase < 0.02) { s.phase = 0.02; s.dir = 1; }
            var sp2 = s.route.getPointAt(s.phase), stan = s.route.getTangentAt(s.phase);
            s.obj.position.set(sp2.x, 2.2 + Math.sin(t * 0.7 + s.phase * 9) * 0.35, sp2.z);
            s.obj.rotation.y = -Math.atan2(stan.z, stan.x) + (s.dir < 0 ? Math.PI : 0);
            s.obj.visible = !planePos || Math.hypot(planePos.x - sp2.x, planePos.z - sp2.z) < 7000;
            return;
          }
          var a = t * s.speed + s.phase;
          s.obj.position.x = s.cx + Math.cos(a) * s.rad;
          s.obj.position.z = s.cz + Math.sin(a) * s.rad * 0.42;
          s.obj.position.y = 2.2 + Math.sin(t * 0.7 + s.phase) * 0.35;
          s.obj.rotation.y = -a + (s.speed > 0 ? 0 : Math.PI);
        });
        (movers.routes || []).forEach(function (rt) {
          if (rt.kind === 'label') {
            rt.obj.visible = !planePos || Math.hypot(planePos.x - rt.obj.position.x,
              planePos.z - rt.obj.position.z) < 2600;
            return;
          }
          rt.phase += rt.dir * rt.speed * dt;
          if (rt.phase > 0.99) { rt.phase = 0.99; rt.dir = -1; }
          if (rt.phase < 0.01) { rt.phase = 0.01; rt.dir = 1; }
          var rp = rt.curve.getPointAt(rt.phase), rtan = rt.curve.getTangentAt(rt.phase);
          var hl = Math.hypot(rtan.x, rtan.z) || 1;
          var hx = rtan.x / hl * rt.dir, hz = rtan.z / hl * rt.dir;
          var laneOff = rt.lane || 0;
          var carX = rp.x - hz * laneOff, carZ = rp.z + hx * laneOff;
          /* height under the car itself, not the road centre: on a
             cambered slope or bridge approach the centre sample left
             cars floating on one side and sunk on the other */
          rt.obj.position.set(carX, SD.heightAt(carX, carZ) + 0.6, carZ);
          rt.obj.rotation.order = 'YXZ';
          rt.obj.rotation.y = -Math.atan2(hz, hx);
          /* pitch with the grade so the nose does not bury itself
             uphill or hover downhill (roads reach 71% grade) */
          var hAhead = SD.heightAt(carX + hx * 7, carZ + hz * 7);
          var hBehind = SD.heightAt(carX - hx * 7, carZ - hz * 7);
          rt.obj.rotation.z = Math.atan2(hAhead - hBehind, 14);
          rt.obj.visible = !planePos || Math.hypot(planePos.x - rp.x, planePos.z - rp.z) < 5200;
        });
        movers.trains.forEach(function (tr) {
          tr.phase += tr.dir * tr.speed * dt;
          if (tr.phase > 0.97) { tr.phase = 0.97; tr.dir = -1; }
          if (tr.phase < 0.03) { tr.phase = 0.03; tr.dir = 1; }
          var p = tr.curve.getPointAt(tr.phase);
          var tan = tr.curve.getTangentAt(tr.phase);
          tr.obj.position.set(p.x - tan.z * (tr.off || 0), p.y + 0.4, p.z + tan.x * (tr.off || 0));
          tr.obj.rotation.order = 'YXZ';
          tr.obj.rotation.y = -Math.atan2(tan.z, tan.x) + (tr.dir < 0 ? Math.PI : 0);
          tr.obj.rotation.z = Math.atan2(tan.y * tr.dir,
            Math.hypot(tan.x, tan.z) || 1);
        });
        movers.spinners.forEach(function (sp) {
          sp.obj.rotation[sp.axis] += sp.speed * dt;
        });
        movers.blinkers.forEach(function (b, i) {
          b.material.emissiveIntensity = (Math.sin(t * 3.2 + i * 1.7) > 0.55) ? 3.2 : 0.15;
        });
        movers.smokes.forEach(function (s) {
          var ph = (t * 0.045 + s.userData.phase) % 1;
          s.position.set(
            s.userData.src.x + ph * 60,
            s.userData.src.y + ph * (s.userData.rise || 60),
            s.userData.src.z + ph * 22);
          var sc = 16 + ph * 74;
          s.scale.set(sc, sc * 0.66, 1);
          s.material.opacity = 0.42 * (1 - ph * 0.75);
        });
        movers.planes.forEach(function (p) {
          if (p.kind !== 'route') return;
          p.phase = (p.phase + p.speed * dt) % 1;
          var cyc = p.phase;
          var a = p.from, b = p.to;
          if (cyc > 0.5) { a = p.to; b = p.from; cyc = (cyc - 0.5) * 2; } else cyc *= 2;
          var ease = cyc * cyc * (3 - 2 * cyc);
          var x = a.x + (b.x - a.x) * ease, z = a.z + (b.z - a.z) * ease;
          var cruise = Math.max(a.h, b.h) + 260;
          var y;
          if (cyc < 0.16) y = a.h + 6 + (cruise - a.h) * (cyc / 0.16) * (cyc / 0.16);
          else if (cyc > 0.84) y = b.h + 6 + (cruise - b.h) * Math.pow((1 - cyc) / 0.16, 2);
          else y = cruise + Math.sin(t * 0.4 + p.phase * 9) * 10;
          /* never clip a peak between airfields: cruise clears terrain */
          if (cyc >= 0.16 && cyc <= 0.84)
            y = Math.max(y, SD.heightAt(x, z) + 85);
          p.obj.position.set(x, y, z);
          /* YXZ: yaw first, then pitch about the wing axis and bank
             about the fuselage. Default XYZ turned the bank into a
             nose-up/nose-down pitch on north/south legs, so traffic
             looked vertical. Nose is +x in aiPlane local space. */
          p.obj.rotation.order = 'YXZ';
          var routeYaw = Math.atan2(-(b.x - a.x), -(b.z - a.z)) + Math.PI / 2;
          /* leave/arrive along the runway axis, blending to the route
             heading in the climb (was: sideways across the terminal) */
          var axSign = ((b.x - a.x) * a.axisX + (b.z - a.z) * a.axisZ) >= 0 ? 1 : -1;
          var depYaw = Math.atan2(-a.axisX * axSign, -a.axisZ * axSign) + Math.PI / 2;
          var bxSign = ((a.x - b.x) * b.axisX + (a.z - b.z) * b.axisZ) >= 0 ? 1 : -1;
          var arrYaw = Math.atan2(b.axisX * bxSign, b.axisZ * bxSign) + Math.PI / 2;
          function blendYaw(from, to, t) {
            var d = to - from;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            return from + d * Math.max(0, Math.min(1, t));
          }
          p.obj.rotation.y = cyc < 0.16 ? blendYaw(depYaw, routeYaw, cyc / 0.16)
            : cyc > 0.84 ? blendYaw(routeYaw, arrYaw, (cyc - 0.84) / 0.16)
            : routeYaw;
          p.obj.rotation.z = cyc < 0.16 ? 0.16 : cyc > 0.84 ? -0.13 : Math.sin(t * 0.5) * 0.02;
          p.obj.rotation.x = Math.sin(t * 0.5 + p.phase * 7) * 0.05;
          p.obj.visible = !planePos || Math.hypot(planePos.x - x, planePos.z - z) < 8000;
        });
      }
    };
  };

  /* ================= WEATHER & TIME OF DAY ================= */
  SD.buildWeather = function (scene, sun, hemi, renderer) {
    var times = ['dawn', 'day', 'sunset', 'night'];
    var weathers = ['clear', 'cloudy', 'fog', 'rain', 'storm', 'snow'];
    var state = { time: 'sunset', weather: 'clear', wind: new THREE.Vector3(2, 0, 3), gust: 0, zone: 'VALLEY', zoneGust: 0, baseFogNear: 1800, baseFogFar: 15200 };
    var rainGeo = new THREE.BufferGeometry();
    var N = 1600, pos = new Float32Array(N * 3);
    for (var i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 420;
      pos[i * 3 + 1] = Math.random() * 240;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 420;
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({
      color: 0xbdd8e8, size: 1.6, transparent: true, opacity: 0.75
    }));
    rain.visible = false;
    scene.add(rain);
    var flash = new THREE.PointLight(0xcfe0ff, 0, 4000);
    scene.add(flash);
    var presets = {
      dawn: { sun: 0xffb066, sunI: 2.9, dir: [-0.85, 0.2, -0.38], hemi: 0xffc9a3, hemiI: 0.92, fog: 0xc98a5e, near: 1800, far: 15200, exp: 1.06 },
      day: { sun: 0xfff0da, sunI: 2.8, dir: [0.58, 0.62, -0.42], hemi: 0xbcd9f2, hemiI: 0.98, fog: 0xbcd4e6, near: 2200, far: 18000, exp: 1.04 },
      sunset: { sun: 0xff9a4e, sunI: 3.3, dir: [-0.85, 0.17, -0.38], hemi: 0xffc9a3, hemiI: 0.92, fog: 0xc98a5e, near: 1800, far: 15200, exp: 1.06 },
      night: { sun: 0x8aa8d8, sunI: 0.5, dir: [0.4, 0.5, 0.6], hemi: 0x2c3c5c, hemiI: 0.55, fog: 0x14202f, near: 1200, far: 8000, exp: 0.98 }
    };
    function apply() {
      var p = presets[state.time];
      sun.color.setHex(p.sun);
      sun.intensity = p.sunI;
      SD.sunDir.set(p.dir[0], p.dir[1], p.dir[2]).normalize();
      hemi.color.setHex(p.hemi);
      hemi.intensity = p.hemiI;
      scene.fog.color.setHex(p.fog);
      scene.fog.near = p.near;
      scene.fog.far = p.far;
      state.baseFogNear = p.near; state.baseFogFar = p.far;
      renderer.toneMappingExposure = p.exp;
      var w = state.weather;
      rain.visible = (w === 'rain' || w === 'storm' || w === 'snow');
      rain.material.color.setHex(w === 'snow' ? 0xffffff : 0xbdd8e8);
      rain.material.size = w === 'snow' ? 2.4 : 1.6;
      if (w === 'cloudy') { sun.intensity *= 0.72; scene.fog.far *= 0.82; }
      if (w === 'fog') { scene.fog.near = 160; scene.fog.far = 1500; sun.intensity *= 0.6; }
      if (w === 'rain') { sun.intensity *= 0.55; scene.fog.far *= 0.66; }
      if (w === 'storm') { sun.intensity *= 0.42; scene.fog.near = 260; scene.fog.far = 2200; }
      if (w === 'snow') { sun.intensity *= 0.8; scene.fog.far *= 0.7; }
      state.gust = w === 'storm' ? 1 : (w === 'rain' ? 0.45 : 0.16);
    }
    apply();
    return {
      state: state,
      cycleTime: function () {
        state.time = times[(times.indexOf(state.time) + 1) % times.length];
        apply();
        return state.time;
      },
      cycleWeather: function () {
        state.weather = weathers[(weathers.indexOf(state.weather) + 1) % weathers.length];
        apply();
        return state.weather;
      },
      set: function (time, weather) {
        if (time && presets[time]) state.time = time;
        if (weather && weathers.indexOf(weather) >= 0) state.weather = weather;
        apply();
      },
      label: function () {
        return state.time.toUpperCase() + ' · ' + state.weather.toUpperCase() + ' · ' + state.zone;
      },
      update: function (t, dt, planePos) {
        /* v8 zone weather: mountain fog, city rain, coastal wind,
           sea storm cells — blended by where the aircraft actually is */
        var dp = SD.designPoint(planePos.x, planePos.z);
        var terrainH = SD.heightAt(planePos.x, planePos.z);
        var zone = 'VALLEY', zoneGust = 0.08, fogNear = state.baseFogNear, fogFar = state.baseFogFar;
        var zoneRain = false;
        if (terrainH < 0.5) { zone = 'SEA STORM'; zoneGust = 0.85; fogNear = 420; fogFar = 3400; zoneRain = true; }
        else if (terrainH > 145 || planePos.y > 330) { zone = 'MOUNTAIN FOG'; zoneGust = 0.5; fogNear = 260; fogFar = 2600; }
        else if (dp[0] > 185 && dp[0] < 500 && dp[1] > 225 && dp[1] < 500) { zone = 'CITY RAIN'; zoneGust = 0.34; fogNear = 700; fogFar = 6200; zoneRain = true; }
        else if (dp[1] > 620) { zone = 'COASTAL WIND'; zoneGust = 0.55; fogNear = 1200; fogFar = 10500; }
        else if (dp[0] > 450 && dp[1] > 450) { zone = 'PORT HAZE'; zoneGust = 0.28; fogNear = 900; fogFar = 8200; }
        state.zone = zone; state.zoneGust = zoneGust;
        if (state.weather !== 'storm' && state.weather !== 'fog') {
          scene.fog.near += (fogNear - scene.fog.near) * Math.min(1, dt * 0.7);
          scene.fog.far += (fogFar - scene.fog.far) * Math.min(1, dt * 0.7);
        }
        rain.visible = zoneRain || state.weather === 'rain' || state.weather === 'storm' || state.weather === 'snow';
        if (rain.visible) {
          rain.position.set(planePos.x, planePos.y - 40, planePos.z);
          var p = rainGeo.attributes.position;
          var fall = state.weather === 'snow' ? 26 : 190;
          for (var i = 0; i < N; i++) {
            var y = p.getY(i) - fall * dt;
            if (y < 0) y = 240;
            p.setY(i, y);
          }
          p.needsUpdate = true;
        }
        if (state.weather === 'storm') {
          var strike = Math.sin(t * 1.7) > 0.996 || Math.sin(t * 4.3 + 2) > 0.997;
          flash.intensity = strike ? 90000 : 0;
          flash.position.set(planePos.x + 300, planePos.y + 500, planePos.z - 400);
          state.wind.set(9 + Math.sin(t * 0.9) * 6, 0, 7 + Math.cos(t * 0.7) * 5);
        } else {
          flash.intensity = 0;
          var zw = 1 + state.zoneGust * 2.6;
          state.wind.set(2.2 * zw + Math.sin(t * 0.8) * state.zoneGust * 5, 0,
            3 * zw + Math.cos(t * 0.63) * state.zoneGust * 4);
        }
      }
    };
  };
})();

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
    townHouses: 68, townSpacing: 36, hamletHouses: 26, loneFarms: 8,
    houseScale: [0.86, 1.18], cityTowers: 6, towerHeight: [70, 128],
    forestTrees: 1950, roadWidthTown: 15, roadWidthDirt: 9,
    riverWidth: [10, 26], lakeRadius: 118, volcanoHeight: 205,
    islets: 3, movingCars: 8, movingShips: 2, trains: 2,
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
      for (var row = 0; row < 24; row++) {
        for (var col = 0; col < 8; col++) {
          var lit = r() < litRatio;
          x.fillStyle = lit ? (r() < 0.75 ? '#ffc37a' : '#ffe6b0') : '#22343e';
          x.globalAlpha = lit ? 0.95 : 0.9;
          x.fillRect(14 + col * 30, 14 + row * 21, 19, 12);
        }
      }
      x.globalAlpha = 1;
    });
  }

  SD.buildLandmarks = function (scene, sunset) {
    var r = SD.rng(777001);
    var group = new THREE.Group();
    var H = SD.heightAt;
    var mat4 = SD.mat4;
    var movers = { cars: [], ships: [], trains: [], spinners: [], blinkers: [], smokes: [], planes: [] };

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
      tent: [0xc94f3d, 0x2e7d9c, 0xe0a83e, 0x4a9c5e, 0xd96b8a].map(function (c) {
        return new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, side: THREE.DoubleSide });
      })
    };

    var colMap = new Map();
    function A(mat, geo, x, y, z, rx, ry, rz, sx, sy, sz) {
      if (!colMap.has(mat)) colMap.set(mat, []);
      colMap.get(mat).push({ geo: geo, m: mat4(x, y, z, rx, ry, rz, sx, sy, sz) });
    }
    function box(mat, w, h, d, x, y, z, ry) {
      A(mat, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry || 0, 0);
    }
    function groundY(x, z) { return H(x, z); }
    function tower(mat, x, z, w, d, h, ry) {
      var y = groundY(x, z);
      box(M.concrete, w + 3, 2, d + 3, x, y + 1, z, ry);
      A(mat, new THREE.BoxGeometry(w, h, d), x, y + 2 + h / 2, z, 0, ry || 0, 0);
      box(M.concrete, w * 0.5, 4, d * 0.5, x, y + 2 + h + 2, z, ry);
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
      var x = 470, z = 540, y = groundY(x, z);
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
      wheel.position.set(x, y + 30, z);
      group.add(wheel);
      movers.spinners.push({ obj: wheel, axis: 'z', speed: 0.16 });
      [[-14, 0], [14, 0]].forEach(function (p) {
        A(SD.mat.metal, new THREE.CylinderGeometry(0.9, 1.2, 34, 6), x + p[0] * 0.6, y + 15, z, 0, 0, p[0] > 0 ? 0.42 : -0.42);
      });
      /* coaster: loop of track on pillars */
      var pts = [];
      for (var ci = 0; ci <= 40; ci++) {
        var ca = ci / 40 * Math.PI * 2;
        pts.push(new THREE.Vector3(x + 62 + Math.cos(ca) * 44, y + 16 + Math.sin(ca * 3) * 9, z + Math.sin(ca) * 30));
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
      var kx = -452 + (ki % 7) * 23 + (r() - 0.5) * 6;
      var kz = 448 + ((ki / 7) | 0) * 24 + (r() - 0.5) * 6;
      simpleHouse(kx, kz, (r() - 0.5) * 0.7 + (ki % 2 ? Math.PI : 0), 0.68 + r() * 0.14,
        SD.mat.plaster[(r() * 12) | 0], SD.mat.roofs[(r() * 5) | 0], false);
    }
    /* suburban rows: uniform houses, wide street (SW) */
    for (var ui = 0; ui < 14; ui++) {
      var ux2 = -448 + (ui % 7) * 34, uz2 = 596 + ((ui / 7) | 0) * 52;
      simpleHouse(ux2, uz2, ui < 7 ? 0 : Math.PI, 0.95, SD.mat.plaster[ui % 4], SD.mat.roofs[1], false);
    }
    box(SD.mat.asphalt, 260, 0.5, 14, -346, groundY(-346, 622) + 0.6, 622);
    /* simple housing estate (east of airport road) */
    for (var hi2 = 0; hi2 < 12; hi2++) {
      simpleHouse(268 + (hi2 % 6) * 30, 596 + ((hi2 / 6) | 0) * 40, hi2 < 6 ? 0 : Math.PI, 0.8,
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
      simpleHouse(p[0], p[1], r() * 3, 0.85, SD.mat.stone, SD.mat.roofs[2], false);
    });
    for (var ti2 = 0; ti2 < 6; ti2++) { /* rice terraces, water reflecting dusk */
      var tx2 = -390 + ti2 * 9, tz2 = 196 + ti2 * 17;
      var tw = 120 - ti2 * 11;
      box(M.rice, tw, 1.6, 15, tx2 + tw / 4, groundY(tx2, tz2) + 1.2, tz2, 0.22);
      box(M.green, tw, 2.6, 2.2, tx2 + tw / 4, groundY(tx2, tz2) + 0.8, tz2 + 8.4, 0.22);
    }
    /* switchback road up to the mountain hamlet */
    (function () {
      var pts = [[-180, 300], [-300, 262], [-210, 224], [-330, 196], [-268, 158], [-306, 128]];
      for (var i = 0; i < pts.length - 1; i++) {
        var ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
        var len = Math.hypot(bx - ax, bz - az);
        var segs = Math.max(1, Math.round(len / 36));
        for (var s = 0; s < segs; s++) {
          var mx = ax + (bx - ax) * (s + 0.5) / segs, mz = az + (bz - az) * (s + 0.5) / segs;
          A(SD.mat.asphalt, new THREE.PlaneGeometry(len / segs + 3, 10),
            mx, H(mx, mz) + 0.55, mz, -Math.PI / 2, 0, -Math.atan2(bz - az, bx - ax));
        }
      }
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
        sp.userData = { src: new THREE.Vector3(vx, vy + 16, vz), phase: pi3 / 9, rise: 150 };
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
      fall.position.set(x - 14, y - 24, z + 6);
      fall.rotation.y = 0.5;
      group.add(fall);
      var mist = new THREE.Sprite(new THREE.SpriteMaterial({
        map: SD.tex.cloud, transparent: true, depthWrite: false, opacity: 0.5
      }));
      mist.scale.set(70, 30, 1);
      mist.position.set(x - 20, y - 44, z + 10);
      group.add(mist);
    })();
    function ribbon(pts, w0, w1, mat, lift) {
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
        sp.userData = { src: new THREE.Vector3(x + 52, H(x, z) + 88, z - 8), phase: spi / 8, rise: 74 };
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
      rotor.position.set(wtx, wty + 52, wtz + 2.4);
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
      lamp.position.set(p[0], y + 75.5, p[1]);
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
      sails.position.set(wx3, wy3 + 28, wz3 + 8.6);
      group.add(sails);
      movers.spinners.push({ obj: sails, axis: 'z', speed: 0.34 });
    })();

    /* ================= TRANSPORT ================= */
    /* big cable bridge to the SE islet + small river bridge */
    (function () {
      var ax = 700, az = 560, bx = 980, bz = 620;
      var len = Math.hypot(bx - ax, bz - az);
      var ang = Math.atan2(bz - az, bx - ax);
      var mx = (ax + bx) / 2, mz = (az + bz) / 2;
      A(SD.mat.asphalt, new THREE.BoxGeometry(len, 2.4, 17), mx, 26, mz, 0, -ang, 0);
      [0.3, 0.7].forEach(function (t) {
        var tx = ax + (bx - ax) * t, tz = az + (bz - az) * t;
        box(M.white, 5, 74, 5, tx, 34, tz - 9, -ang);
        box(M.white, 5, 74, 5, tx, 34, tz + 9, -ang);
        box(M.white, 4, 4, 23, tx, 62, tz, -ang);
      });
      var cableMat = new THREE.LineBasicMaterial({ color: 0xe8e2d2, transparent: true, opacity: 0.85 });
      [-8.4, 8.4].forEach(function (off) {
        var pts = [];
        for (var i = 0; i <= 24; i++) {
          var t = i / 24;
          var sag = Math.abs(Math.sin(t * Math.PI * 2)) * -30;
          pts.push(new THREE.Vector3(
            ax + (bx - ax) * t - Math.sin(ang) * off,
            68 + sag - 8,
            az + (bz - az) * t + Math.cos(ang) * off));
        }
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
      });
      var sx3 = -300, sz3 = 190;
      box(SD.mat.wood, 54, 1.8, 11, sx3, H(sx3, sz3) + 6.5, sz3, 0.62);
      box(SD.mat.darkWood, 54, 1.2, 0.8, sx3, H(sx3, sz3) + 9.4, sz3 - 5, 0.62);
      box(SD.mat.darkWood, 54, 1.2, 0.8, sx3, H(sx3, sz3) + 9.4, sz3 + 5, 0.62);
    })();
    /* railway along the coast: sleepers, shiny rails, station, train */
    (function () {
      for (var rx2 = -520; rx2 <= 540; rx2 += 9) {
        box(SD.mat.darkWood, 3.4, 0.5, 7.6, rx2, H(rx2, 696) + 0.7, 696);
      }
      [-2.2, 2.2].forEach(function (off) {
        box(SD.mat.metal, 1080, 0.55, 0.7, 10, H(10, 696) + 1.25, 696 + off);
      });
      var stx = 40, stz = 682, sty = H(stx, stz);
      box(M.concrete, 110, 2.4, 13, stx, sty + 1.2, stz + 12);
      box(SD.mat.plaster[1], 56, 13, 18, stx, sty + 8.5, stz);
      A(SD.mat.roofs[1], new THREE.BoxGeometry(118, 1, 22), stx, sty + 16.5, stz + 10, 0.1, 0, 0);
      box(M.teal, 30, 3.4, 0.8, stx, sty + 13.6, stz + 9.4);
      /* departure board */
      box(M.darkRock, 20, 7, 0.7, stx + 34, sty + 9, stz + 9.4);
      box(SD.mat.glassLit, 18, 5.4, 0.5, stx + 34, sty + 9, stz + 9.9);
    })();
    function makeTrain(cars, bodyMat, stripeMat) {
      var train = new THREE.Group();
      for (var i = 0; i < cars; i++) {
        var car = new THREE.Group();
        var body = new THREE.Mesh(new THREE.BoxGeometry(30, 7.6, 6.4), bodyMat);
        body.position.y = 5.4;
        body.castShadow = true;
        car.add(body);
        var stripe = new THREE.Mesh(new THREE.BoxGeometry(30.2, 1.7, 6.6), stripeMat);
        stripe.position.y = 6.8;
        car.add(stripe);
        var win = new THREE.Mesh(new THREE.BoxGeometry(28, 2, 6.6), SD.mat.glassDark);
        win.position.y = 8;
        car.add(win);
        car.position.x = -i * 32;
        train.add(car);
      }
      return train;
    }
    var train1 = makeTrain(4, M.teal, M.white);
    train1.position.set(-300, H(-300, 696) + 1.4, 696);
    group.add(train1);
    movers.trains.push({ obj: train1, axis: 'x', min: -480, max: 500, speed: 26, dir: 1, y: H(0, 696) + 1.4 });
    /* high-speed viaduct north of town + white train */
    (function () {
      for (var vx2 = -640; vx2 <= 640; vx2 += 64) {
        A(M.concrete, new THREE.CylinderGeometry(2.2, 3, 30, 8), vx2, H(vx2, 268) + 13, 268);
      }
      box(M.concrete, 1320, 2.6, 11, 0, H(0, 268) + 29.5, 268);
      box(SD.mat.metal, 1320, 0.5, 0.7, 0, H(0, 268) + 31.2, 265.8);
      box(SD.mat.metal, 1320, 0.5, 0.7, 0, H(0, 268) + 31.2, 270.2);
    })();
    var hsr = makeTrain(5, M.white, M.teal);
    hsr.position.set(300, H(0, 268) + 31.4, 268);
    group.add(hsr);
    movers.trains.push({ obj: hsr, axis: 'x', min: -600, max: 620, speed: 58, dir: -1, y: H(0, 268) + 31.4 });
    /* port: cranes, containers, cargo ship, ferry */
    (function () {
      [210, 300].forEach(function (cx3) {
        var cz3 = 724, cy3 = 3;
        [[-13, -8], [13, -8], [-13, 8], [13, 8]].forEach(function (p) {
          A(M.tent[2], new THREE.BoxGeometry(2.4, 46, 2.4), cx3 + p[0], cy3 + 23, cz3 + p[1]);
        });
        box(M.tent[2], 34, 3.4, 3, cx3, cy3 + 47, cz3 - 8);
        box(M.tent[2], 3, 3.4, 62, cx3, cy3 + 47, cz3 + 14);
        box(M.darkRock, 7, 6, 7, cx3, cy3 + 41, cz3 + 34);
      });
      for (var cti = 0; cti < 42; cti++) {
        var ctx = 170 + (cti % 7) * 17, ctz = 664 + ((cti / 7) | 0) * 11;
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
    cargo.position.set(330, 2.4, 800);
    cargo.rotation.y = 0.24;
    group.add(cargo);
    movers.ships.push({ obj: cargo, cx: 330, cz: 800, rad: 190, speed: 0.016, phase: 0 });
    var ferry = makeShip(86, M.white, false);
    ferry.position.set(880, 2, 760);
    group.add(ferry);
    movers.ships.push({ obj: ferry, cx: 880, cz: 760, rad: 150, speed: 0.024, phase: 2.4 });
    /* bus terminal + buses */
    (function () {
      var x = -150, z = 664, y = H(x, z);
      box(M.concrete, 96, 1, 44, x, y + 0.6, z);
      box(SD.mat.plaster[3], 52, 11, 16, x, y + 6.5, z - 26);
      A(SD.mat.roofs[1], new THREE.BoxGeometry(100, 1, 30), x, y + 14.5, z + 2, 0.08, 0, 0);
      for (var bi2 = 0; bi2 < 5; bi2++) {
        var bx = x - 36 + bi2 * 18;
        box(bi2 % 2 ? M.teal : M.tent[2], 7.4, 6.4, 21, bx, y + 4.4, z + 4);
        box(SD.mat.glassDark, 7.6, 2.2, 19, bx, y + 6.2, z + 4);
      }
    })();
    /* moving cars on the main street + city road (headlights at dusk) */
    for (var mci = 0; mci < SD.WORLD_CONFIG.movingCars; mci++) {
      var car = new THREE.Group();
      var body = new THREE.Mesh(new THREE.BoxGeometry(11.5, 2.6, 5.2),
        M.container[mci % M.container.length]);
      body.position.y = 2.1;
      body.castShadow = true;
      car.add(body);
      var cab = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.3, 4.7), SD.mat.glassDark);
      cab.position.set(-0.4, 4.4, 0);
      car.add(cab);
      var lights = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 3.8), SD.mat.glassLit);
      lights.position.set(5.9, 2.3, 0);
      car.add(lights);
      var lane = mci % 2 ? 437 : 423;
      car.position.set(-380 + mci * 96, H(0, 430) + 0.6, lane);
      if (mci % 2) car.rotation.y = Math.PI;
      group.add(car);
      movers.cars.push({ obj: car, min: -400, max: 400, speed: 17 + r() * 9, dir: mci % 2 ? -1 : 1 });
    }
    /* people: tiny walkers in market / station / park (instanced dots) */
    (function () {
      var geo = new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.85, 2.6, 3, 6)
        : new THREE.CylinderGeometry(0.85, 1, 4.4, 6);
      var people = new THREE.InstancedMesh(geo,
        new THREE.MeshStandardMaterial({ roughness: 0.9 }), 90);
      var dummy = new THREE.Object3D();
      var col = new THREE.Color();
      var hubs = [[238, 402], [40, 690], [330, 498], [-40, 640], [330, 430]];
      for (var i = 0; i < 90; i++) {
        var hub = hubs[i % hubs.length];
        var px = hub[0] + (r() - 0.5) * 70, pz = hub[1] + (r() - 0.5) * 34;
        dummy.position.set(px, H(px, pz) + 2.6, pz);
        dummy.rotation.y = r() * 6.3;
        dummy.updateMatrix();
        people.setMatrixAt(i, dummy.matrix);
        col.setHSL(r(), 0.45, 0.42 + r() * 0.3);
        people.setColorAt(i, col);
      }
      group.add(people);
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
      parkedPlane(196, 540, Math.PI / 2 + 0.16, 0.92, M.white);
      parkedPlane(282, 540, Math.PI / 2 - 0.12, 0.92, M.white);
      /* ATC tower with glass cab */
      A(M.concrete, new THREE.CylinderGeometry(3.4, 5.2, 46, 10), 318, ry7 + 23, 470);
      A(SD.mat.glassDark, new THREE.CylinderGeometry(8.4, 6.8, 7, 10), 318, ry7 + 49.5, 470);
      A(M.concrete, new THREE.CylinderGeometry(9.4, 9.4, 1.6, 10), 318, ry7 + 53.8, 470);
      var radar = new THREE.Group();
      var dish = new THREE.Mesh(new THREE.BoxGeometry(13, 3.4, 1), M.white);
      dish.position.y = 2.4;
      radar.add(dish);
      radar.position.set(318, ry7 + 54.6, 470);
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
        heli.position.set(330, ry7 + 1.2, 548);
        heli.rotation.y = 0.7;
        group.add(heli);
      })();
      /* military corner: hangar + generic jets */
      box(SD.mat.plaster[8], 56, 16, 36, -352, ry7 + 8, 492);
      A(SD.mat.roofs[1], new THREE.BoxGeometry(60, 1.2, 40), -352, ry7 + 17, 492, 0.1, 0, 0);
      [[-330, 540], [-372, 540]].forEach(function (p) {
        parkedPlane(p[0], p[1], Math.PI / 2, 0.52, M.concrete);
      });
      /* regional dirt strip in the north valley + emergency strip */
      box(SD.mat.dirt, 240, 0.7, 26, -60, H(-60, 196) + 1.2, 196, 0.24);
      box(M.white, 30, 0.9, 3, -60, H(-60, 196) + 1.8, 196, 0.24);
      box(SD.mat.dirt, 200, 0.7, 22, 790, H(790, -90) + 2.2, -90, -0.3);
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

    /* build all merged parts */
    colMap.forEach(function (parts, mat) {
      var mesh = new THREE.Mesh(SD.mergeParts(parts), mat);
      mesh.castShadow = !mat.transparent;
      mesh.receiveShadow = !mat.transparent;
      group.add(mesh);
    });
    scene.add(group);

    return {
      group: group,
      update: function (t, dt) {
        movers.cars.forEach(function (c) {
          c.obj.position.x += c.dir * c.speed * dt;
          if (c.obj.position.x > c.max) c.obj.position.x = c.min;
          if (c.obj.position.x < c.min) c.obj.position.x = c.max;
        });
        movers.ships.forEach(function (s) {
          var a = t * s.speed + s.phase;
          s.obj.position.x = s.cx + Math.cos(a) * s.rad;
          s.obj.position.z = s.cz + Math.sin(a) * s.rad * 0.42;
          s.obj.position.y = 2.2 + Math.sin(t * 0.7 + s.phase) * 0.35;
          s.obj.rotation.y = -a + (s.speed > 0 ? 0 : Math.PI);
        });
        movers.trains.forEach(function (tr) {
          tr.obj.position.x += tr.dir * tr.speed * dt;
          tr.obj.position.y = tr.y;
          if (tr.obj.position.x > tr.max) { tr.dir = -1; tr.obj.rotation.y = Math.PI; }
          if (tr.obj.position.x < tr.min) { tr.dir = 1; tr.obj.rotation.y = 0; }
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
          if (p.kind === 'circuit') {
            var a = t * 0.055 + p.phase;
            p.obj.position.set(Math.cos(a) * 620, 215 + Math.sin(t * 0.3) * 14, Math.sin(a) * 520 + 60);
            p.obj.rotation.y = -a - Math.PI / 2 + Math.PI;
            p.obj.rotation.z = 0.22;
          } else if (p.kind === 'depart') {
            var cyc = (t * 0.028 + p.phase) % 1;
            var dx = -260 + cyc * 1150;
            var dy = SD.RUNWAY.h + 7 + Math.max(0, cyc - 0.34) * 330;
            p.obj.position.set(dx, dy, SD.RUNWAY.z - 6);
            p.obj.rotation.y = -Math.PI / 2 + Math.PI;
            p.obj.rotation.z = cyc > 0.34 ? -0.16 : 0;
          } else {
            var tx = 120 + Math.sin(t * 0.09 + p.phase * 6) * 130;
            p.obj.position.set(tx, SD.RUNWAY.h + 4.6, 526);
            p.obj.rotation.y = Math.cos(t * 0.09 + p.phase * 6) > 0 ? -Math.PI / 2 + Math.PI : Math.PI / 2 + Math.PI;
          }
        });
      }
    };
  };

  /* ================= WEATHER & TIME OF DAY ================= */
  SD.buildWeather = function (scene, sun, hemi, renderer) {
    var times = ['dawn', 'day', 'sunset', 'night'];
    var weathers = ['clear', 'cloudy', 'fog', 'rain', 'storm', 'snow'];
    var state = { time: 'sunset', weather: 'clear', wind: new THREE.Vector3(2, 0, 3), gust: 0 };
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
      dawn: { sun: 0xffb066, sunI: 2.9, dir: [-0.85, 0.2, -0.38], hemi: 0xffc9a3, hemiI: 0.92, fog: 0xc98a5e, near: 550, far: 2600, exp: 1.06 },
      day: { sun: 0xfff0da, sunI: 2.8, dir: [0.58, 0.62, -0.42], hemi: 0xbcd9f2, hemiI: 0.98, fog: 0xbcd4e6, near: 680, far: 3200, exp: 1.04 },
      sunset: { sun: 0xff9a4e, sunI: 3.3, dir: [-0.85, 0.17, -0.38], hemi: 0xffc9a3, hemiI: 0.92, fog: 0xc98a5e, near: 550, far: 2600, exp: 1.06 },
      night: { sun: 0x8aa8d8, sunI: 0.5, dir: [0.4, 0.5, 0.6], hemi: 0x2c3c5c, hemiI: 0.55, fog: 0x14202f, near: 420, far: 2100, exp: 0.98 }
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
      renderer.toneMappingExposure = p.exp;
      var w = state.weather;
      rain.visible = (w === 'rain' || w === 'storm' || w === 'snow');
      rain.material.color.setHex(w === 'snow' ? 0xffffff : 0xbdd8e8);
      rain.material.size = w === 'snow' ? 2.4 : 1.6;
      if (w === 'cloudy') { sun.intensity *= 0.72; scene.fog.far *= 0.82; }
      if (w === 'fog') { scene.fog.near = 120; scene.fog.far = 950; sun.intensity *= 0.6; }
      if (w === 'rain') { sun.intensity *= 0.55; scene.fog.far *= 0.66; }
      if (w === 'storm') { sun.intensity *= 0.42; scene.fog.near = 200; scene.fog.far = 1400; }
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
        return state.time.toUpperCase() + ' · ' + state.weather.toUpperCase();
      },
      update: function (t, dt, planePos) {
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
          var coastal = planePos.z > 420 ? 1.5 : 1;
          var mountain = planePos.y > 190 ? 1.9 : 1;
          state.wind.set(2.2 * coastal * mountain, 0, 3 * coastal);
        }
      }
    };
  };
})();

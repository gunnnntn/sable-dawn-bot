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

  var RUNWAY = { x: 0, z: 560, len: 560, wid: 44, h: 7 };
  SD.RUNWAY = RUNWAY;

  function rawHeight(x, z) {
    var d = Math.sqrt(x * x + z * z);
    var island = smooth(1250, 620, d);
    var h = -26 + island * 34;
    h += gauss(x, z, -430, -360, 430, 215);   /* main massif NW */
    h += gauss(x, z, 520, -300, 360, 168);    /* east peak */
    h += gauss(x, z, -80, -620, 330, 120);    /* north ridge */
    h += gauss(x, z, 300, 180, 300, 52);      /* green shoulder */
    h += gauss(x, z, -560, 160, 300, 64);
    var ridge = ridged(x * 0.0016 + 7, z * 0.0016 - 3);
    h += Math.pow(ridge, 2.2) * 66 * island * smooth(20, 130, h);
    h += (fbm(x * 0.006, z * 0.006, 3) - 0.5) * 15 * island;
    h += (fbm(x * 0.03 + 9, z * 0.03, 2) - 0.5) * 2.4 * island;
    return h;
  }

  function heightAt(x, z) {
    var h = rawHeight(x, z);
    /* flatten the airfield bench and the village shelf */
    var rx = Math.abs(x - RUNWAY.x), rz = Math.abs(z - RUNWAY.z);
    var flatR = smooth(360, 250, rx) * smooth(120, 55, rz);
    h = h * (1 - flatR) + RUNWAY.h * flatR;
    var vx = Math.abs(x + 40), vz = Math.abs(z - 415);
    var flatV = smooth(430, 300, vx) * smooth(130, 70, vz);
    h = h * (1 - flatV * 0.85) + 11 * flatV * 0.85;
    return h;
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
      new THREE.SphereGeometry(4300, 32, 18),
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
    var SIZE = 2700, SEG = 150;
    var geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var heights = new Float32Array(pos.count);
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var h = heightAt(x, z);
      heights[i] = h;
      pos.setY(i, h);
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
    mat.map.repeat.set(90, 90);
    mat.normalMap = SD.mat.ground.normalMap.clone();
    mat.normalMap.repeat.set(90, 90);
    mat.normalScale = new THREE.Vector2(0.32, 0.32);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  /* ---------- sea ---------- */
  function buildSea(scene) {
    var geo = new THREE.PlaneGeometry(8600, 8600, 72, 72);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var shallow = new THREE.Color(0x237a8c), mid = new THREE.Color(0x175d82), deep = new THREE.Color(0x0e4066);
    var c = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var depth = -rawHeight(x, z);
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
    mat.normalMap.repeat.set(90, 90);
    mat.onBeforeCompile = function (sh) {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        ['#include <emissivemap_fragment>',
         'vec3 Vv = normalize(vViewPosition);',
         'float fres = pow(1.0 - abs(Vv.y), 3.0);',
         'float distFade = smoothstep(2600.0, 900.0, length(vViewPosition));',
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
        var lo = 200, hi = 1500;
        for (var it = 0; it < 22; it++) {
          var midR = (lo + hi) / 2;
          if (rawHeight(Math.cos(ang) * midR, Math.sin(ang) * midR) > 0.6) lo = midR; else hi = midR;
        }
        var rr = (lo + hi) / 2 * scale;
        pts.push(new THREE.Vector3(Math.cos(ang) * rr, 0.35 + idx * 0.12, Math.sin(ang) * rr));
      }
      var curve = new THREE.CatmullRomCurve3(pts, true);
      var tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 220, 5.5 - idx * 1.6, 5, true),
        idx ? foamMat.clone() : foamMat);
      tube.scale.y = 0.08;
      tube.renderOrder = 2;
      scene.add(tube);
      foams.push(tube);
    });
    return { sea: sea, foams: foams };
  }

  /* ---------- houses & village ---------- */
  function blobShadow(parent, x, y, z, s) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(s, s),
      new THREE.MeshBasicMaterial({ map: SD.tex.blob, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.renderOrder = 1;
    parent.add(m);
  }

  function house(r, litChance) {
    var g = new THREE.Group();
    var w = 13 + r() * 9, d = 11 + r() * 7;
    var floors = r() < 0.3 ? 2 : 1;
    var wallH = floors * 7.5;
    var wallMat = SD.mat.plaster[(r() * SD.mat.plaster.length) | 0];
    var found = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 1.6, d + 1.2), SD.mat.stone);
    found.position.y = 0.8;
    g.add(found);
    var walls = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
    walls.position.y = 1.6 + wallH / 2;
    walls.castShadow = true; walls.receiveShadow = true;
    g.add(walls);
    /* gable roof: two slabs + ridge + gable triangles */
    var roofH = 4.6 + r() * 2.2, over = 1.5;
    var slabLen = Math.sqrt(Math.pow(d / 2 + over, 2) + roofH * roofH);
    var ang = Math.atan2(roofH, d / 2 + over);
    [-1, 1].forEach(function (side) {
      var slab = new THREE.Mesh(new THREE.BoxGeometry(w + over * 2, 0.45, slabLen), SD.mat.roof);
      slab.position.set(0, 1.6 + wallH + roofH / 2, side * (d / 4 + over / 2));
      slab.rotation.x = side * ang;
      slab.castShadow = true;
      g.add(slab);
    });
    var ridge = new THREE.Mesh(new THREE.BoxGeometry(w + over * 2, 0.5, 1.1), SD.mat.roof);
    ridge.position.y = 1.6 + wallH + roofH + 0.1;
    g.add(ridge);
    [-1, 1].forEach(function (side) {
      var shape = new THREE.Shape();
      shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, roofH); shape.closePath();
      var gable = new THREE.Mesh(new THREE.ShapeGeometry(shape), wallMat);
      gable.rotation.y = side * Math.PI / 2;
      gable.position.set(side * w / 2, 1.6 + wallH, 0);
      g.add(gable);
    });
    /* chimney */
    if (r() < 0.75) {
      var chim = new THREE.Mesh(new THREE.BoxGeometry(1.7, 5.2, 1.7), SD.mat.brick);
      chim.position.set((r() - 0.5) * w * 0.55, 1.6 + wallH + roofH - 0.6, (r() - 0.5) * d * 0.3);
      chim.castShadow = true;
      g.add(chim);
      var cap = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 2.2), SD.mat.stone);
      cap.position.copy(chim.position); cap.position.y += 2.8;
      g.add(cap);
      g.userData.chimney = chim;
    }
    /* windows with frame, mullion, sill, shutters */
    var winGeo = new THREE.BoxGeometry(2.1, 2.7, 0.24);
    var frameGeo = new THREE.BoxGeometry(2.5, 3.1, 0.16);
    function window_(x, y, z, ry) {
      var holder = new THREE.Group();
      var frame = new THREE.Mesh(frameGeo, SD.mat.trim);
      holder.add(frame);
      var lit = r() < litChance;
      var pane = new THREE.Mesh(winGeo, lit ? SD.mat.glassLit : SD.mat.glassDark);
      pane.position.z = 0.08;
      holder.add(pane);
      var mullV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.7, 0.1), SD.mat.trim);
      mullV.position.z = 0.22; holder.add(mullV);
      var mullH = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.1), SD.mat.trim);
      mullH.position.z = 0.22; holder.add(mullH);
      var sill = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.3, 0.6), SD.mat.trim);
      sill.position.set(0, -1.65, 0.2); holder.add(sill);
      if (r() < 0.55) {
        [-1, 1].forEach(function (s) {
          var sh = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.9, 0.12), SD.mat.darkWood);
          sh.position.set(s * 1.85, 0, 0.1);
          holder.add(sh);
        });
      }
      holder.position.set(x, y, z);
      holder.rotation.y = ry;
      g.add(holder);
    }
    var cols = Math.max(2, Math.round(w / 6));
    for (var f = 0; f < floors; f++) {
      for (var ci = 0; ci < cols; ci++) {
        var wx = -w / 2 + (ci + 0.5) * (w / cols);
        if (f === 0 && ci === (cols >> 1)) continue; /* door slot */
        window_(wx, 4.6 + f * 7.5, d / 2 + 0.1, 0);
        if (r() < 0.7) window_(wx, 4.6 + f * 7.5, -d / 2 - 0.1, Math.PI);
      }
    }
    /* door + porch */
    var door = new THREE.Mesh(new THREE.BoxGeometry(2.6, 4.6, 0.3), SD.mat.darkWood);
    door.position.set(0, 3.9, d / 2 + 0.12);
    g.add(door);
    var porchRoof = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.35, 3.6), SD.mat.roof);
    porchRoof.position.set(0, 6.9, d / 2 + 1.7);
    porchRoof.rotation.x = 0.32;
    porchRoof.castShadow = true;
    g.add(porchRoof);
    [-2.8, 2.8].forEach(function (px) {
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 5.4, 6), SD.mat.wood);
      post.position.set(px, 4.2, d / 2 + 3.1);
      g.add(post);
    });
    /* annex */
    if (r() < 0.34) {
      var aw = 6 + r() * 4, ah = 5.5;
      var annex = new THREE.Mesh(new THREE.BoxGeometry(aw, ah, d * 0.8), wallMat);
      annex.position.set(w / 2 + aw / 2 - 0.4, 1.6 + ah / 2, 0);
      annex.castShadow = true;
      g.add(annex);
      var aroof = new THREE.Mesh(new THREE.BoxGeometry(aw + 1.4, 0.4, d * 0.8 + 1.4), SD.mat.roof);
      aroof.position.set(w / 2 + aw / 2 - 0.4, 1.6 + ah + 0.6, 0);
      aroof.rotation.z = -0.18;
      g.add(aroof);
    }
    g.userData.w = w; g.userData.d = d;
    return g;
  }

  function buildVillage(scene, sunset) {
    var r = SD.rng(20261220);
    var group = new THREE.Group();
    var smokeSources = [];
    var spots = [];
    /* two streets of houses on the shelf above the runway */
    for (var i = 0; i < 34; i++) {
      var row = i % 2;
      var x = -330 + (i >> 1) * 42 + (r() - 0.5) * 14;
      var z = row ? 468 + (r() - 0.5) * 16 : 392 + (r() - 0.5) * 16;
      spots.push([x, z, row ? Math.PI : 0]);
    }
    for (var j = 0; j < 10; j++) { /* harbour cottages */
      spots.push([-300 + j * 62 + (r() - 0.5) * 18, 668 + (r() - 0.5) * 22, Math.PI + (r() - 0.5) * 0.4]);
    }
    spots.forEach(function (s) {
      var h = house(r, sunset ? 0.72 : 0.42);
      var y = heightAt(s[0], s[1]);
      h.position.set(s[0], y - 0.4, s[1]);
      h.rotation.y = s[2] + (r() - 0.5) * 0.22;
      group.add(h);
      blobShadow(group, s[0], y + 0.25, s[1], 30);
      if (h.userData.chimney && smokeSources.length < 9 && r() < 0.6) {
        var wp = new THREE.Vector3();
        h.updateMatrixWorld(true);
        h.userData.chimney.getWorldPosition(wp);
        smokeSources.push(wp.add(new THREE.Vector3(0, 3.2, 0)));
      }
    });
    /* church with clock tower */
    var church = new THREE.Group();
    var nave = new THREE.Mesh(new THREE.BoxGeometry(20, 13, 34), SD.mat.plaster[6]);
    nave.position.y = 8; nave.castShadow = true;
    church.add(nave);
    [-1, 1].forEach(function (side) {
      var slab = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.5, 37), SD.mat.roof);
      slab.position.set(side * 5.4, 17.6, 0);
      slab.rotation.z = -side * 0.72;
      slab.castShadow = true;
      church.add(slab);
    });
    var tower = new THREE.Mesh(new THREE.BoxGeometry(9, 30, 9), SD.mat.plaster[6]);
    tower.position.set(0, 16.5, 20);
    tower.castShadow = true;
    church.add(tower);
    var spire = new THREE.Mesh(new THREE.ConeGeometry(6.4, 13, 4), SD.mat.roof);
    spire.position.set(0, 38, 20);
    spire.rotation.y = Math.PI / 4;
    church.add(spire);
    var clock = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24),
      new THREE.MeshStandardMaterial({ color: 0xf4ecd8, emissive: 0xffdf9e, emissiveIntensity: sunset ? 0.9 : 0.25 }));
    clock.position.set(0, 26, 24.6);
    church.add(clock);
    var arch = new THREE.Mesh(new THREE.BoxGeometry(3.4, 7.5, 0.4), sunset ? SD.mat.glassLit : SD.mat.glassDark);
    arch.position.set(0, 8, 17.2);
    church.add(arch);
    church.position.set(96, heightAt(96, 428) - 0.4, 428);
    church.rotation.y = Math.PI;
    group.add(church);
    blobShadow(group, 96, heightAt(96, 428) + 0.25, 428, 52);

    /* roads */
    function road(x, z, w, d, ry) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), SD.mat.asphalt);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = ry || 0;
      m.position.set(x, heightAt(x, z) + 0.32, z);
      m.receiveShadow = true;
      group.add(m);
    }
    road(-40, 430, 760, 15);
    road(-40, 640, 700, 13);
    road(150, 535, 13, 230);
    road(-260, 535, 13, 230);
    /* street lamps with warm glow */
    var lampGlowMat = new THREE.MeshBasicMaterial({
      map: SD.tex.blob, transparent: true, depthWrite: false,
      color: 0xffc37a, blending: THREE.AdditiveBlending, opacity: sunset ? 0.9 : 0.35
    });
    for (var li = 0; li < 12; li++) {
      var lx = -360 + li * 66, lz = 430 + (li % 2 ? 11 : -11);
      var ly = heightAt(lx, lz);
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 11, 6), SD.mat.metal);
      pole.position.set(lx, ly + 5.5, lz);
      group.add(pole);
      var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x443311, emissive: 0xffb75e, emissiveIntensity: 2.4 }));
      bulb.position.set(lx, ly + 11.2, lz);
      group.add(bulb);
      var glow = new THREE.Sprite(lampGlowMat);
      glow.scale.set(11, 11, 1);
      glow.position.copy(bulb.position);
      group.add(glow);
    }
    /* power poles + sagging cables along the main street */
    var cablePts = [];
    for (var pi = 0; pi < 9; pi++) {
      var px = -340 + pi * 82, pz = 414, py = heightAt(px, pz);
      var pp = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 17, 6), SD.mat.darkWood);
      pp.position.set(px, py + 8.5, pz);
      pp.castShadow = true;
      group.add(pp);
      var cross = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.4, 0.4), SD.mat.darkWood);
      cross.position.set(px, py + 16.2, pz);
      group.add(cross);
      cablePts.push(new THREE.Vector3(px, py + 16.2, pz));
    }
    var cableMat = new THREE.LineBasicMaterial({ color: 0x22262a, transparent: true, opacity: 0.75 });
    [-2.8, 2.8].forEach(function (off) {
      var pts = [];
      for (var ci = 0; ci < cablePts.length - 1; ci++) {
        for (var s2 = 0; s2 <= 8; s2++) {
          var t = s2 / 8;
          var p = cablePts[ci].clone().lerp(cablePts[ci + 1], t);
          p.x += off; p.y -= Math.sin(t * Math.PI) * 2.6;
          pts.push(p);
        }
      }
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
    });
    /* fields */
    for (var fi = 0; fi < 7; fi++) {
      var fx = -420 + fi * 118 + (r() - 0.5) * 30, fz = 300 + (r() - 0.5) * 40;
      var field = new THREE.Mesh(new THREE.PlaneGeometry(96, 62), SD.mat.crop);
      field.rotation.x = -Math.PI / 2;
      field.rotation.z = (r() - 0.5) * 0.24;
      field.position.set(fx, heightAt(fx, fz) + 0.4, fz);
      field.receiveShadow = true;
      group.add(field);
    }
    /* harbour: pier + sailboats */
    var pier = new THREE.Mesh(new THREE.BoxGeometry(150, 2.2, 13), SD.mat.wood);
    pier.position.set(-60, 2.2, 742);
    pier.castShadow = true;
    group.add(pier);
    for (var bi = 0; bi < 5; bi++) {
      var boat = new THREE.Group();
      var hull = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.1, 13, 8), SD.mat.planeAccent);
      hull.rotation.z = Math.PI / 2;
      hull.scale.z = 0.55;
      boat.add(hull);
      var mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 15, 5), SD.mat.darkWood);
      mast.position.y = 7;
      boat.add(mast);
      var sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0); sailShape.lineTo(0, 12.5); sailShape.lineTo(6.4, 0.8); sailShape.closePath();
      var sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape),
        new THREE.MeshStandardMaterial({ color: 0xf2ead6, side: THREE.DoubleSide, roughness: 0.9 }));
      sail.position.set(0.3, 1.6, 0);
      boat.add(sail);
      boat.position.set(-150 + bi * 52 + (r() - 0.5) * 16, 1.1, 772 + (r() - 0.5) * 36);
      boat.rotation.y = r() * 6.3;
      boat.userData.bobPhase = r() * 6.3;
      group.add(boat);
      (group.userData.boats = group.userData.boats || []).push(boat);
    }
    scene.add(group);
    return { group: group, smokeSources: smokeSources, boats: group.userData.boats || [] };
  }

  /* ---------- lighthouse ---------- */
  function buildLighthouse(scene, sunset) {
    var g = new THREE.Group();
    var x = 640, z = 470, y = Math.max(heightAt(x, z), 2);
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
    var apron = new THREE.Mesh(new THREE.PlaneGeometry(120, 64), SD.mat.asphalt);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(150, RUNWAY.h + 0.3, RUNWAY.z - 52);
    apron.receiveShadow = true;
    g.add(apron);
    /* edge lights */
    var lightMat = new THREE.MeshStandardMaterial({
      color: 0x332211, emissive: 0xffc36b, emissiveIntensity: 2.6
    });
    for (var i = 0; i <= 12; i++) {
      [-1, 1].forEach(function (side) {
        var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 6), lightMat);
        bulb.position.set(-RUNWAY.len / 2 + i * (RUNWAY.len / 12), RUNWAY.h + 1.6, RUNWAY.z + side * (RUNWAY.wid / 2 + 3));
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
    var dummy = new THREE.Object3D();
    var col = new THREE.Color();
    function slopeAt(x, z) {
      var d = 7;
      return Math.max(
        Math.abs(heightAt(x + d, z) - heightAt(x - d, z)),
        Math.abs(heightAt(x, z + d) - heightAt(x, z - d))) / (2 * d);
    }
    function clearOfTown(x, z) {
      if (Math.abs(z - RUNWAY.z) < 74 && Math.abs(x) < 400) return false;   /* strip */
      if (z > 300 && z < 740 && x > -480 && x < 480) return false;          /* village */
      if (x > 520 && z > 380 && z < 580) return false;                       /* harbour */
      return true;
    }
    function scatter(count, accept) {
      var pts = [];
      var guard = 0;
      while (pts.length < count && guard++ < count * 40) {
        var x = (r() - 0.5) * 2450, z = (r() - 0.5) * 2450;
        var h = heightAt(x, z);
        if (!accept(x, z, h)) continue;
        pts.push([x, h, z]);
      }
      return pts;
    }
    var palm = palmTrunkGeo();
    var species = [
      { /* tall layered pine — the high slopes */
        trunk: pineTrunkGeo(30), canopy: pineCanopyGeo(6, 8.6, 13, 33, 101),
        mat: SD.mat.pineFoliage, n: 620, hMin: 15, hMax: 188, maxSlope: 0.95,
        hue: [0.325, 0.365], sat: [0.30, 0.46], lit: [0.24, 0.37], sMin: 0.72, sMax: 1.42
      },
      { /* umbrella pine — mid slopes, wider flat layers */
        trunk: pineTrunkGeo(24), canopy: pineCanopyGeo(4, 10.6, 15, 26, 202),
        mat: SD.mat.pineFoliage, n: 400, hMin: 9, hMax: 152, maxSlope: 0.85,
        hue: [0.315, 0.355], sat: [0.32, 0.48], lit: [0.26, 0.39], sMin: 0.7, sMax: 1.3
      },
      { /* broadleaf — valleys and village fringe */
        trunk: broadTrunkGeo(13, 10.5), canopy: broadCanopyGeo(false, 303),
        mat: SD.mat.broadFoliage, n: 480, hMin: 4.5, hMax: 118, maxSlope: 0.7,
        hue: [0.255, 0.315], sat: [0.34, 0.52], lit: [0.28, 0.42], sMin: 0.68, sMax: 1.34
      },
      { /* flat-top acacia — low warm ground */
        trunk: broadTrunkGeo(15, 12.5), canopy: broadCanopyGeo(true, 404),
        mat: SD.mat.broadFoliage, n: 270, hMin: 4.5, hMax: 78, maxSlope: 0.6,
        hue: [0.235, 0.29], sat: [0.36, 0.54], lit: [0.30, 0.44], sMin: 0.66, sMax: 1.22
      },
      { /* beach palm — the shoreline band */
        trunk: palm.geo, canopy: palmFrondGeo(palm.crownX, palm.crownY),
        mat: SD.mat.palmFrond, n: 250, hMin: 2.1, hMax: 16, maxSlope: 0.38,
        hue: [0.29, 0.34], sat: [0.36, 0.52], lit: [0.30, 0.44], sMin: 0.72, sMax: 1.28
      }
    ];
    species.forEach(function (sp, si) {
      var pts = scatter(sp.n, function (x, z, h) {
        if (h < sp.hMin || h > sp.hMax || !clearOfTown(x, z)) return false;
        if (slopeAt(x, z) > sp.maxSlope) return false;
        /* groves: dense inside noise patches, sparse strays outside */
        var grove = fbm(x * 0.0021 + si * 13.7, z * 0.0021 - si * 7.1, 3);
        var edge = fbm(x * 0.011 + si * 3, z * 0.011, 2);
        return grove > 0.46 ? edge > 0.30 : r() < 0.10;
      });
      var trunks = new THREE.InstancedMesh(sp.trunk, SD.mat.bark, pts.length);
      var canopy = new THREE.InstancedMesh(sp.canopy, sp.mat, pts.length);
      pts.forEach(function (p, i) {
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
      scene.add(trunks);
      scene.add(canopy);
    });

    /* ---- undergrowth: lumpy bushes, fallen logs, rocks, grass ---- */
    var bushGeo = mergeParts([
      { geo: blobGeo(2.9, 505), m: mat4(0, 1.9, 0, 0, 0, 0, 1, 0.72, 1) },
      { geo: blobGeo(2.0, 606), m: mat4(2.1, 1.4, 0.9, 0, 1.2, 0, 1, 0.7, 1) },
      { geo: blobGeo(1.8, 707), m: mat4(-2.0, 1.3, -0.8, 0, 2.4, 0, 1, 0.7, 1) }
    ]);
    var bushPts = scatter(540, function (x, z, h) {
      return h > 3.5 && h < 140 && clearOfTown(x, z);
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
    scene.add(bushes);

    var logGeo = mergeParts([
      { geo: new THREE.CylinderGeometry(1.05, 1.3, 13, 8), m: mat4(0, 0, 0, 0, 0, Math.PI / 2) },
      { geo: new THREE.CylinderGeometry(0.32, 0.5, 4.2, 6), m: mat4(2.6, 1.0, 0, 0, 0, -0.8) }
    ]);
    var logPts = scatter(95, function (x, z, h) {
      return h > 8 && h < 150 && clearOfTown(x, z) && slopeAt(x, z) < 0.55;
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
    scene.add(logs);

    var rockGeo = jitterRadial(new THREE.IcosahedronGeometry(2.8, 1), 0.24, 808);
    var rockPts = scatter(340, function (x, z, h) { return h > 0.5; });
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
    scene.add(rocks);

    var grassMat = new THREE.MeshStandardMaterial({
      map: SD.tex.grass, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 1
    });
    var grassPts = scatter(1500, function (x, z, h) {
      return h > 3.5 && h < 95 && Math.abs(z - RUNWAY.z) > 36 && clearOfTown(x, z);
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
      var ang = r() * 6.3, rad = 700 + r() * 1900;
      sp.position.set(Math.cos(ang) * rad, 430 + r() * 260, Math.sin(ang) * rad);
      var w = 420 + r() * 620;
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
      var mx = (r() - 0.5) * 1500, mz = -320 + (r() - 0.5) * 1050;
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
      var px2 = (r() - 0.5) * 1600, pz2 = -260 + (r() - 0.5) * 1100;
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
      bird.userData = { phase: r() * 6.3, rad: 240 + r() * 420, h: 120 + r() * 130, speed: 0.05 + r() * 0.05 };
      scene.add(bird);
      birds.push(bird);
    }
    return { clouds: clouds, smokes: smokes, birds: birds };
  }

  /* ---------- mail rings ---------- */
  SD.RING_SPOTS = [
    { x: -180, y: 118, z: 210, label: 'Harbour Gate' },
    { x: -520, y: 176, z: -60, label: 'Pine Shoulder' },
    { x: -330, y: 262, z: -430, label: 'Massif Crown' },
    { x: 160, y: 210, z: -560, label: 'North Ridge' },
    { x: 560, y: 226, z: -260, label: 'East Peak' },
    { x: 430, y: 128, z: 300, label: 'Lighthouse Turn' }
  ];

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
        new THREE.CylinderGeometry(2.2, 3.4, 240, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffcf7a, transparent: true, opacity: 0.13,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        }));
      beacon.position.y = -120;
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

  SD.buildWorld = function (scene, sunset) {
    buildSky(scene, sunset);
    buildTerrain(scene);
    var sea = buildSea(scene);
    var village = buildVillage(scene, sunset);
    var lighthouse = buildLighthouse(scene, sunset);
    var runway = buildRunway(scene, sunset);
    buildVegetation(scene);
    var atmo = buildAtmosphere(scene, village.smokeSources);
    var rings = buildRings(scene);

    var world = {
      rings: rings,
      lighthouse: lighthouse,
      update: function (t, dt, wind) {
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
          if (cl.position.x > 2900) cl.position.x = -2900;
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
          bird.position.set(Math.cos(a) * u.rad - 60, u.h + Math.sin(t * 0.6 + u.phase) * 9, Math.sin(a) * u.rad + 620);
          bird.rotation.y = -a;
          bird.children.forEach(function (wing) {
            wing.rotation.y = wing.userData.side * Math.sin(t * 7 + u.phase) * 0.55;
          });
        });
        rings.forEach(function (ring, i) {
          ring.rotation.z = Math.sin(t * 0.7 + i) * 0.02;
        });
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

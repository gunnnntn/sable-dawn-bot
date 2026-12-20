/* Sable Dawn — "Kestrel", a big high-wing island commuter in the
   Cessna Caravan / Twin Otter mould: long smooth fuselage, curved
   reflective windshield, row of cabin windows, cargo pod, strut-braced
   airfoil wing, three-blade prop with blur disc, tricycle gear with
   fairings, two-tone livery with registration, nav lights + strobe.
   Plus the lit cockpit (gauges, labels, throttle quadrant, compass). */
(function () {
  'use strict';
  var SD = window.SD;

  /* ---------- procedural paint: panel lines, rivets, grime ---------- */
  function paintTexture(base, belly, stripe) {
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    var x = c.getContext('2d');
    var seed = 4242;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    x.fillStyle = base; x.fillRect(0, 0, 1024, 512);
    /* sun-fade + grime blotches */
    for (var i = 0; i < 90; i++) {
      x.globalAlpha = 0.03 + rnd() * 0.07;
      x.fillStyle = rnd() > 0.5 ? '#ffffff' : '#7d838a';
      x.beginPath();
      x.ellipse(rnd() * 1024, rnd() * 512, 30 + rnd() * 130, 12 + rnd() * 46, rnd() * 3, 0, 6.3);
      x.fill();
    }
    x.globalAlpha = 1;
    /* belly band + cheatline (v wraps around the lathe) */
    x.fillStyle = belly; x.fillRect(0, 392, 1024, 120);
    x.fillStyle = stripe; x.fillRect(0, 368, 1024, 22);
    x.fillStyle = 'rgba(255,255,255,0.75)'; x.fillRect(0, 362, 1024, 5);
    /* frame stations + longeron lines */
    x.strokeStyle = 'rgba(38,46,52,0.34)'; x.lineWidth = 2;
    for (var p = 0; p <= 16; p++) {
      x.beginPath(); x.moveTo(p * 64, 0); x.lineTo(p * 64, 512); x.stroke();
    }
    [70, 150, 235, 320].forEach(function (y) {
      x.beginPath(); x.moveTo(0, y); x.lineTo(1024, y); x.stroke();
    });
    /* rivet rows along the stations */
    x.fillStyle = 'rgba(52,60,66,0.55)';
    for (var s = 0; s <= 16; s++) {
      for (var t = 8; t < 512; t += 18) x.fillRect(s * 64 + 4, t, 3, 3);
    }
    /* exhaust / oil streaks running aft */
    for (var o = 0; o < 26; o++) {
      x.globalAlpha = 0.04 + rnd() * 0.10;
      x.fillStyle = '#2c2620';
      x.fillRect(rnd() * 700, 300 + rnd() * 110, 60 + rnd() * 190, 3 + rnd() * 5);
    }
    x.globalAlpha = 1;
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function decalTexture(lines, fg, bg) {
    var c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    var x = c.getContext('2d');
    if (bg) { x.fillStyle = bg; x.fillRect(0, 0, 512, 160); }
    x.fillStyle = fg;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    lines.forEach(function (ln, i) {
      x.font = ln[1];
      x.fillText(ln[0], 256, 42 + i * 72);
    });
    var tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 8;
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* planform wing with rounded tip, extruded with a soft bevel so the
     section reads as an airfoil, not a plank */
  function wingGeo(span, chordRoot, chordTip, thick, sweep) {
    var s = new THREE.Shape();
    s.moveTo(0, -chordRoot / 2);
    s.lineTo(span - 1.6, -chordTip / 2 + sweep);
    s.quadraticCurveTo(span + 0.4, sweep, span - 1.6, chordTip / 2 + sweep);
    s.lineTo(0, chordRoot / 2);
    s.quadraticCurveTo(-0.5, 0, 0, -chordRoot / 2);
    var geo = new THREE.ExtrudeGeometry(s, {
      depth: thick, bevelEnabled: true, bevelThickness: thick * 0.55,
      bevelSize: 0.42, bevelSegments: 2, curveSegments: 10
    });
    geo.rotateX(Math.PI / 2);
    return geo;
  }

  function tubeBetween(a, b, r, mat) {
    var dir = new THREE.Vector3().subVectors(b, a);
    var len = dir.length();
    var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.12, len, 10), mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.castShadow = true;
    return m;
  }

  SD.buildAircraft = function () {
    var plane = new THREE.Group();
    var body = new THREE.Group();
    plane.add(body);

    var paint = new THREE.MeshStandardMaterial({
      map: paintTexture('#e3e0d6', '#2e5f63', '#c46a34'),
      roughness: 0.38, metalness: 0.32
    });
    var paintPlain = new THREE.MeshStandardMaterial({ color: 0xe3e0d6, roughness: 0.38, metalness: 0.32 });
    var teal = new THREE.MeshStandardMaterial({ color: 0x2e5f63, roughness: 0.42, metalness: 0.3 });
    var orange = new THREE.MeshStandardMaterial({ color: 0xc46a34, roughness: 0.42, metalness: 0.3 });
    var darkMetal = new THREE.MeshStandardMaterial({ color: 0x3c4247, roughness: 0.5, metalness: 0.75 });
    var glass = new THREE.MeshStandardMaterial({
      color: 0x8fb8c8, roughness: 0.05, metalness: 0.72,
      emissive: 0x24333c, emissiveIntensity: 0.55
    });
    var glassCabin = new THREE.MeshStandardMaterial({
      color: 0x2c424e, roughness: 0.07, metalness: 0.68,
      emissive: 0xffb45e, emissiveIntensity: 0.10
    });

    /* ----- fuselage: long lathe, cabin section kept full, tail upswept.
       Nose toward -Z. Slightly flattened sides, taller than wide. ----- */
    var profile = [
      [0.03, -14.6], [0.95, -14.35], [1.75, -13.6], [2.3, -12.2],
      [2.62, -10.2], [2.78, -7.6], [2.84, -4.6], [2.84, -1.0],
      [2.78, 2.6], [2.6, 5.8], [2.3, 8.8], [1.9, 11.6],
      [1.42, 14.2], [0.95, 16.4], [0.5, 18.2], [0.12, 19.3]
    ].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    var fus = new THREE.Mesh(new THREE.LatheGeometry(profile, 36), paint);
    fus.rotation.x = Math.PI / 2;
    fus.scale.set(0.94, 1.0, 1.0);
    fus.castShadow = true;
    body.add(fus);
    /* upswept tail cone fairing */
    var tailCone = new THREE.Mesh(new THREE.SphereGeometry(1.5, 18, 12), paintPlain);
    tailCone.scale.set(0.72, 0.66, 2.6);
    tailCone.position.set(0, 0.55, 15.6);
    tailCone.rotation.x = -0.13;
    body.add(tailCone);

    /* ----- engine cowling: turboprop nose, intake, exhaust stack ----- */
    var cowl = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 2.42, 3.6, 28), teal);
    cowl.rotation.x = Math.PI / 2;
    cowl.position.z = -12.9;
    cowl.castShadow = true;
    body.add(cowl);
    var cowlLip = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.24, 10, 28), orange);
    cowlLip.position.z = -14.62;
    body.add(cowlLip);
    var intake = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.92, 0.7, 18),
      new THREE.MeshStandardMaterial({ color: 0x101416, roughness: 0.92 }));
    intake.rotation.x = Math.PI / 2;
    intake.position.set(0, -1.15, -14.5);
    body.add(intake);
    [-1, 1].forEach(function (side) {
      var stack = tubeBetween(
        new THREE.Vector3(side * 1.9, -0.7, -11.6),
        new THREE.Vector3(side * 2.55, -1.05, -9.4), 0.34,
        new THREE.MeshStandardMaterial({ color: 0x55483c, roughness: 0.48, metalness: 0.78 }));
      body.add(stack);
      /* cowl cooling slots */
      for (var i = 0; i < 4; i++) {
        var slot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 1.5), darkMetal);
        slot.position.set(side * 2.38, 0.55 - i * 0.42, -11.9);
        slot.rotation.y = side * 0.35;
        body.add(slot);
      }
    });

    /* ----- windshield: two curved reflective panes + centre post ----- */
    [-1, 1].forEach(function (side) {
      var pane = new THREE.Mesh(
        new THREE.SphereGeometry(3.05, 20, 14, side < 0 ? Math.PI * 0.52 : Math.PI * 0.98, Math.PI * 0.44, Math.PI * 0.30, Math.PI * 0.34),
        glass);
      pane.scale.set(0.9, 1.02, 1.12);
      pane.position.set(0, 0.55, -8.15);
      pane.rotation.x = 0.34;
      body.add(pane);
      var post = tubeBetween(
        new THREE.Vector3(side * 2.28, 0.75, -8.55),
        new THREE.Vector3(side * 1.72, 2.95, -6.7), 0.15, teal);
      body.add(post);
    });
    var centrePost = tubeBetween(
      new THREE.Vector3(0, 0.95, -9.35), new THREE.Vector3(0, 3.15, -7.15), 0.14, teal);
    body.add(centrePost);
    /* glareshield brow over the windshield */
    var brow = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.34, 1.7), teal);
    brow.position.set(0, 3.02, -6.9);
    brow.rotation.x = 0.3;
    body.add(brow);

    /* crew silhouettes behind the glass */
    [-0.95, 0.95].forEach(function (px, idx) {
      var torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.72, 0.9, 4, 12),
        new THREE.MeshStandardMaterial({ color: idx ? 0x74563a : 0x3e5a66, roughness: 0.95 }));
      torso.position.set(px, 0.95, -6.15);
      body.add(torso);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.58, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xc79a76, roughness: 0.72 }));
      head.position.set(px, 2.15, -6.25);
      body.add(head);
      var headset = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.11, 6, 16, Math.PI), darkMetal);
      headset.position.copy(head.position);
      headset.rotation.z = 0;
      body.add(headset);
    });

    /* ----- cabin windows, doors, registration, titles ----- */
    var winGeo = new THREE.SphereGeometry(0.62, 14, 10);
    [-1, 1].forEach(function (side) {
      for (var i = 0; i < 6; i++) {
        var z = -3.4 + i * 2.05;
        var frame = new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), teal);
        frame.scale.set(0.22, 0.92, 1.18);
        frame.position.set(side * 2.58, 1.42, z);
        body.add(frame);
        var win = new THREE.Mesh(winGeo, glassCabin);
        win.scale.set(0.2, 0.8, 1.02);
        win.position.set(side * 2.66, 1.42, z);
        body.add(win);
      }
      /* crew door + rear cargo door outlines with handles */
      [[-5.6, 3.4], [7.6, 4.4]].forEach(function (d) {
        var outline = new THREE.Mesh(new THREE.BoxGeometry(0.1, d[1], 2.1),
          new THREE.MeshStandardMaterial({ color: 0xd6d2c6, roughness: 0.45, metalness: 0.3 }));
        outline.position.set(side * 2.6, 0.15, d[0]);
        body.add(outline);
        var handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.62), darkMetal);
        handle.position.set(side * 2.72, 0.5, d[0] + 0.7);
        body.add(handle);
      });
      /* titles + registration decals */
      var title = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 1.55),
        new THREE.MeshStandardMaterial({
          map: decalTexture([['SABLE DAWN AIR', 'bold 64px system-ui, sans-serif']], '#23484c'),
          transparent: true, roughness: 0.42, metalness: 0.25,
          polygonOffset: true, polygonOffsetFactor: -2
        }));
      title.position.set(side * 2.72, 0.28, 0.6);
      title.rotation.y = side * Math.PI / 2;
      body.add(title);
      var reg = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.35),
        new THREE.MeshStandardMaterial({
          map: decalTexture([['PK-SBL', 'bold 92px system-ui, sans-serif']], '#e8e2d2'),
          transparent: true, roughness: 0.45, metalness: 0.25,
          polygonOffset: true, polygonOffsetFactor: -2
        }));
      reg.position.set(side * 1.78, 0.9, 12.6);
      reg.rotation.y = side * Math.PI / 2;
      body.add(reg);
    });

    /* ----- high wing: airfoil, flaps/ailerons, struts, tip fences ----- */
    var wingY = 3.05, wingZ = -2.4;
    var centre = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.85, 5.9), paintPlain);
    centre.position.set(0, wingY + 0.18, wingZ);
    centre.castShadow = true;
    body.add(centre);
    [-1, 1].forEach(function (side) {
      var wing = new THREE.Mesh(wingGeo(17.5, 5.9, 3.6, 0.62, 0.85), paintPlain);
      wing.scale.x = side;
      wing.position.set(side * 2.2, wingY, wingZ);
      wing.rotation.z = side * 0.038;
      wing.castShadow = true;
      body.add(wing);
      /* flap + aileron trailing-edge sections with hinge gap */
      [[6.4, 6.8, 0.05], [14.6, 7.6, -0.07]].forEach(function (f) {
        var flap = new THREE.Mesh(wingGeo(f[1] / 2, 1.5, 1.25, 0.3, 0.1), paintPlain);
        flap.scale.x = side;
        flap.position.set(side * f[0], wingY - 0.08, wingZ + 3.05);
        flap.rotation.x = f[2];
        flap.rotation.z = side * 0.038;
        body.add(flap);
      });
      /* orange tip + fence */
      var tip = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.72, 3.5), orange);
      tip.position.set(side * 19.15, wingY + 0.72, wingZ + 0.85);
      tip.rotation.z = side * 0.038;
      body.add(tip);
      var fence = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.7, 3.1), teal);
      fence.position.set(side * 19.85, wingY + 1.35, wingZ + 0.9);
      body.add(fence);
      /* lift struts: fuselage lower longeron to wing spar, faired */
      body.add(tubeBetween(
        new THREE.Vector3(side * 2.15, -1.85, -4.4),
        new THREE.Vector3(side * 9.6, wingY - 0.35, -3.6), 0.3, teal));
      body.add(tubeBetween(
        new THREE.Vector3(side * 2.15, -1.85, -0.6),
        new THREE.Vector3(side * 9.6, wingY - 0.35, -1.5), 0.26, teal));
      /* nav light at the tip */
      var nav = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8),
        new THREE.MeshStandardMaterial({
          color: 0x1c1c1c, emissive: side < 0 ? 0xff2a22 : 0x22ff66, emissiveIntensity: 2.6
        }));
      nav.position.set(side * 20.0, wingY + 0.78, wingZ + 0.4);
      body.add(nav);
      /* landing-light lens in the leading edge */
      var lens = new THREE.Mesh(new THREE.CircleGeometry(0.52, 14),
        new THREE.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xffdf9e, emissiveIntensity: 1.6, roughness: 0.2 }));
      lens.position.set(side * 5.4, wingY + 0.05, wingZ - 2.92);
      lens.rotation.y = Math.PI;
      body.add(lens);
    });

    /* ----- cargo pod under the belly (Caravan signature) ----- */
    var pod = new THREE.Mesh(new THREE.CapsuleGeometry(1.55, 9.5, 6, 16), teal);
    pod.rotation.x = Math.PI / 2;
    pod.scale.set(1.05, 1, 0.82);
    pod.position.set(0, -3.35, 0.4);
    pod.castShadow = true;
    body.add(pod);
    var podStripe = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.62, 0.7, 20, 1, true), orange);
    podStripe.rotation.x = Math.PI / 2;
    podStripe.scale.set(1.05, 1, 0.82);
    podStripe.position.set(0, -3.35, -2.6);
    body.add(podStripe);

    /* ----- tail: tall fin + rudder, stabiliser + elevators ----- */
    var finShape = new THREE.Shape();
    finShape.moveTo(-3.4, 0);
    finShape.quadraticCurveTo(-1.2, 3.4, 0.6, 6.4);
    finShape.quadraticCurveTo(1.5, 7.5, 3.1, 7.35);
    finShape.lineTo(4.4, 0.6);
    finShape.quadraticCurveTo(0.4, -0.5, -3.4, 0);
    var fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, {
      depth: 0.5, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.24, bevelSegments: 2, curveSegments: 12
    }), teal);
    fin.rotation.y = Math.PI / 2;
    fin.position.set(0.25, 0.9, 13.4);
    fin.castShadow = true;
    body.add(fin);
    /* orange fin cap + registration on the fin */
    var finCap = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.15, 3.4), orange);
    finCap.position.set(0, 7.55, 16.1);
    finCap.rotation.x = 0.06;
    body.add(finCap);
    [-1, 1].forEach(function (side) {
      var finReg = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.1),
        new THREE.MeshStandardMaterial({
          map: decalTexture([['PK-SBL', 'bold 92px system-ui, sans-serif']], '#f2ead6'),
          transparent: true, roughness: 0.45, metalness: 0.25,
          polygonOffset: true, polygonOffsetFactor: -2
        }));
      finReg.position.set(side * 0.52, 5.1, 15.9);
      finReg.rotation.y = side * Math.PI / 2;
      body.add(finReg);
      /* dorsal fin extension running forward */
      var dorsal = new THREE.Mesh(wingGeo(0.01, 7.5, 0.6, 0.3, 0), teal);
      dorsal.rotation.z = Math.PI / 2;
      dorsal.position.set(0, 3.1, 8.6);
      dorsal.scale.set(1, 1, 1);
      if (side > 0) body.add(dorsal);
      /* horizontal stabiliser + elevator */
      var stab = new THREE.Mesh(wingGeo(7.4, 3.9, 2.6, 0.42, 0.55), paintPlain);
      stab.scale.x = side;
      stab.position.set(side * 0.6, 1.55, 16.3);
      stab.castShadow = true;
      body.add(stab);
      var elev = new THREE.Mesh(wingGeo(6.6, 1.35, 1.05, 0.26, 0.2), paintPlain);
      elev.scale.x = side;
      elev.position.set(side * 0.9, 1.5, 18.55);
      elev.rotation.x = -0.06;
      body.add(elev);
      var stabTip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 2.5), orange);
      stabTip.position.set(side * 7.75, 1.62, 16.85);
      body.add(stabTip);
    });
    var beacon = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x331111, emissive: 0xff3322, emissiveIntensity: 2.6 }));
    beacon.position.set(0, 8.35, 16.2);
    body.add(beacon);
    var bellyBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x331111, emissive: 0xff3322, emissiveIntensity: 2.2 }));
    bellyBeacon.position.set(0, -4.75, 2.2);
    body.add(bellyBeacon);
    var strobe = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffffff, emissiveIntensity: 0 }));
    strobe.position.set(0, 1.9, 19.25);
    body.add(strobe);

    /* ----- tricycle gear: faired legs, spats, treaded tyres ----- */
    var tyreMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.96 });
    function wheel(r, w) {
      var g = new THREE.Group();
      var tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 24), tyreMat);
      tyre.rotation.z = Math.PI / 2;
      tyre.castShadow = true;
      g.add(tyre);
      var hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.46, r * 0.46, w + 0.1, 16),
        new THREE.MeshStandardMaterial({ color: 0xb9bcba, roughness: 0.35, metalness: 0.85 }));
      hub.rotation.z = Math.PI / 2;
      g.add(hub);
      for (var i = 0; i < 6; i++) {
        var bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, w + 0.22, 6), darkMetal);
        bolt.rotation.z = Math.PI / 2;
        bolt.position.set(0, Math.cos(i * 1.047) * r * 0.3, Math.sin(i * 1.047) * r * 0.3);
        g.add(bolt);
      }
      return g;
    }
    [-1, 1].forEach(function (side) {
      /* spring leg from the pod side down and out */
      body.add(tubeBetween(
        new THREE.Vector3(side * 1.7, -3.1, -0.9),
        new THREE.Vector3(side * 4.35, -5.15, -0.9), 0.42, paintPlain));
      body.add(tubeBetween(
        new THREE.Vector3(side * 2.4, -2.2, 1.6),
        new THREE.Vector3(side * 4.35, -5.0, -0.7), 0.2, darkMetal));
      var w = wheel(1.5, 0.95);
      w.position.set(side * 4.5, -5.55, -0.9);
      body.add(w);
      /* wheel spat / fairing */
      var spat = new THREE.Mesh(new THREE.SphereGeometry(1.72, 16, 12), teal);
      spat.scale.set(0.4, 0.88, 1.42);
      spat.position.set(side * 4.5, -5.05, -0.85);
      spat.castShadow = true;
      body.add(spat);
      var spatStripe = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.34, 2.2), orange);
      spatStripe.position.set(side * 4.5, -4.55, -0.85);
      body.add(spatStripe);
      /* boarding step */
      var step = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.85), darkMetal);
      step.position.set(side * 3.35, -3.6, -4.9);
      body.add(step);
    });
    /* nose gear */
    body.add(tubeBetween(
      new THREE.Vector3(0, -2.5, -10.6), new THREE.Vector3(0, -5.2, -10.9), 0.34, paintPlain));
    body.add(tubeBetween(
      new THREE.Vector3(0, -3.4, -9.2), new THREE.Vector3(0, -5.0, -10.85), 0.17, darkMetal));
    var noseWheel = wheel(1.08, 0.72);
    noseWheel.position.set(0, -5.95, -10.95);
    body.add(noseWheel);
    var noseSpat = new THREE.Mesh(new THREE.SphereGeometry(1.3, 14, 10), teal);
    noseSpat.scale.set(0.42, 0.9, 1.4);
    noseSpat.position.set(0, -5.5, -10.9);
    body.add(noseSpat);

    /* ----- three-blade prop, spinner, blur disc ----- */
    var prop = new THREE.Group();
    var bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.34, 0.6);
    bladeShape.quadraticCurveTo(-0.62, 3.4, -0.42, 6.1);
    bladeShape.quadraticCurveTo(-0.2, 6.85, 0.28, 6.8);
    bladeShape.quadraticCurveTo(0.58, 4.2, 0.4, 0.6);
    bladeShape.closePath();
    var bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.2, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.1, bevelSegments: 1, curveSegments: 10
    });
    for (var b = 0; b < 3; b++) {
      var holder = new THREE.Group();
      var blade = new THREE.Mesh(bladeGeo,
        new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.42, metalness: 0.45 }));
      blade.rotation.y = 0.38;
      blade.castShadow = true;
      holder.add(blade);
      var tipBand = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.05, 0.34),
        new THREE.MeshStandardMaterial({ color: 0xe8c25e, roughness: 0.45, metalness: 0.3 }));
      tipBand.position.set(0, 6.15, 0.1);
      tipBand.rotation.y = 0.38;
      holder.add(tipBand);
      holder.rotation.z = b * Math.PI * 2 / 3 + 0.5;
      prop.add(holder);
    }
    prop.position.set(0, 0, -14.95);
    body.add(prop);
    var disc = new THREE.Mesh(new THREE.CircleGeometry(6.95, 44),
      new THREE.MeshBasicMaterial({
        color: 0x22282c, transparent: true, opacity: 0.15,
        side: THREE.DoubleSide, depthWrite: false
      }));
    disc.position.set(0, 0, -15.05);
    body.add(disc);
    var discRim = new THREE.Mesh(new THREE.RingGeometry(6.55, 6.95, 44),
      new THREE.MeshBasicMaterial({
        color: 0xd8d2c2, transparent: true, opacity: 0.22,
        side: THREE.DoubleSide, depthWrite: false
      }));
    discRim.position.set(0, 0, -15.06);
    body.add(discRim);
    var spinner = new THREE.Mesh(new THREE.SphereGeometry(1.28, 20, 14), orange);
    spinner.scale.set(1, 1, 1.85);
    spinner.position.set(0, 0, -15.35);
    spinner.castShadow = true;
    body.add(spinner);

    /* ----- details: antennas, pitot, handles, wire ----- */
    var mast = tubeBetween(new THREE.Vector3(0, 3.6, -0.5), new THREE.Vector3(0, 4.9, -0.2), 0.09, darkMetal);
    body.add(mast);
    var bladeAnt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 1.7), paintPlain);
    bladeAnt.position.set(0, 3.85, 4.6);
    bladeAnt.rotation.x = -0.25;
    body.add(bladeAnt);
    var gps = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), paintPlain);
    gps.scale.set(1, 0.55, 1.5);
    gps.position.set(0, 3.55, -4.9);
    body.add(gps);
    body.add(tubeBetween(
      new THREE.Vector3(-8.6, wingY - 0.55, wingZ - 2.2),
      new THREE.Vector3(-8.6, wingY - 1.75, wingZ - 2.75), 0.09, darkMetal));
    var wirePts = [new THREE.Vector3(0, 4.9, -0.2), new THREE.Vector3(0, 7.9, 15.6)];
    body.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(wirePts),
      new THREE.LineBasicMaterial({ color: 0x1e2428, transparent: true, opacity: 0.75 })));
    /* mail sacks visible in the rear cabin */
    var sack = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 9),
      new THREE.MeshStandardMaterial({ color: 0x9a8461, roughness: 1 }));
    sack.scale.set(1, 0.85, 1.25);
    sack.position.set(0.6, 0.75, 5.9);
    body.add(sack);

    /* soft contact shadow blob that travels with the plane */
    var blob = new THREE.Mesh(new THREE.CircleGeometry(15, 28),
      new THREE.MeshBasicMaterial({
        color: 0x0a1410, transparent: true, opacity: 0.0, depthWrite: false
      }));
    blob.rotation.x = -Math.PI / 2;
    plane.add(blob);

    plane.userData = {
      body: body, prop: prop, disc: disc, discRim: discRim,
      beacon: beacon, bellyBeacon: bellyBeacon, strobe: strobe, blob: blob
    };
    plane.update = function (t, dt, throttle, steer) {
      prop.rotation.z -= dt * (7 + throttle * 72);
      disc.material.opacity = 0.04 + throttle * 0.16;
      discRim.material.opacity = 0.08 + throttle * 0.2;
      prop.visible = throttle < 0.6;
      var flash = Math.sin(t * 5.2) > 0.55;
      beacon.material.emissiveIntensity = flash ? 3.6 : 0.25;
      bellyBeacon.material.emissiveIntensity = flash ? 3.0 : 0.2;
      strobe.material.emissiveIntensity = (t % 1.15) < 0.06 ? 6.5 : 0;
      body.rotation.z = Math.sin(t * 1.35) * 0.006 + steer * 0.012;
      body.position.y = Math.sin(t * 2.1) * 0.05;
    };
    return plane;
  };

  /* ---------- cockpit interior (attached to camera rig) ---------- */
  function gaugeTexture(label, max, redFrom) {
    var c = document.createElement('canvas');
    c.width = c.height = 192;
    var x = c.getContext('2d');
    x.fillStyle = '#151a1e';
    x.beginPath(); x.arc(96, 96, 94, 0, 6.3); x.fill();
    x.strokeStyle = '#c8c2ae'; x.lineWidth = 5;
    x.beginPath(); x.arc(96, 96, 88, 0, 6.3); x.stroke();
    for (var i = 0; i <= 10; i++) {
      var a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
      var inner = i % 5 === 0 ? 62 : 72;
      x.strokeStyle = i / 10 >= redFrom ? '#e05545' : '#e8e2ce';
      x.lineWidth = i % 5 === 0 ? 5 : 3;
      x.beginPath();
      x.moveTo(96 + Math.cos(a) * inner, 96 + Math.sin(a) * inner);
      x.lineTo(96 + Math.cos(a) * 82, 96 + Math.sin(a) * 82);
      x.stroke();
      if (i % 2 === 0) {
        x.fillStyle = '#e8e2ce';
        x.font = 'bold 24px system-ui, sans-serif';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(String(Math.round(max * i / 10)), 96 + Math.cos(a) * 47, 96 + Math.sin(a) * 47);
      }
    }
    x.fillStyle = '#c9b98a';
    x.font = 'bold 19px system-ui, sans-serif';
    x.textAlign = 'center';
    x.fillText(label, 96, 138);
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  SD.buildCockpit = function () {
    var pit = new THREE.Group();
    var panelMat = new THREE.MeshStandardMaterial({ color: 0x232a2e, roughness: 0.82, metalness: 0.25 });
    var panel = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.4, 0.5), panelMat);
    panel.position.set(0, -1.15, -4.6);
    panel.rotation.x = -0.1;
    pit.add(panel);
    var glare = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.35, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x171c1f, roughness: 0.95 }));
    glare.position.set(0, 0.68, -4.35);
    pit.add(glare);
    var screwGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.08, 8);
    [[-3.6, 0.35], [3.6, 0.35], [-3.6, -2.6], [3.6, -2.6]].forEach(function (p) {
      var s = new THREE.Mesh(screwGeo, SD.mat.metal);
      s.rotation.x = Math.PI / 2;
      s.position.set(p[0], p[1], -4.32);
      pit.add(s);
    });
    var gauges = {};
    var defs = [
      ['speed', 'SPEED', 200, 0.85, -2.55, -0.35],
      ['alt', 'ALT x100', 40, 2, -0.85, -0.35],
      ['att', 'ATT', 10, 2, 0.85, -0.35],
      ['fuel', 'FUEL', 100, 2, 2.55, -0.35],
      ['thr', 'THR', 100, 0.92, -1.7, -2.05],
      ['hull', 'HULL', 100, 2, 0, -2.05],
      ['rpm', 'RPM', 30, 0.88, 1.7, -2.05]
    ];
    defs.forEach(function (d) {
      var holder = new THREE.Group();
      var faceTex = gaugeTexture(d[1], d[2], d[3]);
      var face = new THREE.Mesh(new THREE.CircleGeometry(0.78, 28),
        new THREE.MeshStandardMaterial({
          map: faceTex, roughness: 0.4,
          emissive: 0xffffff, emissiveMap: faceTex, emissiveIntensity: 0.34
        }));
      holder.add(face);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.79, 0.09, 8, 28), SD.mat.metal);
      holder.add(rim);
      var needleGeo = new THREE.BoxGeometry(0.07, 0.66, 0.04);
      needleGeo.translate(0, 0.26, 0);
      var needle = new THREE.Mesh(needleGeo, new THREE.MeshBasicMaterial({ color: 0xffd98a }));
      needle.position.z = 0.06;
      holder.add(needle);
      var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 10), SD.mat.metal);
      hub.rotation.x = Math.PI / 2;
      hub.position.z = 0.07;
      holder.add(hub);
      holder.position.set(d[4], d[5], -4.3);
      holder.rotation.x = -0.1;
      pit.add(holder);
      gauges[d[0]] = needle;
    });
    var attBall = new THREE.Mesh(new THREE.CircleGeometry(0.52, 24),
      new THREE.MeshStandardMaterial({ color: 0x4d7ca8, emissive: 0x2c4a66, emissiveIntensity: 0.5 }));
    attBall.position.set(0.85, -0.35, -4.24);
    pit.add(attBall);
    var attBar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.09, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xffd98a }));
    attBar.position.set(0.85, -0.35, -4.2);
    pit.add(attBar);
    var compass = new THREE.Mesh(new THREE.SphereGeometry(0.52, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0x1d262c, roughness: 0.25, metalness: 0.3, emissive: 0x11181c, emissiveIntensity: 0.6 }));
    compass.position.set(3.35, -2.0, -4.15);
    pit.add(compass);
    var compNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.85),
      new THREE.MeshBasicMaterial({ color: 0xffd98a }));
    compNeedle.position.copy(compass.position);
    pit.add(compNeedle);
    var yoke = new THREE.Group();
    var column = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 2.2, 8), SD.mat.metal);
    column.rotation.x = 1.15;
    yoke.add(column);
    var wheel = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.15, 8, 24, Math.PI * 1.35),
      new THREE.MeshStandardMaterial({ color: 0x2c2118, roughness: 0.8 }));
    wheel.rotation.z = Math.PI * 0.82;
    wheel.position.set(0, 0.55, 0.55);
    yoke.add(wheel);
    yoke.position.set(0, -2.5, -3.1);
    pit.add(yoke);
    var quad = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.7, 2.6), panelMat);
    quad.position.set(-3.1, -2.9, -2.6);
    pit.add(quad);
    var lever = new THREE.Group();
    var leverArm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.9, 7), SD.mat.metal);
    leverArm.position.y = 0.95;
    lever.add(leverArm);
    var knob = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xc46a34, roughness: 0.5 }));
    knob.position.y = 1.95;
    lever.add(knob);
    lever.position.set(-3.1, -2.6, -2.6);
    pit.add(lever);
    [-1, 1].forEach(function (side) {
      var sill = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5, 6.5),
        new THREE.MeshStandardMaterial({ color: 0x3d4a4a, roughness: 0.85 }));
      sill.position.set(side * 3.85, -2.3, -2.2);
      pit.add(sill);
      var pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.6, 0.32), SD.mat.planeTeal);
      pillar.position.set(side * 3.7, 1.6, -4.5);
      pillar.rotation.z = side * 0.24;
      pit.add(pillar);
    });
    var header = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.4, 0.4), SD.mat.planeTeal);
    header.position.set(0, 3.75, -4.5);
    pit.add(header);
    /* turboprop nose + spinner hint below the panel */
    var nose = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 2.2, 6.5, 20), SD.mat.planeTeal);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, -2.6, -8.2);
    pit.add(nose);
    var noseStripe = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.16, 8, 22), SD.mat.planeAccent);
    noseStripe.position.set(0, -2.6, -11.2);
    pit.add(noseStripe);

    pit.userData = { gauges: gauges, lever: lever, yoke: yoke, attBar: attBar, compNeedle: compNeedle };
    pit.update = function (st) {
      function set(name, frac) {
        var f = Math.max(0, Math.min(1, frac));
        gauges[name].rotation.z = (135 - 270 * f) * Math.PI / 180;
      }
      set('speed', st.speed / 200);
      set('alt', (st.alt / 100) / 40);
      set('fuel', st.fuel / 100);
      set('thr', st.throttle);
      set('hull', st.hull / 100);
      set('rpm', 0.25 + st.throttle * 0.7);
      set('att', 0.5);
      attBar.rotation.z = -st.bank * 0.9;
      attBar.position.y = -0.35 + st.pitch * 0.8;
      compNeedle.rotation.y = -st.heading;
      lever.rotation.x = 0.55 - st.throttle * 1.05;
      yoke.rotation.z = -st.bank * 0.85;
      yoke.position.z = -3.1 + st.pitch * 0.55;
    };
    return pit;
  };
})();

/* Sable Dawn — the mail plane "Kestrel" and its lit cockpit.
   Lathe fuselage with panel-line skin, tapered wings, spinning prop
   with blur disc, nav strobes; cockpit with numbered gauges, labels,
   throttle quadrant and compass ball. */
(function () {
  'use strict';
  var SD = window.SD;

  function wingGeo(span, chordRoot, chordTip, thick) {
    var shape = new THREE.Shape();
    shape.moveTo(0, -chordRoot / 2);
    shape.lineTo(span, -chordTip / 2 + 0.7);
    shape.lineTo(span, chordTip / 2 + 0.7);
    shape.lineTo(0, chordRoot / 2);
    shape.closePath();
    var geo = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.3, bevelSegments: 1 });
    geo.rotateX(Math.PI / 2);
    return geo;
  }

  SD.buildAircraft = function () {
    var plane = new THREE.Group();
    var body = new THREE.Group();
    plane.add(body);

    /* fuselage: lathe profile, nose toward -Z */
    var profile = [
      [0.02, -11.5], [1.15, -11.2], [1.95, -10.2], [2.35, -8.2], [2.5, -5.5],
      [2.55, -2.5], [2.45, 0.5], [2.2, 3.5], [1.8, 6.5], [1.25, 9.5],
      [0.72, 12.2], [0.3, 14.2], [0.05, 15.2]
    ].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    var fus = new THREE.Mesh(new THREE.LatheGeometry(profile, 26), SD.mat.planeSkin);
    fus.rotation.x = Math.PI / 2;
    fus.castShadow = true;
    body.add(fus);

    /* engine cowling + intake */
    var cowl = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.4, 2.6, 20), SD.mat.planeAccent);
    cowl.rotation.x = Math.PI / 2;
    cowl.position.z = -10.6;
    cowl.castShadow = true;
    body.add(cowl);
    var intake = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.5, 14),
      new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.9 }));
    intake.rotation.x = Math.PI / 2;
    intake.position.set(0, -0.9, -11.9);
    body.add(intake);
    [-1, 1].forEach(function (side) {
      var exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 3.4, 8),
        new THREE.MeshStandardMaterial({ color: 0x4a423c, roughness: 0.55, metalness: 0.7 }));
      exhaust.rotation.x = Math.PI / 2 - 0.16;
      exhaust.position.set(side * 2.15, -1.25, -8.6);
      body.add(exhaust);
    });

    /* canopy glass + frames */
    var canopy = new THREE.Mesh(new THREE.SphereGeometry(2.05, 22, 16),
      new THREE.MeshStandardMaterial({
        color: 0x9fc4d4, roughness: 0.06, metalness: 0.55,
        transparent: true, opacity: 0.62, emissive: 0x2a3d46, emissiveIntensity: 0.35
      }));
    canopy.scale.set(0.92, 0.78, 1.85);
    canopy.position.set(0, 1.85, -3.4);
    body.add(canopy);
    var frameMat = SD.mat.planeTeal;
    [-5.9, -3.4, -0.9].forEach(function (z) {
      var hoop = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.13, 6, 20, Math.PI), frameMat);
      hoop.position.set(0, 1.72, z);
      body.add(hoop);
    });
    var spine = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 5.4), frameMat);
    spine.position.set(0, 3.42, -3.4);
    body.add(spine);
    /* pilot silhouette */
    var pilot = new THREE.Group();
    var torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.95, 1.1, 4, 10),
      new THREE.MeshStandardMaterial({ color: 0x5c4a34, roughness: 0.95 }));
    torso.position.y = 0.4;
    pilot.add(torso);
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.78, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xc79a76, roughness: 0.75 }));
    head.position.y = 1.95;
    pilot.add(head);
    var cap = new THREE.Mesh(new THREE.SphereGeometry(0.84, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.9 }));
    cap.position.y = 2.05;
    pilot.add(cap);
    var scarf = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.3, 8, 14),
      new THREE.MeshStandardMaterial({ color: 0xb5563c, roughness: 0.95 }));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.42;
    pilot.add(scarf);
    pilot.position.set(0, 1.15, -2.6);
    body.add(pilot);

    /* main wing (low-mid) + aileron hints + struts */
    [-1, 1].forEach(function (side) {
      var wing = new THREE.Mesh(wingGeo(15.5, 5.6, 3.4, 0.5), SD.mat.planeSkin);
      wing.scale.x = side;
      wing.position.set(side * 1.4, -0.55, -3.6);
      wing.rotation.z = side * 0.045;
      wing.castShadow = true;
      body.add(wing);
      var tip = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 3.2), SD.mat.planeAccent);
      tip.position.set(side * 16.6, 0.18, -2.9);
      body.add(tip);
      var strut = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 8.6, 6), SD.mat.metal);
      strut.position.set(side * 5.4, -1.7, -3.4);
      strut.rotation.z = side * 1.18;
      body.add(strut);
      /* nav light */
      var nav = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6),
        new THREE.MeshStandardMaterial({
          color: 0x221111, emissive: side < 0 ? 0xff2a22 : 0x22ff66, emissiveIntensity: 2.2
        }));
      nav.position.set(side * 17.2, 0.2, -2.9);
      body.add(nav);
    });

    /* tail */
    [-1, 1].forEach(function (side) {
      var stab = new THREE.Mesh(wingGeo(6.4, 3.4, 2.2, 0.34), SD.mat.planeSkin);
      stab.scale.x = side;
      stab.position.set(side * 0.5, 0.85, 13.2);
      stab.castShadow = true;
      body.add(stab);
    });
    var finShape = new THREE.Shape();
    finShape.moveTo(0, 0); finShape.lineTo(4.6, 0.4); finShape.lineTo(3.9, 5.6);
    finShape.quadraticCurveTo(2.2, 6.6, 0.7, 5.4); finShape.lineTo(0, 0);
    var fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, { depth: 0.42, bevelEnabled: false }), SD.mat.planeAccent);
    fin.rotation.y = Math.PI / 2;
    fin.position.set(0.21, 0.7, 10.4);
    fin.castShadow = true;
    body.add(fin);
    var beacon = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x331111, emissive: 0xff3322, emissiveIntensity: 2.6 }));
    beacon.position.set(0, 7.1, 13.4);
    body.add(beacon);
    var strobe = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffffff, emissiveIntensity: 0 }));
    strobe.position.set(0, 1.1, 15.1);
    body.add(strobe);

    /* landing gear */
    var gear = new THREE.Group();
    [-1, 1].forEach(function (side) {
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 4.6, 7), SD.mat.metal);
      leg.position.set(side * 3.1, -3.6, -4.6);
      leg.rotation.z = side * 0.32;
      gear.add(leg);
      var wheel = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.95, 18), SD.mat.tyre);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 3.9, -5.9, -4.6);
      wheel.castShadow = true;
      gear.add(wheel);
      var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.02, 12), SD.mat.metal);
      hub.rotation.z = Math.PI / 2;
      hub.position.copy(wheel.position);
      gear.add(hub);
      var spat = new THREE.Mesh(new THREE.SphereGeometry(1.75, 12, 9), SD.mat.planeTeal);
      spat.scale.set(0.42, 0.92, 1.35);
      spat.position.set(side * 3.9, -5.55, -4.6);
      gear.add(spat);
    });
    var tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 12), SD.mat.tyre);
    tailWheel.rotation.z = Math.PI / 2;
    tailWheel.position.set(0, -1.5, 13.8);
    gear.add(tailWheel);
    body.add(gear);

    /* propeller + blur disc + spinner */
    var prop = new THREE.Group();
    [-0, Math.PI / 2].forEach(function (a) {
      var blade = new THREE.Mesh(new THREE.BoxGeometry(0.85, 11.6, 0.24),
        new THREE.MeshStandardMaterial({ color: 0x3a2c1e, roughness: 0.55 }));
      blade.rotation.z = a;
      blade.rotation.y = 0.32;
      prop.add(blade);
      [-1, 1].forEach(function (s) {
        var tipM = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.5, 0.26),
          new THREE.MeshStandardMaterial({ color: 0xd8b25e, roughness: 0.5 }));
        tipM.position.set(Math.sin(a) * s * 5.1, Math.cos(a) * s * 5.1, 0);
        tipM.rotation.z = a;
        prop.add(tipM);
      });
    });
    prop.position.set(0, 0, -12.35);
    body.add(prop);
    var disc = new THREE.Mesh(new THREE.CircleGeometry(5.9, 36),
      new THREE.MeshBasicMaterial({ color: 0x2c2c2c, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    disc.position.set(0, 0, -12.5);
    body.add(disc);
    var spinner = new THREE.Mesh(new THREE.ConeGeometry(1.05, 2.6, 16), SD.mat.planeAccent);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.set(0, 0, -13.1);
    body.add(spinner);

    /* mail sacks in the rear window + antenna wire */
    var sack = new THREE.Mesh(new THREE.SphereGeometry(1.35, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x9a8461, roughness: 1 }));
    sack.scale.set(1, 0.85, 1.2);
    sack.position.set(0, 0.9, 1.8);
    body.add(sack);
    var wirePts = [new THREE.Vector3(0, 3.5, -3.4), new THREE.Vector3(0, 6.9, 13.2)];
    body.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(wirePts),
      new THREE.LineBasicMaterial({ color: 0x1e2428, transparent: true, opacity: 0.8 })));

    plane.userData = {
      body: body, prop: prop, disc: disc, beacon: beacon, strobe: strobe, pilot: pilot
    };
    plane.update = function (t, dt, throttle, steer) {
      prop.rotation.z -= dt * (6 + throttle * 64);
      disc.material.opacity = 0.05 + throttle * 0.17;
      prop.visible = throttle < 0.55;
      beacon.material.emissiveIntensity = (Math.sin(t * 5.2) > 0.55) ? 3.4 : 0.25;
      strobe.material.emissiveIntensity = (t % 1.15) < 0.06 ? 6 : 0;
      pilot.rotation.y = steer * -0.35;
      pilot.position.y = 1.15 + Math.sin(t * 1.7) * 0.045;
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
    /* panel screws */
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
      var face = new THREE.Mesh(new THREE.CircleGeometry(0.78, 28),
        new THREE.MeshStandardMaterial({
          map: gaugeTexture(d[1], d[2], d[3]), roughness: 0.4,
          emissive: 0xffffff, emissiveMap: gaugeTexture(d[1], d[2], d[3]), emissiveIntensity: 0.34
        }));
      holder.add(face);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.79, 0.09, 8, 28), SD.mat.metal);
      holder.add(rim);
      var needle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.66, 0.04),
        new THREE.MeshBasicMaterial({ color: 0xffd98a }));
      needle.geometry.translate(0, 0.26, 0);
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
    /* attitude ball overlay */
    var attBall = new THREE.Mesh(new THREE.CircleGeometry(0.52, 24),
      new THREE.MeshStandardMaterial({ color: 0x4d7ca8, emissive: 0x2c4a66, emissiveIntensity: 0.5 }));
    attBall.position.set(0.85, -0.35, -4.24);
    pit.add(attBall);
    var attBar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.09, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xffd98a }));
    attBar.position.set(0.85, -0.35, -4.2);
    pit.add(attBar);
    /* compass ball */
    var compass = new THREE.Mesh(new THREE.SphereGeometry(0.52, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0x1d262c, roughness: 0.25, metalness: 0.3, emissive: 0x11181c, emissiveIntensity: 0.6 }));
    compass.position.set(3.35, -2.0, -4.15);
    pit.add(compass);
    var compNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.85),
      new THREE.MeshBasicMaterial({ color: 0xffd98a }));
    compNeedle.position.copy(compass.position);
    pit.add(compNeedle);
    /* yoke */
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
    /* throttle quadrant */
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
    /* side sills + windshield frame */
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
    /* nose hint below the panel */
    var nose = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.3, 6.5, 16), SD.mat.planeAccent);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, -2.5, -8.2);
    pit.add(nose);

    pit.userData = { gauges: gauges, lever: lever, yoke: yoke, attBar: attBar, compNeedle: compNeedle };
    pit.update = function (st) {
      function set(name, frac) {
        gauges[name].rotation.z = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5 - Math.PI / 2 + Math.PI;
        gauges[name].rotation.z = -(Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5) + Math.PI / 2;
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

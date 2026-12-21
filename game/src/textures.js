/* Sable Dawn — procedural canvas textures.
   Every surface gets a painted canvas map (no flat colours), a Sobel
   normal map derived from it, and a shared roughness variation map.
   Seeded RNG so the island looks identical on every load. */
(function () {
  'use strict';
  var SD = window.SD = window.SD || {};

  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  SD.rng = rng;

  function canvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function toTex(c, srgb) {
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb !== false && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /* Sobel height->normal, wrap-aware so tiles stay seamless. */
  function normalFrom(src, strength) {
    var w = src.width, h = src.height;
    var sctx = src.getContext('2d');
    var img = sctx.getImageData(0, 0, w, h).data;
    var lum = new Float32Array(w * h);
    for (var i = 0; i < w * h; i++) {
      lum[i] = (img[i * 4] * 0.299 + img[i * 4 + 1] * 0.587 + img[i * 4 + 2] * 0.114) / 255;
    }
    var out = canvas(w, h);
    var octx = out.getContext('2d');
    var oimg = octx.createImageData(w, h);
    function L(x, y) { return lum[((y + h) % h) * w + ((x + w) % w)]; }
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var dx = (L(x + 1, y) - L(x - 1, y)) * strength;
        var dy = (L(x, y + 1) - L(x, y - 1)) * strength;
        var inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        var o = (y * w + x) * 4;
        oimg.data[o] = (-dx * inv * 0.5 + 0.5) * 255;
        oimg.data[o + 1] = (-dy * inv * 0.5 + 0.5) * 255;
        oimg.data[o + 2] = inv * 255;
        oimg.data[o + 3] = 255;
      }
    }
    octx.putImageData(oimg, 0, 0);
    return toTex(out, false);
  }

  function speckle(ctx, r, w, h, n, colors, aMin, aMax, sMin, sMax) {
    for (var i = 0; i < n; i++) {
      ctx.globalAlpha = aMin + r() * (aMax - aMin);
      ctx.fillStyle = colors[(r() * colors.length) | 0];
      var s = sMin + r() * (sMax - sMin);
      ctx.beginPath();
      ctx.ellipse(r() * w, r() * h, s, s * (0.4 + r() * 0.8), r() * 3.2, 0, 6.3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function blotch(ctx, r, w, h, n, colors, alpha, rMin, rMax) {
    for (var i = 0; i < n; i++) {
      var x = r() * w, y = r() * h, rad = rMin + r() * (rMax - rMin);
      var g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      var col = colors[(r() * colors.length) | 0];
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = alpha * (0.5 + r() * 0.5);
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    ctx.globalAlpha = 1;
  }

  /* ---- individual surfaces ---- */

  function groundDetail() {
    var r = rng(7101), c = canvas(512, 512), x = c.getContext('2d');
    x.fillStyle = '#c9c9b8'; x.fillRect(0, 0, 512, 512);
    blotch(x, r, 512, 512, 90, ['#a8b184', '#c2c69a', '#98a878', '#d0c8ac', '#b5b294'], 0.5, 30, 130);
    speckle(x, r, 512, 512, 5200, ['#7d9159', '#9db178', '#c3cb9c', '#8f8a72', '#b5b09a'], 0.25, 0.8, 1, 4);
    speckle(x, r, 512, 512, 700, ['#4c4a40', '#b5b09a'], 0.3, 0.7, 0.6, 2);
    return c;
  }

  function plaster(base, stain) {
    var r = rng(base.length * 131 + 17), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = base; x.fillRect(0, 0, 256, 256);
    blotch(x, r, 256, 256, 40, [stain, '#ffffff', '#cbbfa8'], 0.16, 20, 90);
    speckle(x, r, 256, 256, 1800, ['#00000022', '#ffffff33', stain], 0.1, 0.4, 0.5, 2);
    for (var i = 0; i < 26; i++) { /* rain streaks */
      x.globalAlpha = 0.05 + r() * 0.09;
      x.fillStyle = '#5a5148';
      x.fillRect(r() * 256, r() * 120, 1 + r() * 2, 40 + r() * 120);
    }
    x.globalAlpha = 1;
    return c;
  }

  function roofTiles(base, seed) {
    base = base || [146, 80, 58];
    var r = rng(seed || 4242), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = 'rgb(' + (base[0] * 0.55 | 0) + ',' + (base[1] * 0.55 | 0) + ',' + (base[2] * 0.55 | 0) + ')';
    x.fillRect(0, 0, 256, 256);
    var rowH = 32, colW = 32;
    for (var row = 0; row < 8; row++) {
      for (var col = -1; col < 9; col++) {
        var off = (row % 2) * colW / 2;
        var tone = 0.82 + r() * 0.4;
        x.fillStyle = 'rgb(' + (base[0] * tone | 0) + ',' + (base[1] * tone | 0) + ',' + (base[2] * tone | 0) + ')';
        x.beginPath();
        x.roundRect(col * colW + off + 1, row * rowH + 1, colW - 2, rowH + 8, 7);
        x.fill();
        x.fillStyle = 'rgba(255,220,190,0.20)';
        x.fillRect(col * colW + off + 4, row * rowH + 3, colW - 10, 4);
        x.fillStyle = 'rgba(30,14,8,0.45)';
        x.fillRect(col * colW + off + 1, row * rowH + rowH - 3, colW - 2, 5);
      }
    }
    speckle(x, r, 256, 256, 500, ['#5d6b3f', '#3f4c2c', '#2e2118'], 0.15, 0.5, 1, 5);
    return c;
  }

  function brick() {
    var r = rng(991), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#b8a894'; x.fillRect(0, 0, 256, 256);
    var bh = 21, bw = 62;
    for (var row = 0; row < 13; row++) {
      for (var col = -1; col < 6; col++) {
        var off = (row % 2) * bw / 2, tone = 0.8 + r() * 0.45;
        x.fillStyle = 'rgb(' + (150 * tone | 0) + ',' + (84 * tone | 0) + ',' + (64 * tone | 0) + ')';
        x.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
        x.fillStyle = 'rgba(255,230,205,0.16)';
        x.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, 3);
      }
    }
    speckle(x, r, 256, 256, 900, ['#4a3428', '#d8c8ae'], 0.12, 0.4, 0.5, 2.5);
    return c;
  }

  function stone() {
    var r = rng(31337), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#6e6a62'; x.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 46; i++) {
      var tone = 0.75 + r() * 0.55;
      x.fillStyle = 'rgb(' + (118 * tone | 0) + ',' + (112 * tone | 0) + ',' + (100 * tone | 0) + ')';
      x.beginPath();
      x.roundRect(r() * 230, r() * 230, 26 + r() * 46, 18 + r() * 30, 8);
      x.fill();
    }
    speckle(x, r, 256, 256, 1600, ['#3d3a34', '#9a958a', '#5d6b48'], 0.15, 0.5, 0.5, 3);
    return c;
  }

  function asphalt() {
    var r = rng(60606), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#3c3f42'; x.fillRect(0, 0, 256, 256);
    blotch(x, r, 256, 256, 36, ['#2e3134', '#4a4e52', '#55534a'], 0.4, 24, 100);
    speckle(x, r, 256, 256, 4200, ['#222528', '#5c6064', '#767a7c'], 0.2, 0.7, 0.5, 1.8);
    x.strokeStyle = 'rgba(18,19,20,0.55)';
    for (var i = 0; i < 9; i++) {
      x.lineWidth = 0.8 + r();
      x.beginPath();
      var px = r() * 256, py = r() * 256;
      x.moveTo(px, py);
      for (var s = 0; s < 6; s++) { px += (r() - 0.5) * 46; py += (r() - 0.5) * 46; x.lineTo(px, py); }
      x.stroke();
    }
    return c;
  }

  function runwayStrip() {
    var r = rng(777), c = canvas(256, 1024), x = c.getContext('2d');
    x.fillStyle = '#3a3d40'; x.fillRect(0, 0, 256, 1024);
    blotch(x, r, 256, 1024, 70, ['#2c2f32', '#484c50', '#514e44'], 0.4, 30, 130);
    speckle(x, r, 256, 1024, 9000, ['#222528', '#5c6064', '#7a7e80'], 0.2, 0.65, 0.5, 1.8);
    x.fillStyle = 'rgba(235,232,220,0.88)';
    x.fillRect(10, 0, 5, 1024); x.fillRect(241, 0, 5, 1024);
    for (var i = 0; i < 8; i++) x.fillRect(122, i * 128 + 18, 12, 72);
    for (var j = 0; j < 6; j++) { x.fillRect(34 + j * 34, 26, 18, 92); x.fillRect(34 + j * 34, 906, 18, 92); }
    speckle(x, r, 256, 1024, 1500, ['#3a3d40', '#2c2f32'], 0.25, 0.7, 1, 5); /* worn paint */
    return c;
  }

  function wood() {
    var r = rng(2024), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#7d5c3e'; x.fillRect(0, 0, 256, 256);
    for (var p = 0; p < 4; p++) {
      var tone = 0.85 + r() * 0.3;
      x.fillStyle = 'rgb(' + (133 * tone | 0) + ',' + (97 * tone | 0) + ',' + (64 * tone | 0) + ')';
      x.fillRect(0, p * 64, 256, 62);
      for (var i = 0; i < 22; i++) {
        x.strokeStyle = 'rgba(70,45,24,' + (0.12 + r() * 0.25) + ')';
        x.lineWidth = 0.7 + r() * 1.6;
        x.beginPath();
        var yy = p * 64 + r() * 62;
        x.moveTo(0, yy);
        x.bezierCurveTo(80, yy + (r() - 0.5) * 7, 170, yy + (r() - 0.5) * 7, 256, yy);
        x.stroke();
      }
      x.fillStyle = 'rgba(30,18,8,0.8)';
      x.fillRect(0, p * 64 + 62, 256, 2);
    }
    return c;
  }

  function foliage() {
    var r = rng(5150), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#39543a'; x.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 900; i++) {
      var tone = 0.6 + r() * 0.9;
      x.fillStyle = 'rgb(' + (58 * tone | 0) + ',' + (96 * tone | 0) + ',' + (56 * tone | 0) + ')';
      x.globalAlpha = 0.5 + r() * 0.5;
      x.beginPath();
      x.ellipse(r() * 256, r() * 256, 3 + r() * 8, 2 + r() * 5, r() * 3.2, 0, 6.3);
      x.fill();
    }
    x.globalAlpha = 1;
    speckle(x, r, 256, 256, 260, ['#c8d492', '#8fae62'], 0.2, 0.6, 0.6, 2.2);
    return c;
  }

  /* ---- forest surfaces (v3 rework) ---- */

  function bark() {
    var r = rng(60221), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#4a3a2c'; x.fillRect(0, 0, 256, 256);
    /* long vertical bark plates with deep fissures between them */
    for (var p = 0; p < 26; p++) {
      var px = r() * 256, pw = 7 + r() * 15, tone = 0.72 + r() * 0.62;
      x.fillStyle = 'rgb(' + (104 * tone | 0) + ',' + (82 * tone | 0) + ',' + (60 * tone | 0) + ')';
      x.beginPath();
      x.moveTo(px, -8);
      x.bezierCurveTo(px + (r() - 0.5) * 14, 80, px + pw + (r() - 0.5) * 14, 170, px + pw * 0.6, 264);
      x.lineTo(px - pw * 0.4, 264);
      x.bezierCurveTo(px - pw + (r() - 0.5) * 12, 170, px - (r() - 0.5) * 12, 80, px, -8);
      x.fill();
      x.strokeStyle = 'rgba(24,16,10,0.75)';
      x.lineWidth = 1.6 + r() * 2.2;
      x.beginPath();
      x.moveTo(px - pw * 0.5, -6);
      x.bezierCurveTo(px - pw * 0.5 + (r() - 0.5) * 12, 90, px - pw * 0.4 + (r() - 0.5) * 12, 180, px - pw * 0.5, 262);
      x.stroke();
      x.strokeStyle = 'rgba(214,186,150,0.28)';
      x.lineWidth = 1 + r() * 1.6;
      x.beginPath();
      x.moveTo(px + pw * 0.18, 0);
      x.bezierCurveTo(px + pw * 0.18 + (r() - 0.5) * 9, 90, px + pw * 0.1 + (r() - 0.5) * 9, 180, px + pw * 0.16, 256);
      x.stroke();
    }
    /* knots + horizontal checks */
    for (var k = 0; k < 14; k++) {
      var kx = r() * 256, ky = r() * 256;
      x.fillStyle = 'rgba(30,20,12,0.85)';
      x.beginPath(); x.ellipse(kx, ky, 2.4 + r() * 3.4, 3.6 + r() * 5, 0, 0, 6.3); x.fill();
      x.strokeStyle = 'rgba(150,118,84,0.5)'; x.lineWidth = 1.4;
      x.beginPath(); x.ellipse(kx, ky, 5 + r() * 4, 8 + r() * 6, 0, 0, 6.3); x.stroke();
    }
    for (var h = 0; h < 70; h++) {
      x.strokeStyle = 'rgba(28,19,12,' + (0.25 + r() * 0.4) + ')';
      x.lineWidth = 0.8 + r() * 1.4;
      var hx = r() * 256, hy = r() * 256;
      x.beginPath(); x.moveTo(hx, hy); x.lineTo(hx + 6 + r() * 18, hy + (r() - 0.5) * 5); x.stroke();
    }
    speckle(x, r, 256, 256, 700, ['#5d6b3f', '#42502e', '#7d8a52'], 0.10, 0.4, 0.8, 3.4); /* moss */
    speckle(x, r, 256, 256, 900, ['#2c2016', '#a8895f'], 0.15, 0.45, 0.5, 2);
    return c;
  }

  function pineNeedles() {
    var r = rng(71717), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#22371f'; x.fillRect(0, 0, 256, 256);
    blotch(x, r, 256, 256, 46, ['#16260f', '#2e4a26', '#3c5a2e'], 0.55, 24, 90);
    /* thousands of short needle strokes, drooping downward */
    for (var i = 0; i < 5200; i++) {
      var nx = r() * 256, ny = r() * 256, len = 7 + r() * 15;
      var ang = Math.PI / 2 + (r() - 0.5) * 1.5;
      var tone = 0.55 + r() * 1.05;
      x.strokeStyle = 'rgba(' + (44 * tone | 0) + ',' + (84 * tone | 0) + ',' + (42 * tone | 0) + ',' + (0.55 + r() * 0.45) + ')';
      x.lineWidth = 0.9 + r() * 1.1;
      x.beginPath();
      x.moveTo(nx, ny);
      x.quadraticCurveTo(nx + Math.cos(ang) * len * 0.6, ny + Math.sin(ang) * len * 0.6,
        nx + Math.cos(ang) * len, ny + Math.sin(ang) * len + len * 0.22);
      x.stroke();
    }
    /* sunlit needle tips */
    for (var t = 0; t < 900; t++) {
      var tx = r() * 256, ty = r() * 256;
      x.strokeStyle = 'rgba(168,196,110,' + (0.25 + r() * 0.5) + ')';
      x.lineWidth = 0.8 + r();
      x.beginPath(); x.moveTo(tx, ty); x.lineTo(tx + (r() - 0.5) * 8, ty + 5 + r() * 8); x.stroke();
    }
    /* brown twig bits showing through */
    for (var b = 0; b < 130; b++) {
      x.strokeStyle = 'rgba(96,66,40,' + (0.35 + r() * 0.45) + ')';
      x.lineWidth = 1 + r() * 1.8;
      var bx = r() * 256, by = r() * 256;
      x.beginPath(); x.moveTo(bx, by); x.lineTo(bx + (r() - 0.5) * 26, by + 8 + r() * 20); x.stroke();
    }
    return c;
  }

  function broadleaf() {
    var r = rng(83838), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#2c4526'; x.fillRect(0, 0, 256, 256);
    blotch(x, r, 256, 256, 40, ['#1e3319', '#3a5c2e', '#476b34'], 0.55, 26, 95);
    /* clustered individual leaves with a centre vein */
    for (var i = 0; i < 1500; i++) {
      var lx = r() * 256, ly = r() * 256, s = 3.4 + r() * 7.5, rot = r() * 3.2;
      var tone = 0.55 + r() * 1.0;
      x.save();
      x.translate(lx, ly); x.rotate(rot);
      x.fillStyle = 'rgba(' + (62 * tone | 0) + ',' + (110 * tone | 0) + ',' + (52 * tone | 0) + ',' + (0.7 + r() * 0.3) + ')';
      x.beginPath();
      x.moveTo(0, -s);
      x.quadraticCurveTo(s * 0.62, -s * 0.25, 0, s);
      x.quadraticCurveTo(-s * 0.62, -s * 0.25, 0, -s);
      x.fill();
      x.strokeStyle = 'rgba(20,34,16,0.45)';
      x.lineWidth = 0.7;
      x.beginPath(); x.moveTo(0, -s * 0.9); x.lineTo(0, s * 0.9); x.stroke();
      x.restore();
    }
    /* warm sun flecks + a few yellowing leaves */
    speckle(x, r, 256, 256, 420, ['#c9d68a', '#a9bd6c'], 0.18, 0.5, 0.7, 2.4);
    speckle(x, r, 256, 256, 90, ['#c2a24e', '#a87f38'], 0.25, 0.55, 1, 3);
    return c;
  }

  function palmFrond() {
    var r = rng(94949), c = canvas(256, 128), x = c.getContext('2d');
    x.clearRect(0, 0, 256, 128);
    /* central rib running left (base) to right (tip) */
    x.strokeStyle = 'rgba(92,84,44,0.95)';
    x.lineWidth = 5;
    x.beginPath(); x.moveTo(0, 64); x.quadraticCurveTo(128, 56, 256, 66); x.stroke();
    /* leaflets angled toward the tip, longest mid-frond */
    for (var i = 0; i < 120; i++) {
      var t = i / 120;
      var bx = 6 + t * 244, by = 64 - Math.sin(t * Math.PI) * 7 + t * 4;
      var len = (14 + Math.sin(Math.min(t * 1.25, 1) * Math.PI) * 46) * (0.82 + r() * 0.36);
      for (var side = -1; side <= 1; side += 2) {
        var tone = 0.6 + r() * 0.85;
        x.strokeStyle = 'rgba(' + (52 * tone | 0) + ',' + (104 * tone | 0) + ',' + (48 * tone | 0) + ',' + (0.82 + r() * 0.18) + ')';
        x.lineWidth = 2.2 + r() * 2.0;
        x.beginPath();
        x.moveTo(bx, by);
        x.quadraticCurveTo(bx + len * 0.42, by + side * len * 0.55,
          bx + len * 0.62, by + side * len * (0.92 + r() * 0.2));
        x.stroke();
      }
    }
    /* dry brown leaflets near the base */
    for (var d = 0; d < 26; d++) {
      var dx = r() * 60, dlen = 16 + r() * 30, dside = r() < 0.5 ? -1 : 1;
      x.strokeStyle = 'rgba(150,112,58,' + (0.5 + r() * 0.4) + ')';
      x.lineWidth = 1.6 + r() * 1.6;
      x.beginPath(); x.moveTo(dx, 64);
      x.quadraticCurveTo(dx + dlen * 0.4, 64 + dside * dlen * 0.6, dx + dlen * 0.55, 64 + dside * dlen);
      x.stroke();
    }
    return c;
  }

  function fieldCrop() {
    var r = rng(8888), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#7d8f4c'; x.fillRect(0, 0, 256, 256);
    for (var row = 0; row < 16; row++) {
      x.fillStyle = row % 2 ? 'rgba(60,78,34,0.55)' : 'rgba(168,178,96,0.4)';
      x.fillRect(0, row * 16, 256, 8);
    }
    speckle(x, r, 256, 256, 2400, ['#4d6330', '#a8b060', '#c2b878'], 0.25, 0.7, 0.6, 2.4);
    return c;
  }

  function foamBand() {
    var r = rng(1212), c = canvas(256, 64), x = c.getContext('2d');
    x.clearRect(0, 0, 256, 64);
    for (var i = 0; i < 420; i++) {
      var y = Math.pow(r(), 1.6) * 60;
      x.globalAlpha = (1 - y / 64) * (0.25 + r() * 0.65);
      x.fillStyle = '#f4fbfc';
      x.beginPath();
      x.ellipse(r() * 256, y, 2 + r() * 9, 1 + r() * 3, 0, 0, 6.3);
      x.fill();
    }
    x.globalAlpha = 1;
    return c;
  }

  function cloudPuff() {
    /* many small, faint, wide-spread puffs: a soft layered cloud,
       not one opaque white blob with a hard silhouette */
    var r = rng(3434), c = canvas(256, 128), x = c.getContext('2d');
    x.clearRect(0, 0, 256, 128);
    for (var i = 0; i < 90; i++) {
      var px = 16 + r() * 224;
      /* denser near the middle, thinning toward the edges */
      var edge = 1 - Math.abs(px - 128) / 128;
      var py = 58 + (r() - 0.5) * 34 * (0.4 + edge);
      var rad = 9 + r() * 24;
      var a = 0.10 + 0.30 * edge * r();
      var g = x.createRadialGradient(px, py - rad * 0.3, 0, px, py, rad);
      g.addColorStop(0, 'rgba(255,252,248,' + a.toFixed(3) + ')');
      g.addColorStop(0.65, 'rgba(242,240,242,' + (a * 0.45).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(232,230,236,0)');
      x.fillStyle = g;
      x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
    for (var j = 0; j < 26; j++) { /* faint warm-grey belly */
      var bx = 30 + r() * 196, by = 76 + r() * 18, br = 10 + r() * 20;
      var bg = x.createRadialGradient(bx, by, 0, bx, by, br);
      bg.addColorStop(0, 'rgba(158,154,166,0.10)');
      bg.addColorStop(1, 'rgba(158,154,166,0)');
      x.fillStyle = bg;
      x.fillRect(bx - br, by - br, br * 2, br * 2);
    }
    return c;
  }

  function blobAO() {
    var c = canvas(128, 128), x = c.getContext('2d');
    var g = x.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, 'rgba(10,14,8,0.55)');
    g.addColorStop(0.65, 'rgba(10,14,8,0.28)');
    g.addColorStop(1, 'rgba(10,14,8,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return c;
  }

  function grassTuft() {
    var r = rng(606), c = canvas(128, 128), x = c.getContext('2d');
    x.clearRect(0, 0, 128, 128);
    for (var i = 0; i < 130; i++) {
      var bx = 14 + r() * 100, lean = (r() - 0.5) * 34, hh = 46 + r() * 72;
      var tone = 0.7 + r() * 0.7;
      x.strokeStyle = 'rgba(' + (74 * tone | 0) + ',' + (116 * tone | 0) + ',' + (58 * tone | 0) + ',0.95)';
      x.lineWidth = 1.6 + r() * 1.8;
      x.beginPath();
      x.moveTo(bx, 128);
      x.quadraticCurveTo(bx + lean * 0.4, 128 - hh * 0.6, bx + lean, 128 - hh);
      x.stroke();
    }
    return c;
  }

  function planeSkin(base, accent) {
    var r = rng(1717), c = canvas(512, 256), x = c.getContext('2d');
    x.fillStyle = base; x.fillRect(0, 0, 512, 256);
    blotch(x, r, 512, 256, 30, ['#ffffff', '#8b9296', accent], 0.10, 30, 110);
    x.fillStyle = accent;
    x.fillRect(0, 148, 512, 26);
    x.fillStyle = 'rgba(20,26,30,0.85)';
    for (var i = 0; i < 7; i++) {
      x.beginPath(); x.roundRect(96 + i * 46, 104, 30, 22, 8); x.fill();
    }
    x.strokeStyle = 'rgba(40,48,54,0.35)';
    x.lineWidth = 1;
    for (var p = 0; p < 9; p++) { x.beginPath(); x.moveTo(p * 64, 0); x.lineTo(p * 64, 256); x.stroke(); }
    x.beginPath(); x.moveTo(0, 84); x.lineTo(512, 84); x.stroke();
    x.beginPath(); x.moveTo(0, 196); x.lineTo(512, 196); x.stroke();
    for (var s = 0; s < 260; s++) {
      x.fillStyle = 'rgba(52,60,66,0.5)';
      x.fillRect((s % 9) * 64 + 3, (s * 37) % 256, 2, 2);
    }
    for (var o = 0; o < 22; o++) { /* oil / exhaust streaks */
      x.globalAlpha = 0.05 + r() * 0.12;
      x.fillStyle = '#2c2620';
      x.fillRect(r() * 512, 120 + r() * 90, 26 + r() * 80, 2 + r() * 4);
    }
    x.globalAlpha = 1;
    return c;
  }

  function roughnessVar() {
    var r = rng(909), c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, 256, 256);
    blotch(x, r, 256, 256, 60, ['#b9b9b9', '#f4f4f4', '#9a9a9a'], 0.5, 20, 90);
    speckle(x, r, 256, 256, 1600, ['#c4c4c4', '#ffffff'], 0.2, 0.6, 0.6, 3);
    return c;
  }

  function mat(mapCanvas, opts) {
    opts = opts || {};
    var m = new THREE.MeshStandardMaterial({
      map: toTex(mapCanvas),
      roughness: opts.roughness != null ? opts.roughness : 0.94,
      metalness: opts.metalness || 0,
      roughnessMap: SD.tex.rough,
      color: opts.color || 0xffffff
    });
    if (opts.normal !== 0) {
      m.normalMap = normalFrom(mapCanvas, opts.normal || 1.8);
      m.normalScale = new THREE.Vector2(0.7, 0.7);
    }
    if (opts.repeat) {
      m.map.repeat.set(opts.repeat[0], opts.repeat[1]);
      if (m.normalMap) m.normalMap.repeat.set(opts.repeat[0], opts.repeat[1]);
    }
    return m;
  }

  SD.buildTextures = function () {
    SD.tex = {};
    SD.tex.rough = toTex(roughnessVar(), false);
    var plasterTones = ['#e6dbc6', '#dfd2b8', '#e9e2d2', '#d9c8ae', '#e2d6c2', '#d5c3a4',
      '#ece4d4', '#decdb2', '#cfd4bd', '#c3cfd2', '#e3cfa8', '#dcc0b2'];
    SD.mat = {
      ground: mat(groundDetail(), { normal: 1.3, roughness: 1 }),
      roof: mat(roofTiles(), { normal: 3.0, roughness: 0.92 }),
      /* roof families: terracotta, slate, dark shingle, mossy clay, weathered red */
      roofs: [[146, 80, 58], [92, 102, 112], [96, 74, 56], [122, 104, 70], [134, 66, 50]]
        .map(function (b, i) { return mat(roofTiles(b, 4242 + i * 977), { normal: 3.0, roughness: 0.92 }); }),
      dirt: mat(asphalt(), { normal: 1.4, roughness: 1 }),
      brick: mat(brick(), { normal: 2.6, roughness: 0.95 }),
      stone: mat(stone(), { normal: 2.6, roughness: 1 }),
      asphalt: mat(asphalt(), { normal: 1.7, roughness: 0.97 }),
      runway: mat(runwayStrip(), { normal: 1.2, roughness: 0.95 }),
      wood: mat(wood(), { normal: 1.8, roughness: 0.9 }),
      foliage: mat(foliage(), { normal: 2.4, roughness: 1 }),
      bark: mat(bark(), { normal: 3.2, roughness: 1, repeat: [2, 2] }),
      pineFoliage: mat(pineNeedles(), { normal: 2.8, roughness: 1, repeat: [3, 2] }),
      broadFoliage: mat(broadleaf(), { normal: 2.6, roughness: 1, repeat: [2, 2] }),
      palmFrond: new THREE.MeshStandardMaterial({
        map: toTex(palmFrond()), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.95
      }),
      crop: mat(fieldCrop(), { normal: 1.4, roughness: 1 }),
      plaster: plasterTones.map(function (t) { return mat(plaster(t, '#b8a888'), { normal: 1.5, roughness: 0.96 }); }),
      glassLit: new THREE.MeshStandardMaterial({
        color: 0x3a2c18, emissive: 0xffa63e, emissiveIntensity: 1.5, roughness: 0.35
      }),
      glassDark: new THREE.MeshStandardMaterial({
        color: 0x22343e, roughness: 0.08, metalness: 0.65
      }),
      trim: new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.8 }),
      darkWood: new THREE.MeshStandardMaterial({ color: 0x4c3826, roughness: 0.9 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x8b9296, roughness: 0.42, metalness: 0.8 }),
      planeSkin: mat(planeSkin('#d8d5cc', '#b5563c'), { normal: 0.9, roughness: 0.42, metalness: 0.3 }),
      planeAccent: new THREE.MeshStandardMaterial({ color: 0x9c4a34, roughness: 0.45, metalness: 0.3 }),
      planeTeal: new THREE.MeshStandardMaterial({ color: 0x3d6b6b, roughness: 0.45, metalness: 0.3 }),
      tyre: new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.95 })
    };
    SD.mat.foliage.flatShading = false;
    SD.mat.dirt.color.setHex(0xb59a78); /* gravel tint over the asphalt grain */
    SD.tex.foam = toTex(foamBand());
    SD.tex.cloud = toTex(cloudPuff());
    SD.tex.blob = toTex(blobAO());
    SD.tex.grass = toTex(grassTuft());
    SD.tex.waterNormal = normalFrom(groundDetail(), 1.6);
  };
})();

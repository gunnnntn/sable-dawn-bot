# Sable Dawn — Blueprint (angka = angka kode, audit ±3%)

Ditulis 2026-12-24 (aturan blueprint wajib Gun) dari kode v12 yang berjalan;
perubahan desain memperbarui file ini dulu, baru kode. Audit: bandingkan
angka di bawah dengan konstanta di `game/src/world.js` / `main.js`.

## Konsep
Kurir udara fajar: terbangkan *Kestrel* (high-wing commuter PK-SBL),
tembus 6 ring emas rute surat pagi, lalu mendarat di strip mercusuar.
Misi antar (PACKAGE/PASSENGER/MEDICINE/CARGO) antar 6 lapangan.

## Dunia / map terukur
- Skala dunia `WORLD_SCALE = sqrt(20)` ≈ 4,472 (area 20x map v5).
- 11 kota: Sable City, Harbour Town, East Port, Beach Resort, Lakeview,
  Kestrel Vale, Westmere, Northwatch, Southgarden, Eastfield,
  Mountain Village (koordinat desain di `SD.TOWNS`).
- 6 lapangan (`SD.AIRFIELDS`): SBL 720×58 h7 · EFR 560×44 h96 ·
  KVS 320×30 h58 · WMS 300×28 h88 · NWS 280×28 h158 · SGS 300×28 h12.
  Sumbu landasan visual = sumbu tes mendarat = sumbu rute AI (satu axis).
- Jalan: ribbon lurus world-space lebar konstan (v9, standar lintasan
  kart), audit `__sable.audit().roads` — segmen basah harus 0.
- Penempatan: audit placements, `instancedInWater` harus 0; yang di air
  hanya disengaja (rumah panggung, mangrove, dermaga, perahu).
- Batas dunia radius 9.400 m ("TURN BACK"), langit-langit 1.180 m.
- Ring (`SD.RING_SPOTS`, y+22 sesudah map): Harbour Gate, Pine Shoulder,
  Massif Crown, North Ridge, East Peak, Lighthouse Turn.

## Mekanik + angka balance (`main.js`)
- Kecepatan target = 24 + throttle×126 + boost 34 − drag
  (gear 7, flap 5/langkah, rem B 22); overspeed >165 kt merusak hull.
- Stall 36 kt (−5/flap langkah, +5 salju). Ring: tembus <24 m lateral,
  bersih <10,5 m → 420 poin (biasa 260), combo ×N jendela 14 dtk.
- Bahan bakar: burn 0,40×(0,32+throttle×0,85+boost 1,5)/dtk;
  kesulitan FULL ×1,35, REALISTIC ×1,15, BEGINNER tak terbatas.
  Isi ulang di strip 14%/dtk saat kecepatan <6.
- Selesai: bonus = fuel×4 + hull×3. Tabrakan gedung 58 (cepat) / 34,
  hard impact 38. Misi: bayar 120 + jarak×rate (0,045–0,11),
  deadline (jarak/52 + 110)×faktor waktu tipe.
- Collision: grid rintangan sel 22 m seluruh area (v12); kamera tidak
  menembus atap/dek; terbang di bawah jembatan tetap legal.

## UI / HUD (detail kecil dirancang dulu)
- Satu bahasa ornamen: panel navy tembus `rgba(6,24,42,.48)`, garis
  emas `rgba(255,214,150,.28)`, aksen emas `#ffd98a`, teks `#f2ecdc`,
  label biru pucat `#bcd2e2`. Tanpa emoji sebagai ikon; label teks.
- HUD minimal kontekstual (misi, skor, alt/speed/ring, fuel/throttle,
  minimap); H = HUD penuh. Banner minor (setting) vs mayor (kejadian).
- Sentuh: semua tombol ≥44px, label teks, multi-touch, safe-area.
- Keadaan (v13): loading di kartu menu (tombol nonaktif sampai dunia
  jadi), error dalam gaya game + tombol reload (tanpa popup native),
  pause Enter/Esc + tombol sentuh PAUSE + auto-pause saat tab disembunyikan,
  setting (mute/HUD penuh/difficulty) persist di localStorage.
- Help harus jujur: setiap tombol yang ditulis benar-benar bekerja.

## Suara
Prosedural WebAudio konsisten: mesin sawtooth 54+throttle×88 Hz,
angin noise bandpass 700 Hz, chime ring 1180/1760 Hz (bersih) vs
880/1174 (biasa), nada ATC 1240 Hz. Suara karakter/ATC rekaman belum
diintegrasikan (menunggu kuota Colab) — jangan pasang placeholder.

## Performa terukur (jujur)
Headless SwiftShader BUKAN FPS perangkat: v12 tercatat 536 draw call,
2,36 jt segitiga. Adaptif: pixel-ratio HP maks 1,5, turun bertahap ke
0,85 bila frame >28 ms; shadow HP 1024. FPS HP asli BELUM terukur.

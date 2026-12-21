# Gun-unslop treat — Sable Dawn v11 touch + traffic (2026-12-22)

Scope: audit terbang/landing/traffic/kamera/touch di atas 8865fb0 (17/24).
Bounty sudah tutup ($0); ini penyempurnaan game milik Gun. Jalan lurus v9
tidak diubah (audit: 111 segmen, wetSamples 0, grade maks 71,6%).

## Temuan audit (headless, 0 error konsol)
- **Critical (HP):** touch hanya 9 tombol; boost/flaps/gear/map/restart
  keyboard-only. Crash di HP = buntu ("PRESS R", tidak ada tombol R).
  JOB hanya misi PACKAGE. Overlay hanya instruksi keyboard.
- **Bug:** tahan tombol toggle (C/F/G/H...) me-toggle 30x/detik (keydown
  auto-repeat tidak dijaga). Restart tidak mereset flaps/gear/autopilot
  (terbukti: gear tetap up + autopilot tetap on setelah R).
- **Traffic:** mobil rute memakai tinggi di tengah jalan, bukan di posisi
  lane-nya (melayang/tenggelam di lereng), dan tidak pitch mengikuti grade
  (jalan sampai 71,6%). Kereta juga tidak pitch. Pesawat AI berangkat
  menyamping dari tengah lapangan dan cruise bisa memotong puncak.
- **Kamera portrait:** sayap keluar layar di 360x640. Minimap cakram hijau
  (P3 audit lama). Altitude sempit wrap 2 baris.

## Perbaikan
- Touch 14 tombol berlabel teks (THR/BRK/BOOST/BANK/NOSE/CAM/JOB/FLAP/
  GEAR/MAP/RST), multi-touch per-pointer + pointer capture + state .on,
  safe-area insets, JOB siklus 4 tipe misi, banner crash sadar-touch
  ("TAP RST"), instruksi touch di overlay. Target min 42px, 0 overlap
  tombol/panel pada 360x640 (terukur).
- keydown repeat guard; restart mereset flaps/gear/autopilot/kamera/keys.
- Mobil: tinggi di lane sendiri (error melayang terukur 0,6 = lift desain
  untuk 37 mobil), pitch grade (maks teramati 13,7°). Kereta pitch track.
  Pesawat AI: clearance terrain saat cruise, heading berangkat/tiba
  sejajar sumbu runway lalu blend ke rute.
- Kamera chase/side portrait mundur proporsional aspect (maks 1,9x).
- Minimap/bigmap: terrain disampling dari heightfield asli (110x110,
  sekali), extent diperkecil agar pulau mengisi peta. Altitude HP ringkas
  "736 ft AGL".

## Playtest sesudah (headless swiftshader, ?shot=1&quality=low)
- Takeoff 131 kt airborne; bank yaw -81,7°/3 dtk; landing pendekatan
  landai: touchdown di strip (x+90 dari tengah, hull 100), brake berhenti,
  finished=true, skor 671; takeoff ulang airborne (trap tidak kembali).
- Tahan C/F 5 repeat: kamera +1, flaps +1 (sebelumnya +5 mod 3).
- Touch: throttle+bank bersamaan aktif, lepas satu yang lain tetap;
  JOB PACKAGE->PASSENGER; FLAP/GEAR/MAP tap bekerja; terbang touch+boost
  165 kt; crash -> "TAP RST" -> RST -> hull 100, gear down, flaps 0.
- Screenshot before/after di docs/unslop/2026-12-22-touch-traffic/.

## Skor
17/24 -> **19/24** (Core loop 3->4: putaran penuh kini bisa diselesaikan
dan dipulihkan di HP; Specificity 2->3: peta terrain asli pulau ini).
Sisa jujur: dunia masih low-poly generik; collision kamera baru blok
downtown; mobil rute masih putar balik instan di ujung rute; posisi awal
pesawat AI masih tengah lapangan (heading sudah sejajar runway);
FPS GPU asli tidak diprofilkan (swiftshader bukan bukti FPS).
Detector: hit lama landmarks (box/flat-material dunia merged) waived;
baru: label 9,5px di tombol (teks pendamping glyph, aria-label penuh).

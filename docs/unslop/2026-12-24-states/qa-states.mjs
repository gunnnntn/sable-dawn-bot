// qa-states.mjs — v13 unslop QA: loading/error/pause/settings-persist states.
// Usage: node qa-states.mjs before|after   (run from ~/workspace/makefun/.shot-tools
// so playwright-core resolves; screenshots land next to this file).
// Headless SwiftShader only — frame rate here is NOT device FPS.
import { chromium } from '/home/hatch/workspace/makefun/.shot-tools/node_modules/playwright-core/index.mjs';
import { readdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const phase = process.argv[2] || 'after';
const here = dirname(fileURLToPath(import.meta.url));
const shellDir = readdirSync('/home/hatch/workspace/makefun/.shot-tools/browsers')
  .find((d) => d.startsWith('chromium_headless_shell'));
const exe = `/home/hatch/workspace/makefun/.shot-tools/browsers/${shellDir}/chrome-linux/headless_shell`;
const base = 'file:///home/hatch/workspace/makefun/sable-dawn-bot/game/index.html';
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
const out = { phase, errors: [], checks: {} };
const log=(k)=>console.log(k, JSON.stringify(out.checks[k]));
const shot = async (page, name) => {
  await page.screenshot({ path: `${here}/${phase}-${name}.jpg`, type: 'jpeg', quality: 82, timeout: 300000, animations: 'disabled' });
};

// --- desktop: loading state, menu, flight, pause, settings persist ---
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') out.errors.push(m.text()); });
page.on('pageerror', (e) => out.errors.push(String(e)));
await page.goto(base + '?quality=low', { waitUntil: 'commit', timeout: 240000 });
// loading state must be visible before the world exists
out.checks.loading = await page.evaluate(() => {
  const b = document.getElementById('startBtn');
  return { btnText: b.textContent.trim(), btnDisabled: b.disabled,
           bootVisible: !!document.getElementById('bootStatus') &&
             getComputedStyle(document.getElementById('bootStatus')).display !== 'none',
           sableReady: window.__sable !== undefined };
}).catch((e) => ({ error: String(e) }));
await page.waitForFunction(() => window.__sable !== undefined, null, { timeout: 240000 });
await page.waitForTimeout(600);
out.checks.ready = await page.evaluate(() => {
  const b = document.getElementById('startBtn');
  return { btnText: b.textContent.trim(), btnDisabled: b.disabled };
});
log('loading'); log('ready'); await shot(page, 'menu-1280');
// start flight for real: click TAKE OFF, hold W, let it roll
await page.evaluate(() => document.getElementById('startBtn').click());
await page.evaluate(() => { window.__sable.press('KeyW', true); });
await page.waitForTimeout(2500);
out.checks.flight = await page.evaluate(() => {
  const s = window.__sable.state();
  return { speed: Math.round(s.speed), throttle: +s.throttle.toFixed(2), time: +s.time.toFixed(1) };
});
log('flight'); await shot(page, 'flight-1280');
// pause via Enter: state must freeze
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
const frozen1 = await page.evaluate(() => {
  const s = window.__sable.state();
  const p = document.getElementById('pauseCard');
  return { time: s.time, x: s.pos.x, speed: s.speed,
           pauseVisible: !!p && getComputedStyle(p).display !== 'none' };
});
await page.waitForTimeout(1200);
const frozen2 = await page.evaluate(() => {
  const s = window.__sable.state();
  return { time: s.time, x: s.pos.x, speed: s.speed };
});
out.checks.pause = { ...frozen1, frozen: frozen1.time === frozen2.time && frozen1.x === frozen2.x };
log('pause'); await shot(page, 'pause-1280');
// resume via Enter, then auto-pause when tab hidden
await page.keyboard.press('Enter');
await page.waitForTimeout(700);
out.checks.resumed = await page.evaluate(() => window.__sable.state().time > 0 &&
  getComputedStyle(document.getElementById('pauseCard')).display === 'none');
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { value: true, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
});
await page.waitForTimeout(300);
out.checks.autoPause = await page.evaluate(() =>
  getComputedStyle(document.getElementById('pauseCard')).display !== 'none');
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
});
await page.keyboard.press('Enter'); // resume again
// settings: mute + full HUD + difficulty, then reload -> must persist
await page.keyboard.press('KeyN');
await page.keyboard.press('KeyH');
await page.keyboard.press('KeyL');
await page.waitForTimeout(300);
out.checks.settingsBefore = await page.evaluate(() => ({
  stored: localStorage.getItem('sable-dawn-settings'),
  bigHud: document.body.classList.contains('big-hud'),
  difficulty: window.__sable.systems().difficulty }));
await page.reload({ waitUntil: 'commit', timeout: 240000 });
await page.waitForFunction(() => window.__sable !== undefined, null, { timeout: 240000 });
await page.waitForTimeout(400);
out.checks.settingsAfterReload = await page.evaluate(() => ({
  bigHud: document.body.classList.contains('big-hud'),
  difficulty: window.__sable.systems().difficulty,
  muted: window.__sable.systems().muted }));
log('resumed'); log('autoPause'); log('settingsBefore'); log('settingsAfterReload'); await ctx.close();

// --- error state: world script fails -> in-style card, not a dead button ---
const ectx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const epage = await ectx.newPage();
await epage.route('**/src/world.js', (r) => r.abort());
await epage.goto(base + '?quality=low', { waitUntil: 'commit', timeout: 240000 });
await epage.waitForTimeout(2500);
out.checks.errorState = await epage.evaluate(() => {
  const b = document.getElementById('startBtn');
  const bs = document.getElementById('bootStatus');
  return { btnText: b.textContent.trim(), btnDisabled: b.disabled,
           bootText: bs ? bs.textContent.trim().slice(0, 120) : null,
           reloadVisible: !!document.getElementById('reloadBtn') &&
             getComputedStyle(document.getElementById('reloadBtn')).display !== 'none' };
});
log('errorState'); await shot(epage, 'error-1280');
await ectx.close();

// --- phone 360: menu + touch target sizes + pause pill ---
const pctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
const ppage = await pctx.newPage();
ppage.on('pageerror', (e) => out.errors.push('phone: ' + String(e)));
await ppage.goto(base + '?quality=low', { waitUntil: 'commit', timeout: 240000 });
await ppage.waitForFunction(() => window.__sable !== undefined, null, { timeout: 240000 });
await ppage.waitForTimeout(500);
await shot(ppage, 'menu-360');
await ppage.evaluate(() => document.getElementById('startBtn').click());
await ppage.waitForTimeout(1500);
out.checks.touch = await ppage.evaluate(() => {
  const btns = [...document.querySelectorAll('#touch button')].map((b) => {
    const r = b.getBoundingClientRect();
    return { label: b.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(r.height) };
  });
  return { count: btns.length, minH: Math.min(...btns.map((b) => b.h)),
           hasPause: btns.some((b) => b.label === 'Pause'), btns };
});
log('touch'); await shot(ppage, 'flight-360');
await pctx.close();

console.log(JSON.stringify(out, null, 1));
await browser.close();

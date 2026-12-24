// Odehraje celé kolo skutečnými švihy (myš nebo dotyk) a změří FPS.
// node tools/play.mjs [url] [desktop|portrait|landscape]
// LEVEL=easy|medium|hard zvolí obtížnost, poslední hod je schválně pomalý
// THROTTLE=4 zpomalí procesor 4x (slabší telefon)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [url = 'http://localhost:5173', mode = 'desktop'] = process.argv.slice(2);
mkdirSync('shots', { recursive: true });
const phone = mode !== 'desktop';
const viewport = { desktop: { width: 1280, height: 720 }, portrait: { width: 390, height: 844 }, landscape: { width: 844, height: 390 } }[mode];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 3 : 1 });
const page = await context.newPage();
let problems = 0;
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && (problems++, console.log(mode, m.type(), m.text())));
page.on('pageerror', (e) => (problems++, console.log(mode, 'pageerror', e.stack)));
let bytes = 0;
page.on('response', async (r) => (bytes += (await r.body().catch(() => '')).length));
await page.goto(url);
if (process.env.LEVEL) await page.locator(`#levels input[value=${process.env.LEVEL}]`).check({ force: true });
await page.locator('#start').waitFor();
await page.screenshot({ path: `shots/play-${mode}-menu.png` });
await page.locator('#start').click({ timeout: 20000 });
await page.waitForTimeout(400);
await page.screenshot({ path: `shots/play-${mode}-start.png` });
await page.evaluate(() => {
  window.frames_ = [];
  const f = (t) => (window.frames_.push(t), requestAnimationFrame(f));
  requestAnimationFrame(f);
});

const cdp = await context.newCDPSession(page);
const send = (type, x, y) => phone
  ? cdp.send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [{ x, y }] })
  : cdp.send('Input.dispatchMouseEvent', { type: { down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' }[type], x, y, button: 'left', buttons: type === 'up' ? 0 : 1, clickCount: 1 });

if (process.env.THROTTLE) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.THROTTLE });

const ideal = viewport.height * 0.34; // IDEAL_LENGTH v src/input.ts
async function swipe(factor, angle, ms = 130) {
  const x = viewport.width * 0.78;
  const y = Math.min(viewport.height * 0.84, viewport.height - 96); // značka začátku v src/guide.ts
  const length = ideal * factor;
  await send('down', x, y);
  await page.waitForTimeout(250);
  const start = performance.now();
  let d = 0;
  while (d < length) {
    d = Math.min(length, ((performance.now() - start) / ms) * length);
    await send('move', x + Math.sin(angle) * d, y - Math.cos(angle) * d);
    await new Promise((r) => setTimeout(r, 6));
  }
  await send('up', x + Math.sin(angle) * length, y - Math.cos(angle) * length);
}
// síla a směr: jmenovitý, chyby na obě strany, odraz od desky, úlet
const shots = [[1, 0], [1.05, 0.03], [0.95, 0], [0.6, 0], [1.5, 0], [1, 0.35], [1, -0.35], [1.3, 0], [1.05, -0.05], [1, 0, 900]];
const log = [];
for (const [i, [factor, angle, ms]] of shots.entries()) {
  await swipe(factor, angle, ms);
  if (i === 0) {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `shots/play-${mode}-flight.png` });
  }
  await page.waitForFunction((n) => document.querySelectorAll('#dots .made, #dots .missed').length === n, i + 1, { timeout: 15000 });
  if (factor === 1.3) await page.waitForTimeout(250), await page.screenshot({ path: `shots/play-${mode}-long.png` });
  log.push(`${factor}/${angle}: ${await page.textContent('#verdict')}`);
  if (i < shots.length - 1) await page.waitForFunction(() => document.getElementById('message').className === '');
}
await page.waitForSelector('#panel:not([hidden])');
await page.waitForTimeout(300);
await page.screenshot({ path: `shots/play-${mode}-end.png` });
const fps = await page.evaluate(() => {
  const d = window.frames_.slice(1).map((t, i) => t - window.frames_[i]).sort((a, b) => a - b);
  return `medián ${d[d.length >> 1].toFixed(1)} ms, p99 ${d[Math.floor(d.length * 0.99)].toFixed(1)} ms`;
});
console.log(`${mode}: ${await page.textContent('#title')} | ${log.join(' | ')} | ${fps} | ${(bytes / 1e6).toFixed(1)} MB | problémů: ${problems}`);
await browser.close();
process.exitCode = problems ? 1 : 0;

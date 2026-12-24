// Vyfotí všechny pohledy kamery před hodem a za letu (vyžaduje běžící `npm run dev`). node tools/cameras.mjs [url]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [url = 'http://localhost:5173'] = process.argv.slice(2);
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all([['desktop', 1280, 720], ['portrait', 390, 844], ['landscape', 844, 390]].map(async ([mode, width, height]) => {
  const phone = mode !== 'desktop';
  const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(mode, 'pageerror', e.stack));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(mode, m.type(), m.text()));
  await page.goto(url);
  await page.click('#start', { timeout: 60000 });
  await page.evaluate(() => basket.pause(true));
  const step = (seconds) => page.evaluate((s) => {
    for (let t = 0; t < s; t += 1 / 60) basket.step(1 / 60);
  }, seconds);
  for (let i = 0; i < 4; i++) {
    const name = (await page.textContent('#camera-name')).replaceAll(' ', '-');
    await step(0.02);
    await page.waitForTimeout(150);
    await page.screenshot({ path: `shots/cam-${mode}-${i}-${name}-1.png` });
    await page.evaluate(async () => {
      const { NOMINAL_SPEED, ELEVATION, BACKSPIN } = await import('/src/input.ts');
      basket.shoot({ speed: NOMINAL_SPEED * 1.02, elevation: ELEVATION, azimuth: 0.02, backspin: BACKSPIN });
    });
    await step(1.75);
    await page.waitForTimeout(150);
    await page.screenshot({ path: `shots/cam-${mode}-${i}-${name}-2.png` });
    await step(6);
    await page.waitForFunction(() => basket.step(1 / 60) || document.getElementById('message').className === '');
    await page.click('#camera');
  }
}));
await browser.close();

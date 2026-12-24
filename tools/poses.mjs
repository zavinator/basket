// Vyfotí fáze střely v krocích po pevném čase (vyžaduje běžící `npm run dev`).
// node tools/poses.mjs [url] [šířka] [výška] [předpona]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [url = 'http://localhost:5173', width = '1280', height = '720', prefix = 'pose'] = process.argv.slice(2);
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +width, height: +height } });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text()));
page.on('pageerror', (e) => console.log('pageerror', e.stack));
await page.goto(url);
await page.click('#start', { timeout: 20000 });
const { nominal } = await page.evaluate(async () => {
  const input = await import('/src/input.ts');
  basket.pause(true);
  return { nominal: { speed: input.NOMINAL_SPEED, elevation: input.ELEVATION, azimuth: 0, backspin: input.BACKSPIN } };
});
const views = {
  game: null,
  side: [[2.6, 1.5, 4.2], [-0.1, 1.25, 4.3]],
  front: [[0.9, 1.7, 2.0], [-0.1, 1.35, 4.4]],
};
const only = process.env.VIEWS?.split(',') ?? Object.keys(views);
const shot = async (name) => {
  for (const v of only) {
    await page.evaluate((view) => {
      const c = basket.rig.camera;
      basket.saved ??= null;
      if (view) {
        basket.saved = [c.position.clone(), c.quaternion.clone()];
        c.position.set(...view[0]);
        c.lookAt(...view[1]);
      }
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, views[v]);
    await page.screenshot({ path: `shots/${prefix}-${v}-${name}.jpg`, quality: 85, type: 'jpeg' });
    await page.evaluate(() => {
      if (basket.saved) {
        basket.rig.camera.position.copy(basket.saved[0]);
        basket.rig.camera.quaternion.copy(basket.saved[1]);
        basket.saved = null;
      }
    });
  }
};
const step = (seconds) => page.evaluate((s) => { for (let t = 0; t < s - 1e-6; t += 0.01) basket.step(0.01); }, seconds);
await shot('0-idle');
await page.evaluate(() => basket.shooter.press());
await step(0.24);
await shot('1-dip');
await page.evaluate((l) => basket.shoot(l), nominal);
await step(0.26);
await shot('2-set');
await step(0.1);
await shot('3-push');
await step(0.07);
await shot('4-release');
await step(0.16);
await shot('5-follow');
await step(0.5);
await shot('6-relax');
await step(0.45);
await shot('7-hoop');
await step(0.3);
await shot('8-net');
await browser.close();

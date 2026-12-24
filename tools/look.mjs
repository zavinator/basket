// Vyfotí halu z několika míst pro srovnání s fotografiemi (vyžaduje běžící `npm run dev`).
// node tools/look.mjs [url]; VIEWS=court,wall omezí pohledy
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [url = 'http://localhost:5173'] = process.argv.slice(2);
mkdirSync('shots', { recursive: true });
const views = {
  court: [[1.15, 1.7, 9.2], [0.1, 2.3, 0], 50],
  tribune: [[9.6, 3.2, 11.5], [-3, 1.6, -2], 58],
  left: [[-6.5, 1.7, 11.5], [2, 2.2, -3], 55],
  wall: [[0, 1.6, 7], [0, 2.2, -3], 60],
  hoop: [[1.3, 2.5, 2.4], [0, 3.3, -0.4], 45],
  floor: [[2, 0.8, 8], [-1, 0, 2], 50],
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text()));
page.on('pageerror', (e) => console.log('pageerror', e.stack));
await page.goto(url);
await page.click('#start', { timeout: 30000 });
await page.addStyleTag({ content: 'body > :not(#scene) { visibility: hidden }' });
await page.evaluate(() => basket.pause(true));
for (const name of process.env.VIEWS?.split(',') ?? Object.keys(views)) {
  await page.evaluate(([at, to, fov]) => {
    const c = basket.rig.camera;
    c.position.set(...at);
    c.lookAt(...to);
    c.fov = fov;
    c.updateProjectionMatrix();
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, views[name]);
  await page.screenshot({ path: `shots/look-${name}.jpg`, quality: 88, type: 'jpeg' });
}
await browser.close();

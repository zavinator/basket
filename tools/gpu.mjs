// Změří čas grafické karty na snímek (vyžaduje běžící `npm run dev`).
// node tools/gpu.mjs [url] [portrait|desktop]
import { chromium } from 'playwright-core';

const [url = 'http://localhost:5173', mode = 'portrait'] = process.argv.slice(2);
const phone = mode === 'portrait';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({
  viewport: phone ? { width: 390, height: 844 } : { width: 1920, height: 1080 }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 3 : 1,
});
const page = await context.newPage();
await page.goto(url);
await page.click('#start', { timeout: 12000 });
await page.waitForTimeout(1500);
const result = await page.evaluate(async () => {
  const gl = basket.renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return 'časovač GPU není dostupný';
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const times = [];
  const info = basket.renderer.info;
  info.autoReset = false;
  for (let i = 0; i < 60; i++) {
    const q = gl.createQuery();
    await frame();
    info.reset();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    await frame();
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await frame();
    times.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
  }
  times.sort((a, b) => a - b);
  return `medián ${times[30].toFixed(2)} ms, p90 ${times[54].toFixed(2)} ms, ${info.render.calls} volání, ${Math.round(info.render.triangles / 1000)} tis. trojúhelníků`;
});
console.log(`${mode}: ${result}`);
await browser.close();

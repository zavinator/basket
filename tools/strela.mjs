// Změří střelu hráčů a vypíše, kde by něco mohlo vypadat divně (vyžaduje běžící `npm run dev`). Co čísla znamenají, je v docs/hraci.md.
// node tools/strela.mjs [cepa,stanley,tejdy,fik] [free|three] [url]
import { chromium } from 'playwright-core';

const [players = 'cepa,stanley,tejdy,fik', spot = 'free', url = 'http://localhost:5173'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });

/** Běží ve stránce: jeden hod až po chycení míče po krocích 1/240 s. */
async function measure() {
  const { BACKSPIN } = await import('/src/input.ts');
  const { shooter, sim, game } = basket;
  const { spot } = game;
  basket.pause(true);
  const V = sim.ball.pos.constructor;
  const at = (name) => shooter.bones.get(`Bip01_${name}`).getWorldPosition(new V());
  const skull = () => shooter.bones.get('Bip01_Head').localToWorld(new V(8, 2, 0));
  const along = (a, b, visit) => { for (let u = 0; u <= 1; u += 0.1) visit(a.clone().lerp(b, u)); };
  const thumbs = ['R', 'L'].flatMap((side) => ['', '1', '2'].map((joint) => shooter.bones.get(`Bip01_${side}_Finger0${joint}`)));
  const out = { hod: null, míčOdStředu: null, rukaOdHlavy: 99, míčOdHlavy: 99, palecVMíči: 0, zápěstíSMíčem: 0, zápěstíPoHodu: 0, trup: 9, dal: false };
  let since = 0;
  const step = () => {
    basket.step(1 / 240);
    since += 1 / 240;
    out.dal ||= sim.scored;
    const { holding, stage, ballPos } = shooter;
    if (out.hod === null && holding) out.míčOdStředu = Math.abs(ballPos.x - at('Spine2').x) * 100;
    if (out.hod === null && !holding) out.hod = since;
    const centre = skull();
    if (holding) out.míčOdHlavy = Math.min(out.míčOdHlavy, ballPos.distanceTo(centre) * 100);
    for (const side of ['R', 'L']) {
      const [elbow, wrist, tips] = [at(`${side}_Forearm`), at(`${side}_Hand`), at(`${side}_Finger2`)];
      if (stage <= 4) for (const [a, b] of [[elbow, wrist], [wrist, tips]]) along(a, b, (p) => (out.rukaOdHlavy = Math.min(out.rukaOdHlavy, p.distanceTo(centre) * 100)));
      const bend = (wrist.clone().sub(elbow).angleTo(tips.clone().sub(wrist)) * 180) / Math.PI;
      const key = holding ? 'zápěstíSMíčem' : 'zápěstíPoHodu';
      out[key] = Math.max(out[key], bend);
      // trup je mezi pánví a hrudníkem přibližně elipsa
      const [hips, chest] = [at('Pelvis'), at('Spine2')];
      for (const [a, b] of [[elbow, wrist], [wrist, tips]]) along(a, b, (p) => {
        const h = (p.y - hips.y) / (chest.y - hips.y);
        if (h < 0 || h > 1) return;
        const axis = hips.clone().lerp(chest, h);
        out.trup = Math.min(out.trup, Math.hypot((p.x - axis.x) / 0.165, (p.z - axis.z) / 0.115));
      });
    }
    if (holding) for (const bone of thumbs) {
      const next = bone.children.find((c) => c.isBone);
      const end = next ? next.getWorldPosition(new V()) : bone.localToWorld(new V(2.4, 0, 0));
      out.palecVMíči = Math.max(out.palecVMíči, (0.12 - ballPos.distanceTo(end)) * 1000);
    }
  };
  for (let i = 0; i < 240; i++) basket.step(1 / 240);
  if (spot.jump) {
    shooter.startJump();
    while (since < 0.59) step();
  } else shooter.press();
  basket.shoot({ speed: spot.nominal * 1.002, elevation: spot.elevation, azimuth: 0, backspin: BACKSPIN });
  while (shooter.holding && since < 5) step();
  while (!shooter.holding && since < 15) step();
  for (let i = 0; i < 120; i++) step();
  return Object.fromEntries(Object.entries(out).map(([key, value]) => [key, typeof value === 'number' ? Math.round(value * 100) / 100 : value]));
}

const rows = await Promise.all(players.split(',').map(async (player) => {
  const page = await (await browser.newContext({ viewport: { width: 220, height: 400 } })).newPage();
  page.on('pageerror', (e) => console.log(player, e.stack));
  await page.addInitScript(([player, spot]) => {
    ['replay', 'parrot'].forEach((key) => localStorage.setItem(`basket.${key}`, 'off'));
    localStorage.setItem('basket.player', player);
    localStorage.setItem('basket.spot', spot);
  }, [player, spot]);
  await page.goto(url);
  await page.click('#start', { timeout: 60000 });
  return [player, await page.evaluate(measure)];
}));
console.table(Object.fromEntries(rows));
await browser.close();

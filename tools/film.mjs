// Nafilmuje pohyb hráče po snímcích zboku, zepředu a z herní kamery a změří, jestli se nikde netrhne (vyžaduje běžící `npm run dev`).
// node tools/film.mjs [hod|vyskok[:<jak dlouho se drží prst, s>]|cekani|kop|salut|gesto:<název>] [url] [značka] [cepa|stanley|tejdy|fik]
// Uloží shots/film-<značka>.jpg: řádky jsou pohledy, sloupce čas. Postup a srovnání dvou verzí popisuje docs/animace.md.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [what = 'cekani', url = 'http://localhost:5173', tag = what.replace(':', '-'), player = 'cepa'] = process.argv.slice(2);
/** Rozestup snímků [s]; film jich má dvanáct. */
const threes = what.startsWith('vyskok');
const GAP = { hod: 0.19, cekani: 0.1, kop: 0.22, salut: 0.38 }[what] ?? 0.14;
const FRAMES = 12;
// leváka je zboku vidět z druhé strany
const VIEWS = { bok: [player === 'tejdy' ? -2.6 : 2.6, 1.4, 4.2], zepredu: [-0.9, 1.5, 1.6], hra: null };

mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 220, height: 400 } });
page.on('pageerror', (e) => console.log('pageerror', e.stack));
await page.addInitScript(([spot, player]) => {
  ['replay', 'parrot'].forEach((key) => localStorage.setItem(`basket.${key}`, 'off'));
  localStorage.setItem('basket.spot', spot);
  localStorage.setItem('basket.player', player);
}, [threes ? 'three' : 'free', player]);
await page.goto(url);
await page.click('#start', { timeout: 60000 });
await page.evaluate(async (what) => {
  const input = await import('/src/input.ts');
  const { shooter, rig, sim, game } = basket;
  const { depth } = game.spot;
  basket.pause(true);
  for (const id of ['hud', 'guide', 'toast']) document.getElementById(id).style.visibility = 'hidden';
  const names = ['Bip01_R_Hand', 'Bip01_L_Hand', 'Bip01_R_Forearm', 'Bip01_L_Forearm', 'Bip01', 'Bip01_Head'];
  let [last, speed] = [null, null];
  window.worst = { jump: 0, jerk: 0 };
  // skok je posun kosti za snímek, trhnutí změna toho posunu mezi dvěma snímky [mm]
  window.go = (seconds) => {
    for (let i = Math.round(seconds * 120); i > 0; i--) {
      basket.step(1 / 120);
      const now = names.map((name) => shooter.bones.get(name).getWorldPosition(sim.ball.pos.clone()));
      const moved = last && now.map((p, k) => p.clone().sub(last[k]));
      moved?.forEach((d, k) => {
        if (d.length() * 1000 > worst.jump) Object.assign(worst, { jump: d.length() * 1000, jumpAt: names[k] });
        const jerk = speed ? d.distanceTo(speed[k]) * 1000 : 0;
        if (jerk > worst.jerk) Object.assign(worst, { jerk, jerkAt: names[k] });
      });
      [last, speed] = [now, moved];
    }
  };
  const until = (done) => { for (let i = 0; i < 2000 && !done(); i++) go(1 / 120); };
  window.look = (from) => {
    const { camera } = rig;
    window.own ??= [camera.position.clone(), camera.quaternion.clone(), camera.fov];
    if (from) {
      camera.position.set(from[0], from[1], from[2] + depth);
      camera.lookAt(-0.12, depth ? 1.4 : 1.25, 4.3 + depth);
      camera.fov = depth ? 64 : 54;
    } else {
      camera.position.copy(own[0]);
      camera.quaternion.copy(own[1]);
      camera.fov = own[2];
      window.own = null;
    }
    camera.updateProjectionMatrix();
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  };

  go(1);
  if (what.startsWith('vyskok')) {
    // nafilmuje se od stisku, tah skončí až během filmu
    const held = Number(what.split(':')[1] ?? 0.6);
    shooter.startJump();
    const { step } = basket;
    let time = 0;
    basket.step = (dt) => {
      if (time < held && (time += dt) >= held) basket.shoot({ speed: game.spot.nominal * 1.004, elevation: game.spot.elevation, azimuth: 0, backspin: input.BACKSPIN });
      step(dt);
    };
  } else if (what === 'gesto:hello') shooter.react('hello');
  else if (what === 'salut') {
    const { JERSEY } = await import('/src/hall.ts');
    shooter.startSalute(sim.ball.pos.clone().copy(JERSEY));
  } else if (what === 'kop') {
    shooter.startKick();
    go(0.4);
    shooter.releaseKick();
  } else {
    shooter.press();
    if (what !== 'hod') go(0.3);
    // o kousek delší než čistý hod, ať se míč vrací přihrávkou
    basket.shoot({ speed: input.NOMINAL_SPEED * 1.04, elevation: input.ELEVATION, azimuth: 0, backspin: input.BACKSPIN });
  }
  if (what === 'cekani') until(() => shooter.target === 6);
  if (what.startsWith('gesto:') && what !== 'gesto:hello') {
    // `follow` navazuje na ruku, která po hodu zůstala nahoře
    shooter.savor = what === 'gesto:follow';
    until(() => (shooter.savor ? sim.touchedHoop : shooter.stage >= 5));
    shooter.react(what.slice(6));
  }
  // hra by do natáčení přidala vlastní gesto podle toho, jak hod dopadl
  shooter.react = () => {};
  Object.assign(worst, { jump: 0, jerk: 0 });
}, what);

const shots = Object.fromEntries(Object.keys(VIEWS).map((view) => [view, []]));
for (let i = 0; i < FRAMES; i++) {
  for (const [view, from] of Object.entries(VIEWS)) {
    await page.evaluate((from) => look(from), from);
    shots[view].push((await page.screenshot({ type: 'jpeg', quality: 88 })).toString('base64'));
  }
  await page.evaluate((gap) => go(gap), GAP);
}
const { jump, jumpAt, jerk, jerkAt } = await page.evaluate(() => worst);
console.log(`${tag}: největší skok ${jump.toFixed(1)} mm (${jumpAt}), největší trhnutí ${jerk.toFixed(1)} mm (${jerkAt}) za 1/120 s`);

const sheet = await browser.newPage({ viewport: { width: 220 * FRAMES, height: 400 * Object.keys(VIEWS).length } });
await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${FRAMES},220px)}img{display:block}</style>${Object.values(shots).flat().map((data) => `<img src="data:image/jpeg;base64,${data}">`).join('')}`);
await sheet.screenshot({ path: `shots/film-${tag}.jpg`, type: 'jpeg', quality: 85 });
await browser.close();

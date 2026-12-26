// Projde menu, přerušení a neomezenou hru. node tools/menu.mjs [url]
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [url = 'http://localhost:5173'] = process.argv.slice(2);
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name, ok) => (failed += ok ? 0 : 1, console.log(ok ? 'OK   ' : 'CHYBA', name));
await Promise.all([['desktop', 1280, 720], ['portrait', 390, 844], ['landscape', 844, 390]].map(async ([mode, width, height]) => {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => check(`${mode} ${e.stack}`, false));
  const text = (id) => page.textContent(id);
  const visible = (id) => page.isVisible(id);
  const option = (value, side = 'players') => page.locator(`fieldset:not(#players, #guests) input[value="${value}"], #${side} input[value="${value}"]`);
  const pick = (value, side) => option(value, side).check({ force: true });
  const swipe = async (x = width * 0.78) => {
    await page.mouse.move(x, height * 0.84);
    await page.mouse.down();
    await page.waitForTimeout(80);
    for (let i = 1; i <= 6; i++) await page.mouse.move(x, height * (0.84 - (0.34 * i) / 6));
    await page.mouse.up();
  };
  const shots = async (n) => {
    for (let i = 0; i < n; i++) {
      await swipe();
      await page.waitForFunction(() => document.getElementById('message').className !== '', null, { timeout: 9000 });
      await page.waitForFunction(() => document.getElementById('message').className === '');
    }
  };
  await page.goto(url);
  await page.locator('#start').waitFor();
  const inside = () => page.evaluate(() => ['title', 'spots', 'players', 'guests', 'levels', 'rounds', 'start', 'more', 'news-open'].every((id) => {
    const r = document.getElementById(id).getBoundingClientRect();
    return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
  }));
  check(`${mode}: menu se vejde na displej`, (await inside()) && !(await visible('#guests')));
  await page.screenshot({ path: `shots/menu-${mode}-1.png` });

  check(`${mode}: na výběr jsou čtyři hráči`, (await page.locator('#players input').count()) === 4 && await option('cepa').isChecked());
  await pick('stanley');
  await pick('20');
  await page.click('#start');
  check(`${mode}: 20 teček`, (await page.locator('#dots i').count()) === 20 && (await text('#shot')) === 'Hod 1 z 20');
  await swipe();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `shots/menu-${mode}-2.png` });
  await page.keyboard.press('Escape'); // pauza, když míč letí
  check(`${mode}: Esc vyvolá pauzu`, (await visible('#pause')) && !(await visible('#setup')));
  await page.waitForTimeout(2500);
  check(`${mode}: v pauze míč nedoletí`, (await text('#shot')) === 'Hod 1 z 20' && (await page.getAttribute('#message', 'class')) !== 'show made');
  await page.screenshot({ path: `shots/menu-${mode}-5.png` });
  await page.keyboard.press('Escape');
  check(`${mode}: druhý Esc hru obnoví`, !(await visible('#panel')));
  await page.evaluate(() => history.back());
  await page.locator('#pause').waitFor();
  await page.evaluate(() => history.back());
  await page.locator('#setup').waitFor();
  check(`${mode}: Zpět vede ze hry do pauzy a z ní do menu`, !(await visible('#hud')));
  await page.click('#start');
  await swipe();
  await page.click('#menu');
  await page.click('#quit');
  check(`${mode}: přerušení za letu vrátí do menu`, (await visible('#panel')) && !(await visible('#hud')));
  await page.waitForTimeout(2500);
  check(`${mode}: přerušený hod se už nevyhodnotí`, (await text('#message')).trim() === '' && (await visible('#panel')));

  await pick('unlimited');
  await page.click('#start');
  check(`${mode}: neomezená hra začíná od nuly`, (await text('#shot')) === 'Hod 1' && (await text('#score')) === '0');
  await swipe(width * 0.3);
  check(`${mode}: tah mimo panel ukazatele nehodí`, await visible('#hint'));
  await shots(mode === 'desktop' ? 11 : 2);
  if (mode === 'desktop') check('neomezená hra pokračuje po 10. hodu', (await text('#shot')) === 'Hod 12');
  await page.screenshot({ path: `shots/menu-${mode}-3.png` });
  await page.click('#menu');
  await page.click('#quit');
  check(`${mode}: po ukončení výsledek „${await text('#title')}“, „${await text('#text')}“`, (await text('#text')).includes('Nejdelší série'));
  await page.screenshot({ path: `shots/menu-${mode}-4.png` });
  await page.click('#news-open');
  check(`${mode}: novinky ukazují poslední tři vydání`, (await page.locator('#news-list h2').count()) === 3);
  check(`${mode}: autor a zdrojový kód jsou u novinek`, await page.evaluate(() => {
    const r = document.getElementById('author').getBoundingClientRect();
    return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight;
  }));
  await page.keyboard.press('Escape');
  check(`${mode}: Esc v novinkách vrátí do menu`, (await visible('#setup')) && !(await visible('#news')));

  await pick('duel');
  check(`${mode}: v souboji si hráče vybírá každá strana`, (await inside()) && (await visible('#guests')) && (await text('#players legend')) === 'Domácí');
  await pick('tejdy');
  await pick('fik', 'guests');
  // sestavená hra stav neukazuje, tam se hráč nekontroluje
  const playing = (look) => page.evaluate((look) => !window.basket || basket.shooter.look === look, look);
  await page.click('#start');
  check(`${mode}: za domácí hraje jejich hráč`, await playing('tejdy'));
  check(`${mode}: souboj začínají domácí`, (await text('#shot')) === 'Domácí · hod 1 z 10' && (await text('#score')) === '0:0');
  await shots(1);
  await page.waitForFunction(() => document.getElementById('shot').textContent === 'Hosté · hod 1 z 10', null, { timeout: 9000 });
  await page.screenshot({ path: `shots/menu-${mode}-6.png` });
  check(`${mode}: po hodu jsou na řadě hosté se svým hráčem`, await playing('fik'));
  await page.keyboard.press('Escape');
  await page.click('#quit');
  check(`${mode}: po ukončení je v hale zase hráč domácích`, await playing('tejdy'));
  await pick('unlimited');
  await pick('fik');
  await page.reload();
  check(`${mode}: zvolený hráč se pamatuje`, await option('fik').isChecked());
  check(`${mode}: volba počtu hodů se pamatuje`, await page.locator('input[value="unlimited"]').isChecked());
}));
await browser.close();
process.exitCode = failed ? 1 : 0;

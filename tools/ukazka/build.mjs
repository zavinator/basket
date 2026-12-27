// Sestaví ukázku střelby, nebo gest do shots/<ukázka>, aby šla uložit jako soukromý artefakt: node tools/ukazka/build.mjs [ukazka|gesta]
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';

const [name = 'ukazka'] = process.argv.slice(2);
const out = resolve('shots', name);
rmSync(out, { recursive: true, force: true });
await build({
  configFile: false,
  root: resolve('tools', name),
  publicDir: false,
  base: './',
  logLevel: 'warn',
  define: { __RELEASED__: 'false', __ASSET_HASHES__: '{}' },
  build: { outDir: out, chunkSizeWarningLimit: 3000 },
  plugins: [{
    // artefakt neumí podávat soubory .bin, osvětlení haly se proto vloží do kódu
    name: 'light',
    enforce: 'pre',
    transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith('/src/scene.ts')) return;
      const data = readFileSync('src/hall_light.bin').toString('base64');
      const inlined = code
        .replace(/import lightUrl from '.*';/, `const lightData = '${data}';`)
        .replace('fetchAsset(lightUrl)', 'Uint8Array.from(atob(lightData), (c) => c.charCodeAt(0)).buffer');
      if (inlined.includes('lightUrl')) throw new Error('Změnilo se načítání osvětlení v src/scene.ts.');
      return inlined;
    },
  }],
});
mkdirSync(`${out}/assets/hi`, { recursive: true });
const player = ['body_color', 'body_normal', 'head_color', 'head_normal', 'away_color'].flatMap((part) => [`player_${part}.webp`, `hi/player_${part}.webp`]);
for (const file of ['player.fbx', 'LICENSE-rocketbox.txt', 'floor_wood.webp', 'plywood.webp', 'plaster_nor.webp', 'beer.webp', ...player]) cpSync(`public/assets/${file}`, `${out}/assets/${file}`);

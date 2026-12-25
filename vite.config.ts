import { createHash } from 'node:crypto';
import { globSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

/** Otisky obsahu souborů, které Vite jen kopíruje; přidávají se do adres (viz `assetUrl`). */
const hashes = Object.fromEntries(globSync('**/*.{webp,mp3,fbx}', { cwd: 'public/assets' }).map((name) => [
  name.replaceAll('\\', '/'), createHash('sha256').update(readFileSync(`public/assets/${name}`)).digest('hex').slice(0, 8),
]));

export default defineConfig({
  base: './',
  // ostrá verze vzniká jen na GitHubu; sestavení odjinud se v menu označí jako náhled
  define: { __RELEASED__: JSON.stringify(!!process.env.CI), __ASSET_HASHES__: JSON.stringify(hashes) },
  build: { chunkSizeWarningLimit: 1200 },
});

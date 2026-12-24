import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // ostrá verze vzniká jen na GitHubu; sestavení odjinud se v menu označí jako náhled
  define: { __RELEASED__: JSON.stringify(!!process.env.CI) },
  build: { chunkSizeWarningLimit: 1200 },
});

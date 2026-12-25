import { ASSET_URLS } from './scene';

/** Sestaveno na GitHubu k vydání (viz vite.config.ts). */
declare const __RELEASED__: boolean;

/** Skript a styly této verze hry; jejich jména se s každou změnou obsahu změní. */
const ownFiles = () => [...document.querySelectorAll<HTMLElement>('script[src], link[rel=stylesheet]')].map((e) => (e.getAttribute('src') ?? e.getAttribute('href'))!.split('/').pop()!);
const absolute = (url: string) => new URL(url, location.href).href;

/** Po načtení uloží hru do telefonu, aby šla hrát i bez internetu, a po návratu z pozadí zjistí, jestli nevyšla nová verze. */
export async function keepOffline(): Promise<void> {
  if (!__RELEASED__ || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('./sw.js');
  const { active } = await navigator.serviceWorker.ready;
  const here = absolute('./');
  const own = ownFiles();
  const used = performance.getEntriesByType('resource').map((e) => e.name).filter((url) => url.startsWith(here) && /assets\/|icon|manifest/.test(url));
  active!.postMessage({ own, used: [...new Set(used)], known: ASSET_URLS.map(absolute) });
  document.getElementById('help-install')!.hidden = false;

  const update = document.getElementById('update')!;
  update.addEventListener('click', () => location.reload());
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return;
    const page = await fetch('./', { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : null), () => null);
    if (page) update.hidden = own.every((name) => page.includes(name));
  });
}

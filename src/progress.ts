/** Podíl stahování na celém načítání; zbytek je stavba haly a překlad shaderů. */
const DOWNLOADS = 0.5;

const waiting: string[] = [];
let total = 0;
let done = 0;
let shown = 0;
let failed = false;

/** Ukáže, co se právě děje; pruh se nikdy nevrací. */
function show(text: string | undefined, share: number): void {
  // ostatní stahování ještě dobíhají, hlášku o chybě ale nesmí přepsat
  if (failed) return;
  shown = Math.max(shown, share);
  document.getElementById('loading-bar')!.style.setProperty('--done', `${shown * 100}%`);
  document.getElementById('loading-bar')!.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
  if (text) document.getElementById('loading-text')!.textContent = `${text}…`;
}

/** Nahradí ukazatel hláškou o chybě. */
export function fail(text: string): void {
  failed = true;
  document.getElementById('loading-bar')!.hidden = true;
  document.getElementById('loading-text')!.textContent = text;
}

/** Započítá stahování souboru o velikosti `size` [kB]. */
export async function track<T>(text: string, size: number, task: T | Promise<T>): Promise<T> {
  total += size;
  waiting.push(text);
  show(waiting[0], 0);
  try {
    return await task;
  } finally {
    done += size;
    waiting.splice(waiting.indexOf(text), 1);
    show(waiting[0], (DOWNLOADS * done) / total);
  }
}

/** Ohlásí práci, která na chvíli zastaví stránku, a nechá prohlížeč hlášení vykreslit. */
export async function step(text: string, share: number): Promise<void> {
  show(text, share);
  await new Promise((resolve) => setTimeout(resolve, 30));
}

import { assetUrl, fetchAsset } from './scene';

const TRACKS = ['center_court', 'iron', 'sweat', 'swish'];
/** Kousek ticha; přehrává se jen proto, aby prohlížeč po kliknutí povolil i skladbu, která se teprve stahuje. */
const SILENCE = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

/** Všechny skladby v náhodném pořadí; první z nich není ta, která hrála naposled. */
export function shuffled(last: string | null): string[] {
  const order = TRACKS.map((name) => ({ name, at: Math.random() })).sort((a, b) => a.at - b.at).map(({ name }) => name);
  if (order[0] === last) order.push(order.shift()!);
  return order;
}

/** Hudba na pozadí. Skladba se stáhne, až když na ni přijde řada. */
export class Music {
  private readonly audio = new Audio();
  private readonly gain: GainNode;
  private queue: string[] = [];
  private last: string | null = null;
  private on = false;
  private loading = false;
  private ready = false;

  constructor(ctx: AudioContext) {
    // hlasitost samotného přehrávače na iPhonu nastavit nejde
    this.gain = ctx.createGain();
    ctx.createMediaElementSource(this.audio).connect(this.gain).connect(ctx.destination);
    this.audio.addEventListener('ended', () => this.ready && this.next());
    document.addEventListener('visibilitychange', () => this.sync());
  }

  /** Hlasitost 0–1; ucho ji vnímá zhruba rovnoměrně. */
  set volume(value: number) {
    this.gain.gain.value = value ** 2;
  }

  /** Dokud hráč na stránku neklepne, prohlížeč přehrávání odmítne; pak se musí zavolat znovu. */
  play(on: boolean): void {
    this.on = on;
    if (on && !this.audio.src) this.audio.src = SILENCE;
    this.sync();
    if (on && !this.ready) this.next();
  }

  /** Na pozadí a ve vypnutém stavu mlčí a pak pokračuje, kde přestala. */
  private sync(): void {
    if (this.on && !document.hidden) this.audio.play().catch(() => {});
    else this.audio.pause();
  }

  private async next(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.ready = false;
    // bez internetu jdou pustit jen skladby stažené dřív, ostatní se přeskočí; když není žádná, zkusí se to zase s dalším kolem
    for (let tries = 0; !this.ready && tries < 2 * TRACKS.length; tries++) {
      if (!this.queue.length) this.queue = shuffled(this.last);
      const name = this.queue.shift()!;
      try {
        const data = await fetchAsset(assetUrl(`music_${name}.mp3`));
        this.last = name;
        URL.revokeObjectURL(this.audio.src);
        this.audio.src = URL.createObjectURL(new Blob([data], { type: 'audio/mpeg' }));
        this.ready = true;
        this.sync();
      } catch (error) {
        console.warn(error);
      }
    }
    this.loading = false;
  }
}

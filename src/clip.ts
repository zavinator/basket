/** Ne youtube-nocookie.com: tam YouTube nepozná přihlášeného diváka a reklamu pustí i předplatitelům Premium. */
const HOST = 'https://www.youtube.com';
/** Jak dlouho se čeká, než přehrávač poprvé odpoví, a jak dlouho na konec ukázky [ms]. */
const NO_ANSWER = 5000;
const TOO_LONG = 40000;

/** Obdélník na obrazovce [px]. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Úsek videa [s] v oficiálním přehrávači YouTube, položeném přes zadané místo obrazovky.
 * Nahrávka není součástí hry, z YouTube se načítá až po klepnutí. `onEnd` se volá právě jednou:
 * po dohrání, po zavření, nebo když přehrávač neodpovídá (do první odpovědi není vidět).
 */
export class Clip {
  private readonly box = Object.assign(document.createElement('div'), { id: 'clip' });
  private readonly frame = document.createElement('iframe');
  private timer: number;

  constructor(video: string, start: number, end: number, private readonly onEnd: () => void) {
    const { box, frame } = this;
    frame.allow = 'autoplay; encrypted-media';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.title = 'Ukázka z YouTube';
    frame.src = `${HOST}/embed/${video}?start=${start}&end=${end}&autoplay=1&playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
    // přehrávač hlásí svůj stav, až když se mu někdo ohlásí jako posluchač
    frame.addEventListener('load', () => frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'clip' }), HOST));
    const button = Object.assign(document.createElement('button'), { textContent: '×', ariaLabel: 'Zavřít ukázku' });
    button.addEventListener('click', this.close);
    box.append(frame, button);
    document.body.append(box);
    addEventListener('message', this.listen);
    this.timer = window.setTimeout(this.close, NO_ANSWER);
  }

  place({ left, top, width, height }: Rect): void {
    Object.assign(this.box.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  }

  readonly close = (): void => {
    if (!this.box.isConnected) return;
    clearTimeout(this.timer);
    removeEventListener('message', this.listen);
    this.box.remove();
    this.onEnd();
  };

  private readonly listen = (e: MessageEvent): void => {
    if (e.source !== this.frame.contentWindow || typeof e.data !== 'string') return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(this.close, TOO_LONG);
    this.box.classList.add('ready');
    const { event, info } = JSON.parse(e.data);
    // stav 0 znamená konec úseku
    if ((event === 'infoDelivery' && info?.playerState === 0) || (event === 'onStateChange' && info === 0)) this.close();
  };
}

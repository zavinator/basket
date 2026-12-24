import type { ImpactKind } from './physics/simulation';

type Clip = 'floor' | 'rim' | 'board' | 'net';
/** Jednotlivé údery v nahrávkách: [začátek, délka] v sekundách. */
const TAKES: Record<Clip, [number, number][]> = {
  floor: [[1.78, 0.52], [2.36, 0.42], [7.77, 0.46], [8.27, 0.36]],
  rim: [[0.14, 0.9], [1.7, 0.9], [3.18, 0.8], [4.54, 0.8], [5.91, 0.8]],
  board: [[0.05, 0.5]],
  net: [[1.62, 0.3], [4.14, 0.42]],
};
const VOLUME: Record<Clip, number> = { floor: 0.9, rim: 0.6, board: 0.8, net: 0.85 };
/** Rychlost [m/s], při které zní úder naplno. */
const LOUDEST = 6;
/** Nejkratší odstup dvou úderů stejného druhu [s]; drnčení na obruči by se jinak slilo. */
const GAP = 0.06;

export type Takes = Record<Clip, AudioBuffer[]>;

export async function loadTakes(path: string): Promise<Takes> {
  const decoder = new OfflineAudioContext(1, 1, 44100);
  const load = async (clip: Clip): Promise<[Clip, AudioBuffer[]]> => {
    const data = await fetch(`${path}sound_${clip}.mp3`).then((r) => r.arrayBuffer());
    const buffer = await decoder.decodeAudioData(data);
    return [clip, TAKES[clip].map(([start, duration]) => cut(buffer, start, duration))];
  };
  return Object.fromEntries(await Promise.all((Object.keys(TAKES) as Clip[]).map(load))) as Takes;
}

/** Vystřihne úder z hlasitějšího kanálu, začne těsně před nárazem a srovná špičku na 1. */
function cut(source: AudioBuffer, start: number, duration: number): AudioBuffer {
  const rate = source.sampleRate;
  let part = new Float32Array();
  let peak = 0;
  for (let c = 0; c < source.numberOfChannels; c++) {
    const channel = source.getChannelData(c).slice(Math.floor(start * rate), Math.floor((start + duration) * rate));
    const loudest = channel.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    if (loudest > peak) [part, peak] = [channel, loudest];
  }
  const onset = part.findIndex((v) => Math.abs(v) > peak * 0.12);
  const samples = part.slice(Math.max(0, onset - Math.floor(0.003 * rate))).map((v) => v / peak);
  const buffer = new AudioBuffer({ length: samples.length, sampleRate: rate });
  buffer.copyToChannel(samples, 0);
  return buffer;
}

/** Přehrává nahrávky podle nárazů v simulaci; hlasitost určuje rychlost nárazu. */
export class Sound {
  private readonly last = new Map<Clip, number>();

  constructor(private readonly ctx: BaseAudioContext, private readonly takes: Takes) {}

  impact(kind: ImpactKind, speed: number): void {
    // náraz do zdi je tlumenější dopad
    if (kind === 'wall') this.play('floor', speed * 0.6, 700);
    else this.play(kind, speed);
  }

  /** Svist míče procházejícího síťkou. */
  net(ballSpeed: number): void {
    this.play('net', ballSpeed * 1.3);
  }

  private play(clip: Clip, speed: number, lowpass?: number): void {
    const { ctx } = this;
    const now = ctx.currentTime;
    const level = VOLUME[clip] * Math.min(1, speed / LOUDEST) ** 1.2;
    if (level < 0.015 || now - (this.last.get(clip) ?? -1) < GAP) return;
    this.last.set(clip, now);

    const options = this.takes[clip];
    const take = options[Math.floor(Math.random() * options.length)];
    const source = ctx.createBufferSource();
    source.buffer = take;
    source.playbackRate.value = 0.96 + Math.random() * 0.08;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, now);
    gain.gain.setValueAtTime(level, now + take.duration * 0.6);
    gain.gain.linearRampToValueAtTime(0, now + take.duration * 0.92);
    let tail: AudioNode = source;
    if (lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = lowpass;
      tail = source.connect(filter);
    }
    tail.connect(gain).connect(ctx.destination);
    source.start(now);
  }
}

import type { ImpactKind } from './physics/simulation';
import { track } from './progress';
import { assetUrl, fetchAsset } from './scene';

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

export async function loadTakes(): Promise<Takes> {
  const decoder = new OfflineAudioContext(1, 1, 44100);
  const load = async (clip: Clip): Promise<[Clip, AudioBuffer[]]> => {
    const buffer = await decoder.decodeAudioData(await track('Stahuji zvuky', 160, fetchAsset(assetUrl(`sound_${clip}.mp3`))));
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

/** Doba, za kterou ozvěna prázdné haly zeslábne o 60 dB [s], a její hlasitost. */
const REVERB_TIME = 1.7;
const REVERB_LEVEL = 0.32;

/** Ozvěna haly: několik prvních odrazů od stěn a za nimi doznívající šum, jehož výšky slábnou rychleji. */
function hallImpulse(rate: number): AudioBuffer {
  const length = Math.round(REVERB_TIME * rate);
  const buffer = new AudioBuffer({ length, sampleRate: rate, numberOfChannels: 2 });
  for (let c = 0; c < 2; c++) {
    const samples = new Float32Array(length);
    let smooth = 0;
    for (let i = Math.round(0.02 * rate); i < length; i++) {
      const t = i / rate;
      smooth += (Math.random() * 2 - 1 - smooth) * (0.12 + 0.5 * Math.exp(-3 * t));
      samples[i] = smooth * Math.exp((-6.9 * t) / REVERB_TIME) * Math.min(1, t / 0.06);
    }
    // zdi, strop a protější čelo
    for (const [distance, level] of [[8, 0.5], [11, 0.45], [16, 0.35], [21, 0.28], [38, 0.2]]) {
      samples[Math.round(((distance + c * 0.7) / 343) * rate)] += level;
    }
    buffer.copyToChannel(samples, c);
  }
  return buffer;
}

/** Přehrává nahrávky podle nárazů v simulaci; hlasitost určuje rychlost nárazu. */
export class Sound {
  private readonly last = new Map<Clip, number>();

  private readonly output: AudioNode;

  constructor(private readonly ctx: BaseAudioContext, private readonly takes: Takes) {
    this.output = ctx.createGain();
    this.output.connect(ctx.destination);
    const reverb = ctx.createConvolver();
    reverb.buffer = hallImpulse(ctx.sampleRate);
    const level = ctx.createGain();
    level.gain.value = REVERB_LEVEL;
    this.output.connect(reverb).connect(level).connect(ctx.destination);
  }

  impact(kind: ImpactKind, speed: number): void {
    // náraz do zdi je tlumenější dopad
    if (kind === 'wall') this.play('floor', speed * 0.6, 700);
    else this.play(kind, speed);
  }

  /** Svist míče procházejícího síťkou. */
  net(ballSpeed: number): void {
    this.play('net', ballSpeed * 1.3);
  }

  /** Rána nohou do míče: plesknutí kůže a hluboké dunění. */
  kick(power: number): void {
    const { ctx } = this;
    this.play('floor', 4 + 4 * power, 1600);
    const now = ctx.currentTime;
    const thud = ctx.createOscillator();
    thud.frequency.setValueAtTime(150, now);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.35 + 0.45 * power, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    thud.connect(gain).connect(this.output);
    thud.start(now);
    thud.stop(now + 0.25);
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
    tail.connect(gain).connect(this.output);
    source.start(now);
  }
}

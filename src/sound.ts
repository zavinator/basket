import { LINES, type Line } from './lines';
import type { ImpactKind } from './physics/simulation';
import { track } from './progress';
import { assetUrl, fetchAsset } from './scene';

type Clip = 'floor' | 'rim' | 'board' | 'net' | 'parrot' | 'shout' | 'laugh' | 'horn';
/** Jednotlivé údery a hlášky v nahrávkách: [začátek, délka] v sekundách. */
const TAKES: Record<Clip, [number, number][]> = {
  floor: [[1.78, 0.52], [2.36, 0.42], [7.77, 0.46], [8.27, 0.36]],
  rim: [[0.14, 0.9], [1.7, 0.9], [3.18, 0.8], [4.54, 0.8], [5.91, 0.8]],
  board: [[0.05, 0.5]],
  net: [[1.62, 0.3], [4.14, 0.42]],
  parrot: [[0, 1.05], [1.15, 1.1], [2.35, 0.9], [3.35, 2.2], [5.65, 0.7], [6.45, 0.8], [7.35, 2.3]],
  shout: LINES.map((line) => line.take),
  laugh: [[0, 4.4], [4.5, 3.65], [8.25, 4.2]],
  horn: [[0, 1.55]],
};
/** Hlasy a klakson zní celé i s tichým začátkem, údery se ořezávají a do ztracena. */
const VOICES = new Set<Clip>(['parrot', 'shout', 'laugh', 'horn']);
const VOLUME: Record<Clip, number> = { floor: 0.9, rim: 0.6, board: 0.8, net: 0.85, parrot: 0.6, shout: 0.5, laugh: 0.3, horn: 0.3 };
/** Rychlost [m/s], při které zní úder naplno. */
const LOUDEST = 6;
/** Nejkratší odstup dvou úderů stejného druhu [s]; drnčení na obruči by se jinak slilo. */
const GAP = 0.06;

export type Takes = Record<Clip, AudioBuffer[]>;

export async function loadTakes(): Promise<Takes> {
  const decoder = new OfflineAudioContext(1, 1, 44100);
  const load = async (clip: Clip): Promise<[Clip, AudioBuffer[]]> => {
    const buffer = await decoder.decodeAudioData(await track('Stahuji zvuky', 160, fetchAsset(assetUrl(`sound_${clip}.mp3`))));
    return [clip, TAKES[clip].map(([start, duration]) => cut(buffer, start, duration, VOICES.has(clip)))];
  };
  return Object.fromEntries(await Promise.all((Object.keys(TAKES) as Clip[]).map(load))) as Takes;
}

/** Vystřihne kus nahrávky z hlasitějšího kanálu a srovná špičku na 1; pokud nemá být `whole`, začne těsně před nárazem. */
function cut(source: AudioBuffer, start: number, duration: number, whole: boolean): AudioBuffer {
  const rate = source.sampleRate;
  let part = new Float32Array();
  let peak = 0;
  for (let c = 0; c < source.numberOfChannels; c++) {
    const channel = source.getChannelData(c).slice(Math.floor(start * rate), Math.floor((start + duration) * rate));
    const loudest = channel.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    if (loudest > peak) [part, peak] = [channel, loudest];
  }
  const onset = whole ? 0 : part.findIndex((v) => Math.abs(v) > peak * 0.12);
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
  private laughed = -1;
  /** Hlasitost poslední hlášky hráče. */
  private voice: GainNode | null = null;
  /** Hlasitost posledního správcova smíchu. */
  private laughter: GainNode | null = null;
  /** Hlasitost posledního klaksonu. */
  private siren: GainNode | null = null;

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
    if (kind === 'wall') this.play('floor', speed * 0.6, { lowpass: 700 });
    else this.play(kind, speed);
  }

  /** Svist míče procházejícího síťkou. */
  net(ballSpeed: number): void {
    this.play('net', ballSpeed * 1.3);
  }

  /** Správce Papoušek řekne hlášku s daným pořadím. */
  parrot(take: number): void {
    this.play('parrot', LOUDEST, { index: take });
  }

  /** Hráč něco zavolá; nedořečenou hlášku tím přeruší a správcův smích překřičí. */
  shout(line: Line): void {
    this.voice?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    this.hush(0.2);
    this.voice = this.play('shout', LOUDEST, { index: LINES.indexOf(line) });
  }

  /** Správce se za dveřmi zasměje, pokaždé jinak než minule. */
  laugh(): void {
    this.hush(0);
    const others = this.takes.laugh.map((_, i) => i).filter((i) => i !== this.laughed);
    this.laughed = others[Math.floor(Math.random() * others.length)];
    this.laughter = this.play('laugh', LOUDEST, { index: this.laughed, delay: 1 });
  }

  /** Klakson časomíry; nedoznělý začne znovu. */
  horn(): void {
    this.siren?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
    this.siren = this.play('horn', LOUDEST);
  }

  /** Ztlumí smích na podíl jeho hlasitosti, i když teprve má začít. */
  private hush(share: number): void {
    const now = this.ctx.currentTime;
    this.laughter?.gain.cancelScheduledValues(now).setTargetAtTime(VOLUME.laugh * share, now, 0.08);
  }

  /** Cvaknutí jističe a při rozsvěcení ťukání startérů. */
  relay(on: boolean): void {
    this.play('board', 2.2, { lowpass: 1400 });
    if (!on) return;
    const { ctx } = this;
    for (let i = 0; i < 9; i++) {
      const at = ctx.currentTime + 0.12 + Math.random() * 1.1;
      const tick = ctx.createOscillator();
      tick.frequency.value = 2600 + 1500 * Math.random();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.05, at);
      gain.gain.exponentialRampToValueAtTime(0.0005, at + 0.035);
      tick.connect(gain).connect(this.output);
      tick.start(at);
      tick.stop(at + 0.04);
    }
  }

  /** Rána nohou do míče: plesknutí kůže a hluboké dunění. */
  kick(power: number): void {
    const { ctx } = this;
    this.play('floor', 4 + 4 * power, { lowpass: 1600 });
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

  private play(clip: Clip, speed: number, { lowpass, index, delay = 0 }: { lowpass?: number; index?: number; delay?: number } = {}): GainNode | null {
    const { ctx } = this;
    const now = ctx.currentTime + delay;
    const level = VOLUME[clip] * Math.min(1, speed / LOUDEST) ** 1.2;
    // hláška má bublinu, takže zazní vždycky
    if (level < 0.015 || (!VOICES.has(clip) && now - (this.last.get(clip) ?? -1) < GAP)) return null;
    this.last.set(clip, now);

    const options = this.takes[clip];
    const take = options[index ?? Math.floor(Math.random() * options.length)];
    const source = ctx.createBufferSource();
    source.buffer = take;
    // klakson má pořád stejný tón
    if (clip !== 'horn') source.playbackRate.value = 0.96 + Math.random() * 0.08;
    const gain = ctx.createGain();
    // hlasitost platí hned, aby ji `hush` mohl ztlumit, i když zvuk teprve začne
    gain.gain.value = level;
    gain.gain.setValueAtTime(level, now);
    if (!VOICES.has(clip)) {
      gain.gain.setValueAtTime(level, now + take.duration * 0.6);
      gain.gain.linearRampToValueAtTime(0, now + take.duration * 0.92);
    }
    let tail: AudioNode = source;
    if (lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = lowpass;
      tail = source.connect(filter);
    }
    tail.connect(gain).connect(this.output);
    source.start(now);
    return gain;
  }
}

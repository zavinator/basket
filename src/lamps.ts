import { Color, CylinderGeometry, DirectionalLight, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector2, Vector3, type Scene, type WebGLRenderer } from 'three';
import type { Sky } from './daylight';
import { LAMPS, SWITCHED, type LightTotals } from './hall';

/** Kolik svítí okruh zářivek, který se dá zhasnout (0 až 1), a světlo za okny; sdílejí je všechny materiály haly. */
export const lighting = {
  lit: { value: 1 },
  sky: { value: new Vector3(1, 1, 1) },
  lightScale: { value: new Vector2() },
};
/** Zářivky a okna jsou ve vrcholech zvlášť, zhasnutí i denní doba proto mění jen jedno číslo. */
export const LIGHT_PARS = `
attribute vec4 lamps;
attribute vec4 windows;
uniform float lit;
uniform vec3 sky;
uniform vec2 lightScale;
varying vec3 vLight;`;
export const LIGHT_MAIN = `
vLight = lamps.rgb * lamps.rgb * lightScale.x * mix(lamps.a, 1.0, lit) + windows.rgb * windows.rgb * lightScale.y * sky;`;

const GLOW = new Color(16, 15.6, 14.6);
const OFF = new Color(0.16, 0.16, 0.17);
const ENVIRONMENT = 0.75;
const EXPOSURE = 1.28;
/** O kolik si oči v šeru přivyknou a za jak dlouho [s]. */
const ADAPT = 1.45;
const ADAPT_TIME = 1.2;
/** Zářivky zhasínají po řadách [s]. */
const ROW_DELAY = 0.13;
/** Za jak dlouho po rozsvícení už trubice hoří klidně [s]; každá naskočí jindy. */
const WARM = 0.5;
const STRIKE = [0.1, 0.9];

/** Zářivky pod stropem; okruh `SWITCHED` umí zhasnout a s blikáním startérů zase naskočit. */
export class Lamps {
  on = true;
  private readonly tubes: InstancedMesh;
  private readonly brightness = LAMPS.map(() => 1);
  /** Kdy která zářivka po přepnutí zhasne nebo naskočí [s]. */
  private readonly delays = LAMPS.map(() => 0);
  private time = Infinity;
  private readonly suns: { light: DirectionalLight; intensity: number }[];
  private readonly tint = new Color();

  constructor(private readonly scene: Scene, private readonly renderer: WebGLRenderer, private readonly totals: LightTotals) {
    this.tubes = new InstancedMesh(new CylinderGeometry(0.018, 0.018, 1, 8), new MeshBasicMaterial(), LAMPS.length * 2);
    const m = new Matrix4();
    const along = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
    LAMPS.forEach((l, i) => [-0.06, 0.06].forEach((dx, k) => {
      this.tubes.setMatrixAt(i * 2 + k, m.compose(new Vector3(l.x + dx, l.y + 0.02, l.z), along, new Vector3(1, l.length, 1)));
      this.tubes.setColorAt(i * 2 + k, GLOW);
    }));
    scene.add(this.tubes);
    this.suns = scene.children.filter((o) => o instanceof DirectionalLight).map((light) => ({ light, intensity: light.intensity }));
    lighting.lightScale.value.fromArray(totals.scales);
    renderer.toneMappingExposure = EXPOSURE;
    this.apply();
  }

  setSky(sky: Sky): void {
    lighting.sky.value.fromArray(sky);
    this.apply();
  }

  switch(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.time = 0;
    const rows = [...new Set(LAMPS.filter(SWITCHED).map((l) => l.z))];
    LAMPS.forEach((l, i) => (this.delays[i] = on ? STRIKE[0] + Math.random() * (STRIKE[1] - STRIKE[0]) : rows.indexOf(l.z) * ROW_DELAY));
  }

  /** Pracuje jen chvíli po přepnutí, jinak nestojí nic. */
  update(dt: number): void {
    if (this.time > 6) return;
    this.time += dt;
    let sum = 0;
    let count = 0;
    LAMPS.forEach((l, i) => {
      if (!SWITCHED(l)) return;
      const t = this.time - this.delays[i];
      const now = this.on ? strike(t) : t < 0 ? 1 : 0;
      sum += now;
      count++;
      if (now === this.brightness[i]) return;
      this.brightness[i] = now;
      this.tint.lerpColors(OFF, GLOW, now);
      for (const k of [0, 1]) this.tubes.setColorAt(i * 2 + k, this.tint);
      this.tubes.instanceColor!.needsUpdate = true;
    });
    // jednotlivá bliknutí se v osvětlení haly slijí, aby neblikal celý obraz
    lighting.lit.value += (sum / count - lighting.lit.value) * (1 - Math.exp(-14 * dt));
    if (Math.abs(sum / count - lighting.lit.value) < 0.002) lighting.lit.value = sum / count;
    const exposure = EXPOSURE * (this.on ? 1 : 1 + (ADAPT - 1) * (1 - this.level(0)));
    this.renderer.toneMappingExposure += (exposure - this.renderer.toneMappingExposure) * (1 - Math.exp(-dt / ADAPT_TIME));
    this.apply();
  }

  /** Kolik světla zbývá na hřišti pod košem, když okruh svítí na `lit`. */
  private level(lit: number): number {
    const { lamps, windows, share } = this.totals;
    const sky = lighting.sky.value;
    const day = windows * (sky.x + sky.y + sky.z) / 3;
    return (lamps * (share + (1 - share) * lit) + day) / (lamps + day);
  }

  /** Hráče, míč a koš osvětlují světla se stíny a okolí haly. */
  private apply(): void {
    const level = this.level(lighting.lit.value);
    this.scene.environmentIntensity = ENVIRONMENT * level;
    for (const { light, intensity } of this.suns) light.intensity = intensity * level;
  }

  /** Udělá `work`, jako by svítilo všechno. */
  fully(work: () => void): void {
    const { value } = lighting.lit;
    lighting.lit.value = 1;
    this.apply();
    work();
    lighting.lit.value = value;
    this.apply();
  }
}

/** Studená zářivka dvakrát krátce blikne, pak naskočí a dohřeje se. */
function strike(t: number): number {
  if (t < 0) return 0;
  if (t < WARM) return (t > 0.02 && t < 0.07) || (t > 0.2 && t < 0.28) ? 0.7 : 0.03;
  return Math.min(1, 0.75 + 0.5 * (t - WARM));
}

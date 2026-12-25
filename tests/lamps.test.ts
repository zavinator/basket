import { DirectionalLight, Scene, type WebGLRenderer } from 'three';
import { expect, test } from 'vitest';
import { Lamps, lighting } from '../src/lamps';

test('okruh zářivek zhasne, zůstane zhasnutý a po rozsvícení je vše jako předtím', () => {
  const scene = new Scene();
  const sun = new DirectionalLight('#fff', 2);
  scene.add(sun);
  const renderer = {} as WebGLRenderer;
  const lamps = new Lamps(scene, renderer, { scales: [1, 1], lamps: 3, windows: 1, share: 0.2 });
  lamps.setSky([0, 0, 0]);
  const state = () => [lighting.lit.value, sun.intensity, scene.environmentIntensity, renderer.toneMappingExposure];
  const run = (seconds: number) => {
    const course: number[] = [];
    for (let t = 0; t < seconds; t += 1 / 60) {
      lamps.update(1 / 60);
      course.push(lighting.lit.value);
    }
    return course;
  };
  const before = state();
  lamps.switch(false);
  run(10);
  expect(lighting.lit.value).toBe(0);
  expect(sun.intensity).toBeCloseTo(0.4);
  // ve dne pomáhají okna
  lamps.setSky([1, 1, 1]);
  expect(sun.intensity).toBeCloseTo(0.8);
  lamps.setSky([0, 0, 0]);

  lamps.switch(true);
  const course = run(10);
  // startéry blikají, ale jas celé haly mezi snímky neskáče
  expect(Math.max(...course.slice(1).map((v, i) => Math.abs(v - course[i])))).toBeLessThan(0.15);
  state().forEach((v, i) => expect(v).toBeCloseTo(before[i], 1));
  expect(lighting.lit.value).toBe(1);
});

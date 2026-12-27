import { expect, test, vi } from 'vitest';
import { Shooter } from '../src/shooter';
import { STYLES } from '../src/styles';

// scéna se při načtení ptá na dotykový displej
vi.hoisted(() => vi.stubGlobal('matchMedia', () => ({ matches: false })));

/** Střelec bez modelu: počítá se jen časování. */
function timing(): Shooter {
  const shooter = new Shooter();
  Object.assign(shooter, { pose() {}, follow() {} });
  return shooter;
}

test('míč odletí, i když snímek skončí přesně ve chvíli vypuštění', () => {
  const shooter = timing();
  for (const style of Object.values(STYLES)) {
    Object.assign(shooter, { style });
    for (let start = 0; start < 300; start++) {
      shooter.reset();
      shooter.press();
      // prohlížeč udává čas snímku na desetiny milisekundy
      const at = (frame: number) => Math.round(20000 + start * 7.3 + (frame * 10000) / 60) / 10;
      let released = false;
      for (let frame = 1; frame < 120 && !released; frame++) {
        if (frame === 24) shooter.shoot({ speed: 7, elevation: 0.9, azimuth: 0, backspin: 0 });
        released = shooter.update((at(frame) - at(frame - 1)) / 1000) !== null;
      }
      expect(released).toBe(true);
    }
  }
});

test('kop nezruší snímek, ve kterém neuplynul žádný čas', () => {
  const shooter = timing();
  shooter.reset();
  shooter.startKick();
  shooter.update(0);
  expect(shooter.kicking).toBe(true);
});

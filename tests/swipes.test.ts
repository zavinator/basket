import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DIFFICULTIES, listenForSwipes, SPOTS, type SpotName } from '../src/input';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Displej vysoký 800 px, tah smí začít od x = 300 doprava. */
function screen(spot: SpotName = 'free') {
  const listeners: Record<string, (e: unknown) => void> = {};
  const element = { clientHeight: 800, setPointerCapture() {}, addEventListener: (type: string, f: (e: unknown) => void) => (listeners[type] = f) };
  const log: string[] = [];
  let travelled = 0;
  let delay = 0;
  const swipes = listenForSwipes(element as unknown as HTMLElement, () => DIFFICULTIES.medium, () => SPOTS[spot], {
    aims: ({ x }) => x >= 300,
    onPress: (samples, aimed, late) => {
      delay = late;
      log.push(aimed ? 'míří' : 'klepe');
      pressed = samples;
    },
    onMove: () => {},
    onShoot: (_, timedOut, late) => {
      log.push(timedOut ? 'hod po limitu' : 'hod');
      delay = late;
    },
    onCancel: () => {
      log.push('zrušeno');
      travelled = Math.hypot(pressed[pressed.length - 1].x - pressed[0].x, pressed[pressed.length - 1].y - pressed[0].y);
    },
  });
  let pressed: { x: number; y: number }[] = [];
  let time = 0;
  const send = (type: string, pointerId: number, x: number, y: number, wait = 16, timeStamp?: number) => {
    vi.advanceTimersByTime(wait);
    listeners[`pointer${type}`]({ pointerId, clientX: x, clientY: y, button: 0, timeStamp: timeStamp ?? (time += wait) });
  };
  const swipe = (id: number, x: number) => {
    send('down', id, x, 700);
    for (let i = 1; i <= 5; i++) send('move', id, x, 700 - i * 54);
    send('up', id, x, 430);
  };
  return { swipes, log, send, swipe, travelled: () => travelled, delay: () => delay };
}

test('hází jen tah, který začal u ukazatele; skončit smí kdekoli', () => {
  const { swipe, send, log, swipes } = screen();
  swipe(1, 100);
  expect(log).toEqual(['klepe', 'zrušeno']);
  swipe(2, 350);
  expect(log.slice(2)).toEqual(['míří', 'hod']);
  send('down', 3, 310, 700);
  expect(swipes.down).toBe(true);
  send('move', 3, 250, 560);
  send('up', 3, 200, 430);
  expect(log.slice(4)).toEqual(['míří', 'hod']);
  expect(swipes.down).toBe(false);
});

test('prst opřený o displej jinde hod nezablokuje a jeho zvednutí ho nezruší', () => {
  const { swipe, send, log, swipes } = screen();
  send('down', 1, 50, 600);
  expect(swipes.down).toBe(false);
  swipe(2, 350);
  expect(log).toEqual(['klepe', 'míří', 'hod']);
  send('up', 1, 50, 600);
  expect(log.length).toBe(3);

  send('down', 1, 50, 600);
  send('down', 2, 350, 700);
  send('move', 2, 350, 600);
  send('up', 1, 50, 600);
  send('up', 2, 350, 430);
  expect(log.slice(3)).toEqual(['klepe', 'míří', 'hod']);
});

test('rozdělaný tah další prst nepřevezme', () => {
  const { send, log } = screen();
  send('down', 1, 350, 700);
  send('move', 1, 350, 600);
  send('down', 2, 360, 700);
  send('down', 3, 50, 700);
  send('move', 2, 360, 100);
  send('up', 2, 360, 100);
  send('up', 1, 350, 430);
  expect(log).toEqual(['míří', 'hod']);
});

test('pomalé tažení mimo ukazatel není u trojky klepnutí a u ukazatele začíná tah až po ležení prstu', () => {
  const { send, log, travelled } = screen('three');
  send('down', 1, 50, 300);
  for (let i = 1; i <= 20; i++) send('move', 1, 50 + i * 5, 300, 50);
  send('move', 1, 150, 300, 500);
  send('up', 1, 150, 300);
  expect(log).toEqual(['klepe', 'zrušeno']);
  expect(travelled()).toBe(100);
  send('down', 2, 350, 700);
  send('move', 2, 350, 698, 500);
  for (let i = 1; i <= 5; i++) send('move', 2, 350, 698 - i * 54);
  send('up', 2, 350, 428);
  expect(log.slice(2)).toEqual(['míří', 'hod']);
});

test('limit na tah běží dál a pauza rozdělaný tah zruší', () => {
  const { send, log, swipes } = screen();
  send('down', 1, 350, 700);
  send('move', 1, 350, 600);
  vi.advanceTimersByTime(DIFFICULTIES.medium.limit);
  expect(log).toEqual(['míří', 'hod po limitu']);
  send('up', 1, 350, 430);
  expect(log.length).toBe(2);
  send('down', 2, 350, 700);
  swipes.cancel();
  expect(log.slice(2)).toEqual(['míří', 'zrušeno']);
  send('up', 2, 350, 430);
  expect(log.length).toBe(4);
});

test('hra pozná, před jakou dobou prst dopadl a kdy se zvedl', () => {
  const { send, log, delay } = screen();
  send('down', 1, 350, 700, 16, performance.now() + 16 - 20);
  expect(delay()).toBeCloseTo(0.02, 6);
  send('move', 1, 350, 560);
  const sent = performance.now() + 16;
  send('up', 1, 350, 430, 16, sent - 30);
  expect(log).toEqual(['míří', 'hod']);
  expect(delay()).toBeCloseTo(0.03, 6);
});

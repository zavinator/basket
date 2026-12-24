import { it } from 'vitest';
import { checkMap } from './map';

it('mapa úspěšnosti 1° až 3°', () => checkMap(1, 3, 4), 30000);

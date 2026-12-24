import { it } from 'vitest';
import { checkMap } from './map';

it('mapa úspěšnosti -3° až -1°', () => checkMap(-3, -1, 4), 30000);

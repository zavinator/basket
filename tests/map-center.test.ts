import { it } from 'vitest';
import { checkMap } from './map';

it('mapa úspěšnosti -0.5° až 0.5°', () => checkMap(-0.5, 0.5, 12), 30000);

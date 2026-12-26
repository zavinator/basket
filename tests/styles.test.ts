import { expect, test } from 'vitest';
import { hurried, STYLES } from '../src/styles';

test('při hře na čas žádný styl hráče nezdrží', () => {
  const ready = ({ toDip, dwell, toSet }: (typeof STYLES)['cepa']) => toDip + dwell + toSet;
  for (const style of Object.values(STYLES)) expect(ready(hurried(style))).toBeLessThanOrEqual(ready(STYLES.cepa) + 0.011);
  expect(hurried(STYLES.cepa)).toEqual(STYLES.cepa);
});

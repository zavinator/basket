/** Poloha haly: Český Brod. */
const LATITUDE = 50.07;
const LONGITUDE = 14.86;
const RAD = Math.PI / 180;

/** Výška slunce nad obzorem [°], přesnost je zhruba desetina stupně. */
export function sunAltitude(date: Date): number {
  const days = date.getTime() / 86400000 - 10957.5; // od 1. 1. 2000 12:00 UTC
  const anomaly = (357.528 + 0.9856003 * days) * RAD;
  const ecliptic = (280.46 + 0.9856474 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const tilt = 23.439 * RAD;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic));
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic));
  const hour = (280.46062 + 360.98564737 * days + LONGITUDE) * RAD - ascension;
  return Math.asin(Math.sin(LATITUDE * RAD) * Math.sin(declination) + Math.cos(LATITUDE * RAD) * Math.cos(declination) * Math.cos(hour)) / RAD;
}

export type Sky = [red: number, green: number, blue: number];
/** Světlo za okny podle výšky slunce [°], jako násobek jasného dne: noc, soumrak, nízké slunce, den. */
const SKY: [altitude: number, sky: Sky][] = [
  [-10, [0.004, 0.006, 0.012]],
  [-5, [0.04, 0.06, 0.12]],
  [0, [0.36, 0.33, 0.38]],
  [8, [0.8, 0.7, 0.62]],
  [18, [1, 1, 1]],
];

/** Denní doby, které si hráč může vybrat místo té skutečné, a výška slunce při nich [°]. */
export const DAYTIMES = {
  auto: { label: 'podle času', altitude: null },
  day: { label: 'den', altitude: 40 },
  dusk: { label: 'soumrak', altitude: -1 },
  night: { label: 'noc', altitude: -20 },
} as const;
export type Daytime = keyof typeof DAYTIMES;

export function skyLight(date: Date, daytime: Daytime = 'auto'): Sky {
  const altitude = DAYTIMES[daytime].altitude ?? sunAltitude(date);
  const next = SKY.findIndex(([a]) => a > altitude);
  if (next === 0) return SKY[0][1];
  if (next < 0) return SKY[SKY.length - 1][1];
  const [[a0, low], [a1, high]] = [SKY[next - 1], SKY[next]];
  return low.map((v, i) => v + ((high[i] - v) * (altitude - a0)) / (a1 - a0)) as Sky;
}

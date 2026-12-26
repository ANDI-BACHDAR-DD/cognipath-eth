/** Emerald up to 1 person per m², amber at 2.5, crimson from 4. Smooth in between. */
const STOPS: readonly (readonly [density: number, r: number, g: number, b: number])[] = [[1, 52, 211, 153], [2.5, 251, 191, 36], [4, 225, 29, 72]];

export function densityColor(density: number, alpha = 1): string {
  const last = STOPS.length - 1;
  let i = 0;
  while (i < last - 1 && density > STOPS[i + 1]![0]) i++;
  const [from, to] = [STOPS[i]!, STOPS[i + 1]!];
  const t = Math.max(0, Math.min(1, (density - from[0]) / (to[0] - from[0])));
  const mix = (k: 1 | 2 | 3) => Math.round(from[k] + (to[k] - from[k]) * t);
  return `rgb(${mix(1)} ${mix(2)} ${mix(3)} / ${alpha})`;
}

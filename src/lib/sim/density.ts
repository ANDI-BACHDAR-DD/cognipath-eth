import { SIM } from "./constants";

/**
 * Local density after Helbing, Johansson and Al-Abideen (2007): every person counts with exp(−d²/R²) / (πR²).
 * Next to a wall it is too low, because nobody stands behind the wall.
 */
export class DensityMap {
  readonly cols: number;
  readonly rows: number;
  readonly values: Float32Array;
  peak = 0;

  constructor(width: number, height: number, readonly cell = 1) {
    this.cols = Math.ceil(width / cell);
    this.rows = Math.ceil(height / cell);
    this.values = new Float32Array(this.cols * this.rows);
  }
  update(x: Float64Array, y: Float64Array, present: Uint8Array) {
    const { cols, rows, cell, values } = this;
    const [r2, reach] = [SIM.kernel ** 2, 2.3 * SIM.kernel];
    const scale = 1 / (Math.PI * r2);
    values.fill(0);
    for (let i = 0; i < present.length; i++) {
      if (!present[i]) continue;
      const [px, py] = [x[i]!, y[i]!];
      for (let j = Math.max(0, Math.floor((py - reach) / cell)); j <= Math.min(rows - 1, Math.floor((py + reach) / cell)); j++) {
        for (let k = Math.max(0, Math.floor((px - reach) / cell)); k <= Math.min(cols - 1, Math.floor((px + reach) / cell)); k++) {
          const [dx, dy] = [(k + 0.5) * cell - px, (j + 0.5) * cell - py];
          values[j * cols + k]! += scale * Math.exp(-(dx * dx + dy * dy) / r2);
        }
      }
    }
    this.peak = 0;
    for (const v of values) if (v > this.peak) this.peak = v;
  }
  at(x: number, y: number) {
    const i = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.cell)));
    const j = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.cell)));
    return this.values[j * this.cols + i]!;
  }
}

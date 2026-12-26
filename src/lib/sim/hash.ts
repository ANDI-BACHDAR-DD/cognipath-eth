/** Finds neighbours without comparing everyone with everyone: people are sorted into square cells, so a query looks at nine of them. */
export class SpatialHash {
  readonly cols: number;
  readonly rows: number;
  private readonly start: Int32Array;
  private readonly order: Int32Array;
  private readonly cellOf: Int32Array;

  constructor(width: number, height: number, private readonly cell: number, capacity: number) {
    this.cols = Math.max(1, Math.ceil(width / cell));
    this.rows = Math.max(1, Math.ceil(height / cell));
    this.start = new Int32Array(this.cols * this.rows + 1);
    this.order = new Int32Array(capacity);
    this.cellOf = new Int32Array(capacity);
  }
  private index(x: number, y: number) {
    const cx = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.cell)));
    const cy = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.cell)));
    return cy * this.cols + cx;
  }
  /** Counting sort, in time proportional to the number of people. Those with present[i] = 0 are left out. */
  rebuild(x: Float64Array, y: Float64Array, present: Uint8Array) {
    const { start, order, cellOf } = this;
    start.fill(0);
    for (let i = 0; i < present.length; i++) if (present[i]) { const c = this.index(x[i]!, y[i]!); cellOf[i] = c; start[c + 1]!++; }
    for (let c = 1; c < start.length; c++) start[c]! += start[c - 1]!;
    // Filled from the back, so that start ends up pointing at the first of each cell again.
    for (let c = start.length - 1; c > 0; c--) start[c] = start[c - 1]!;
    for (let i = 0; i < present.length; i++) if (present[i]) order[start[cellOf[i]! + 1]!++] = i;
    start[0] = 0;
  }
  /** Calls visit for everyone in the nine cells around a point. Callers check the distance themselves. */
  around(x: number, y: number, visit: (other: number) => void) {
    const cx = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.cell)));
    const cy = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.cell)));
    for (let gy = Math.max(0, cy - 1); gy <= Math.min(this.rows - 1, cy + 1); gy++) {
      const from = this.start[gy * this.cols + Math.max(0, cx - 1)]!;
      const to = this.start[gy * this.cols + Math.min(this.cols - 1, cx + 1) + 1]!;
      for (let k = from; k < to; k++) visit(this.order[k]!);
    }
  }
}

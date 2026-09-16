/** A bounded fixed-step clock. Rendering may run at any refresh rate. */
export class SimulationClock {
  private remainder = 0;
  constructor(readonly step = 1 / 120, readonly maxDelta = 0.1) {}
  advance(delta: number, tick: (dt: number) => void) {
    this.remainder += Math.max(0, Math.min(delta, this.maxDelta));
    while (this.remainder + 1e-10 >= this.step) {
      tick(this.step);
      this.remainder -= this.step;
    }
  }
  reset() { this.remainder = 0; }
  get alpha() { return Math.max(0, Math.min(1, this.remainder / this.step)); }
}

export function randomStream(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

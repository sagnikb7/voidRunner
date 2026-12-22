export interface TelemetrySample {
  t: number;
  speed: number;
  alt: number;
}

const MAX_SAMPLES = 60;
const SAMPLE_INTERVAL = 0.25;

/** Session-only debrief data, accumulated from completed physics steps. */
export class FlightRecord {
  seconds = 0;
  distance = 0;
  peakSpeed = 0;
  highestAltitude = 0;
  recharges = 0;
  private samples: TelemetrySample[] = [];
  private nextSampleAt = 0;

  advance(dt: number, distance: number, speedKmh: number, altitude: number) {
    this.seconds += dt;
    this.distance += distance;
    this.peakSpeed = Math.max(this.peakSpeed, speedKmh);
    this.highestAltitude = Math.max(this.highestAltitude, altitude);

    if (this.seconds >= this.nextSampleAt) {
      this.samples.push({ t: this.seconds, speed: speedKmh, alt: altitude });
      this.nextSampleAt = this.seconds + SAMPLE_INTERVAL;
      // Keep memory bounded by decimating evenly on long flights.
      if (this.samples.length > MAX_SAMPLES) {
        this.samples = this.samples.filter((_, i) => i % 2 === 0 || i === this.samples.length - 1);
      }
    }
  }

  snapshot() {
    return { seconds: this.seconds, distance: this.distance, peakSpeed: this.peakSpeed, highestAltitude: this.highestAltitude, recharges: this.recharges };
  }

  telemetry(): TelemetrySample[] {
    return this.samples.map(s => ({ ...s }));
  }
}

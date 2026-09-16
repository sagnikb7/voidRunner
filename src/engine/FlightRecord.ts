/** Session-only debrief data, accumulated from completed physics steps. */
export class FlightRecord {
  seconds = 0;
  distance = 0;
  peakSpeed = 0;
  highestAltitude = 0;
  recharges = 0;

  advance(dt: number, distance: number, speedKmh: number, altitude: number) {
    this.seconds += dt;
    this.distance += distance;
    this.peakSpeed = Math.max(this.peakSpeed, speedKmh);
    this.highestAltitude = Math.max(this.highestAltitude, altitude);
  }

  snapshot() {
    return { seconds: this.seconds, distance: this.distance, peakSpeed: this.peakSpeed, highestAltitude: this.highestAltitude, recharges: this.recharges };
  }
}

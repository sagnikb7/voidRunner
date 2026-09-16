/** Smooth onset at the configured fraction of absolute top speed. */
export function speedBuffetEnvelope(speed: number, maximum: number, onset = .85): number {
  if (maximum <= 0 || onset >= 1) return 0;
  const t = Math.max(0, Math.min(1, (speed / maximum - onset) / (1 - onset)));
  return t * t * (3 - 2 * t);
}

/** Frame-rate independent intensity easing; applied to the rendered craft only. */
export function easeSpeedBuffet(current: number, target: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-6 * Math.max(0, dt)));
}

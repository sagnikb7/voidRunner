/** Presentation-only choreography; does not modify flight physics or stored upgrades. */
export function previewFlightMotion(time: number) {
  const phase = ((time % 24) + 24) % 24;
  const smooth = (a: number, b: number, value: number) => {
    const x = Math.max(0, Math.min(1, (value - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
  const boost = smooth(6, 9, phase) * (1 - smooth(12, 17, phase));
  return {
    boost,
    speed: 2 + boost * 20,
    roll: (Math.sin(time * .52) * 6.5 + Math.sin(time * 2.3) * (0.4 + boost * 1.1)) * Math.PI / 180,
    pitch: (Math.sin(time * .37) * 1.5 + Math.sin(time * 1.7) * .5) * Math.PI / 180,
    y: Math.sin(time * .65) * .22,
    z: Math.sin(time * .31) * .4 + boost * .6,
  };
}

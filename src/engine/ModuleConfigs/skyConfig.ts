// A single art direction for sky, terrain haze and distant celestial bodies.
const skyConfig = {
  seed: 7129,
  radius: 2600,
  zenith: '#111d3d',
  middle: '#52577b',
  horizon: '#b88779',
  ground: '#776778',
  sunColor: '#ffe0b5',
  sunStrength: 1,
  sunAngularRadius: 0.016,
  cloudStrength: 0.045,
  cloudScale: 1,
  cloudCoverage: 0.52,
  cloudOffset: [0, 0, 0] as [number, number, number],
  hazeDensity: 0.0035,
  stars: { count: 1400, radius: 2400, brightness: 0.55 },
  planet: {
    position: [520, 500, 1500] as [number, number, number],
    radius: 215,
    detail: 3,
    tilt: -0.32,
    rotationSpeed: 0.006, // radians per second; the body rotates, the sky does not.
    lowColor: '#728ba0',
    highColor: '#c4ad92',
    atmosphere: '#9acbdc',
    ringInner: 1.3,
    ringOuter: 1.95,
    ringOpacity: 0.58,
  },
  moon: {
    position: [-550, 390, 1850] as [number, number, number],
    radius: 65,
    lowColor: '#74768a',
    highColor: '#d0bdac',
  },
};
export default skyConfig;

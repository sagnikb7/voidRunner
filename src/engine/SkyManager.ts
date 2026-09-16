import * as THREE from 'three';
import { createWorld, WorldProfile } from './WorldProfile';
import { randomStream } from './Simulation';

const noise = `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x),
                   mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x),
                   mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
  }
`;
const vertex = `
  varying vec3 vPosition;
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vPosition = position;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/** Camera-relative scenery, with fixed world bearings and explicit GPU ownership. */
export class SkyManager {
  readonly group = new THREE.Group();
  private planet: THREE.Mesh;
  private cfg: WorldProfile['sky'];
  private sunDirection: THREE.Vector3;

  constructor(scene: THREE.Scene, world: WorldProfile = createWorld(7129)) {
    this.cfg = world.sky;
    this.sunDirection = new THREE.Vector3(...world.lighting.position).normalize();
    this.group.name = 'Alien dusk sky';
    this.group.add(this.createAtmosphere(), this.createStars());
    const system = new THREE.Group();
    system.position.set(...this.cfg.planet.position);
    system.rotation.z = this.cfg.planet.tilt;
    this.planet = this.createBody(this.cfg.planet.radius, this.cfg.planet.lowColor, this.cfg.planet.highColor, true);
    system.add(this.planet, this.createLimb());
    if (this.cfg.rings) system.add(this.createRings());
    this.group.add(system);
    const moon = this.createBody(this.cfg.moon.radius, this.cfg.moon.lowColor, this.cfg.moon.highColor, false);
    moon.position.set(...this.cfg.moon.position);
    moon.rotation.z = 0.4;
    this.group.add(moon);
    scene.add(this.group);
  }

  private createAtmosphere() {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: {
        zenith: { value: new THREE.Color(this.cfg.zenith) }, middle: { value: new THREE.Color(this.cfg.middle) },
        horizon: { value: new THREE.Color(this.cfg.horizon) }, ground: { value: new THREE.Color(this.cfg.ground) },
        sunColor: { value: new THREE.Color(this.cfg.sunColor).multiplyScalar(this.cfg.sunStrength) }, sunDirection: { value: this.sunDirection },
        sunRadius: { value: this.cfg.sunAngularRadius }, cloudStrength: { value: this.cfg.cloudStrength },
        cloudScale: { value: this.cfg.cloudScale }, cloudCoverage: { value: this.cfg.cloudCoverage },
        cloudOffset: { value: new THREE.Vector3(...this.cfg.cloudOffset) },
      },
      vertexShader: vertex,
      fragmentShader: `
        varying vec3 vPosition;
        uniform vec3 zenith, middle, horizon, ground, sunColor, sunDirection;
        uniform float sunRadius, cloudStrength, cloudScale, cloudCoverage;
        uniform vec3 cloudOffset;
        ${noise}
        void main() {
          vec3 d = normalize(vPosition);
          float elevation = max(d.y, 0.0);
          vec3 sky = mix(horizon, middle, smoothstep(0.0, 0.35, elevation));
          sky = mix(sky, zenith, smoothstep(0.12, 0.85, elevation));
          sky = mix(ground, sky, smoothstep(-0.25, 0.025, d.y));
          float facing = max(dot(d, sunDirection), 0.0);
          sky += sunColor * pow(facing, 10.0) * 0.16;
          sky += sunColor * pow(facing, 180.0) * 0.24;
          float disc = smoothstep(cos(sunRadius * 1.25), cos(sunRadius), facing) * smoothstep(-0.02, 0.0, sunDirection.y);
          sky += sunColor * disc * 2.5;
          // Sparse, stretched cirrus. Fixed world direction avoids seams and swimming.
          vec3 cloudPos = d * vec3(5.0, 28.0, 5.0) * cloudScale + cloudOffset;
          float cloud = noise3(cloudPos) * 0.7 + noise3(cloudPos * 2.1) * 0.3;
          float wisps = smoothstep(cloudCoverage, cloudCoverage + 0.26, cloud);
          float veil = smoothstep(0.08, 0.25, d.y) * (1.0 - smoothstep(0.4, 0.7, d.y));
          sky += mix(middle, sunColor, pow(facing, 4.0)) * wisps * veil * cloudStrength;
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(this.cfg.radius, 32, 16), material);
    dome.name = 'Procedural planetary atmosphere';
    dome.renderOrder = -1000;
    return dome;
  }

  private createStars() {
    const random = randomStream(this.cfg.seed);
    const positions: number[] = [], colors: number[] = [];
    const color = new THREE.Color();
    for (let i = 0; i < this.cfg.stars.count; i++) {
      const y = 0.12 + random() * 0.88;
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(1 - y * y);
      positions.push(Math.cos(angle) * radius * this.cfg.stars.radius, y * this.cfg.stars.radius, Math.sin(angle) * radius * this.cfg.stars.radius);
      color.set(random() > 0.8 ? '#ffe0bb' : '#bccfed');
      color.multiplyScalar(THREE.MathUtils.smoothstep(y, 0.12, 0.65) * (0.25 + random() * 0.75));
      colors.push(color.r, color.g, color.b);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const stars = new THREE.Points(geometry, new THREE.PointsMaterial({ vertexColors: true, size: 1.3, sizeAttenuation: false, transparent: true, blending: THREE.AdditiveBlending, opacity: this.cfg.stars.brightness, depthWrite: false, fog: false }));
    stars.name = 'Altitude-faded stars';
    return stars;
  }

  private createBody(radius: number, low: string, high: string, banded: boolean) {
    const geometry = new THREE.SphereGeometry(radius, 48, 32);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        lowColor: { value: new THREE.Color(low) }, highColor: { value: new THREE.Color(high) },
        sunDirection: { value: this.sunDirection }, haze: { value: new THREE.Color(this.cfg.middle) },
        horizon: { value: new THREE.Color(this.cfg.horizon) }, zenith: { value: new THREE.Color(this.cfg.zenith) },
        sunColor: { value: new THREE.Color(this.cfg.sunColor).multiplyScalar(this.cfg.sunStrength) },
        hazeDepth: { value: this.cfg.celestialHaze },
        banded: { value: banded ? 1 : 0 },
      },
      vertexShader: vertex,
      fragmentShader: `
        varying vec3 vPosition, vNormal, vWorld;
        uniform vec3 lowColor, highColor, sunDirection, haze, horizon, zenith, sunColor;
        uniform float banded, hazeDepth;
        ${noise}
        void main() {
          vec3 p = normalize(vPosition);
          float distortion = noise3(p * 5.0) * 1.6;
          float bands = 0.5 + sin(p.y * 28.0 + distortion) * 0.23 + sin(p.y * 67.0 + distortion) * 0.09;
          float mineral = noise3(p * 5.0) * 0.75 + noise3(p * 18.0) * 0.25;
          float storm = exp(-pow((p.x - 0.35) * 9.0, 2.0) - pow((p.y + 0.22) * 18.0, 2.0));
          float craters = smoothstep(0.42, 0.48, noise3(p * 20.0)) - smoothstep(0.5, 0.57, noise3(p * 20.0));
          float pattern = mix(mineral + craters * 0.1, bands - storm * 0.2, banded);
          vec3 surface = mix(lowColor, highColor, pattern);
          float light = max(dot(normalize(vNormal), sunDirection), 0.0);
          vec3 lit = surface * (mix(0.14, 0.07, banded) + light * 1.05);
          // The local atmosphere softens the silhouette without making the night side emissive.
          vec3 viewDirection = normalize(vWorld - cameraPosition);
          float elevation = max(viewDirection.y, 0.0);
          vec3 air = mix(horizon, haze, smoothstep(0.0, 0.35, elevation));
          air = mix(air, zenith, smoothstep(0.12, 0.85, elevation));
          float facing = max(dot(viewDirection, sunDirection), 0.0);
          air += sunColor * (pow(facing, 10.0) * 0.16 + pow(facing, 180.0) * 0.24);
          float extinction = clamp(hazeDepth * (0.42 + 0.58 * exp(-elevation * 3.0)), 0.0, 0.88);
          gl_FragColor = vec4(mix(lit, air, extinction), 1.0);
        }
      `,
    });
    const body = new THREE.Mesh(geometry, material);
    body.name = banded ? 'Banded ringed planet' : 'Mineral moon';
    return body;
  }

  private createRings() {
    const inner = this.cfg.planet.radius * this.cfg.planet.ringInner;
    const outer = this.cfg.planet.radius * this.cfg.planet.ringOuter;
    const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, this.cfg.planet.tilt));
    orientation.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    const localSun = this.sunDirection.clone().applyQuaternion(orientation.invert());
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
      uniforms: {
        inner: { value: inner }, outer: { value: outer }, opacity: { value: this.cfg.planet.ringOpacity },
        tint: { value: new THREE.Color('#bfb7af') }, sunLocal: { value: localSun }, bodyRadius: { value: this.cfg.planet.radius },
        horizon: { value: new THREE.Color(this.cfg.horizon) }, middle: { value: new THREE.Color(this.cfg.middle) },
        zenith: { value: new THREE.Color(this.cfg.zenith) }, hazeDepth: { value: this.cfg.celestialHaze },
        sunColor: { value: new THREE.Color(this.cfg.sunColor).multiplyScalar(this.cfg.sunStrength) }, sunDirection: { value: this.sunDirection },
      },
      vertexShader: vertex,
      fragmentShader: `
        varying vec3 vPosition, vWorld;
        uniform float inner, outer, opacity;
        uniform vec3 tint, sunLocal;
        uniform float bodyRadius;
        uniform vec3 horizon, middle, zenith, sunColor, sunDirection;
        uniform float hazeDepth;
        void main() {
          float t = (length(vPosition.xy) - inner) / (outer - inner);
          float edges = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.9, 1.0, t));
          float gap = 1.0 - smoothstep(0.01, 0.025, abs(t - 0.56));
          float bands = 0.72 + 0.18 * sin(t * 42.0);
          float along = dot(vPosition, sunLocal);
          float distanceToRay = sqrt(max(0.0, dot(vPosition,vPosition) - along * along));
          float shadow = (1.0 - smoothstep(bodyRadius * 0.94, bodyRadius * 1.04, distanceToRay)) * (1.0 - step(0.0, along));
          vec3 d = normalize(vWorld - cameraPosition);
          float elevation = max(d.y, 0.0);
          vec3 air = mix(horizon, middle, smoothstep(0.0, 0.35, elevation));
          air = mix(air, zenith, smoothstep(0.12, 0.85, elevation));
          float facing = max(dot(d, sunDirection), 0.0);
          air += sunColor * (pow(facing, 10.0) * 0.16 + pow(facing, 180.0) * 0.24);
          float extinction = clamp(hazeDepth * (0.42 + 0.58 * exp(-elevation * 3.0)), 0.0, 0.88);
          vec3 lit = tint * (0.4 + bands * 0.3) * (1.0 - shadow * 0.85);
          gl_FragColor = vec4(mix(lit, air, extinction), edges * (1.0 - gap * 0.92) * opacity);
        }
      `,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96, 1), material);
    ring.rotation.x = Math.PI / 2;
    ring.name = 'Dust rings';
    return ring;
  }

  private createLimb() {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { tint: { value: new THREE.Color(this.cfg.planet.atmosphere) }, sunDirection: { value: this.sunDirection } },
      vertexShader: vertex,
      fragmentShader: `
        varying vec3 vNormal, vWorld;
        uniform vec3 tint, sunDirection;
        void main() {
          vec3 n = normalize(vNormal);
          float rim = pow(1.0 - abs(dot(n, normalize(cameraPosition - vWorld))), 3.0);
          float daylight = 0.15 + 0.85 * max(dot(n, sunDirection), 0.0);
          gl_FragColor = vec4(tint, rim * daylight * 0.14);
        }
      `,
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(this.cfg.planet.radius * 1.025, 48, 24), material);
    shell.name = 'Planet atmosphere limb';
    return shell;
  }

  update(cameraPosition: THREE.Vector3, dt: number) {
    this.group.position.copy(cameraPosition);
    this.planet.rotation.y += this.cfg.planet.rotationSpeed * dt;
  }

  dispose() {
    this.group.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
        object.geometry.dispose();
        (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose());
      }
    });
    this.group.removeFromParent();
  }
}

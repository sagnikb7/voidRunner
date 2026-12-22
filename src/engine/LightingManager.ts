import * as THREE from 'three';
import { CONFIG } from './constants';
import { createWorld, TimeOfDay, WorldProfile } from './WorldProfile';

interface MoodRig {
  keyScale: number;
  hemiIntensity: number;
  ambientIntensity: number;
  fillIntensity: number;
  rimIntensity: number;
  envIntensity: number;
  exposure: number;
}

const MOOD_RIGS: Record<TimeOfDay, MoodRig> = {
  Daylight:      { keyScale: 1.15, hemiIntensity: 0.48, ambientIntensity: 0.05, fillIntensity: 0.28, rimIntensity: 0.24, envIntensity: 0.72, exposure: 1.12 },
  'Golden hour': { keyScale: 1.72, hemiIntensity: 0.40, ambientIntensity: 0.04, fillIntensity: 0.28, rimIntensity: 0.42, envIntensity: 0.82, exposure: 1.18 },
  Dawn:          { keyScale: 1.45, hemiIntensity: 0.42, ambientIntensity: 0.05, fillIntensity: 0.26, rimIntensity: 0.36, envIntensity: 0.78, exposure: 1.16 },
  Twilight:      { keyScale: 0.75, hemiIntensity: 0.40, ambientIntensity: 0.06, fillIntensity: 0.24, rimIntensity: 0.24, envIntensity: 0.52, exposure: 1.05 },
  Night:         { keyScale: 0.78, hemiIntensity: 0.30, ambientIntensity: 0.08, fillIntensity: 0.18, rimIntensity: 0.22, envIntensity: 0.36, exposure: 0.98 },
};

/**
 * LightingManager: Owns world sun/planetlight, atmospheric 3-point rig, and procedural sky IBL.
 * ShipModel owns local thruster spill.
 *
 * Lights managed here:
 *   - Primary key (DirectionalLight + soft shadows): sun during lit hours, or planetlight/moonlight at Twilight/Night
 *   - Hemisphere bounce (sky-to-darkened-ground gradient)
 *   - Chromatic low-level ambient (eliminates chalky white shadow washout)
 *   - Counter-azimuth cool sky fill (true warm-key / cool-fill facet separation)
 *   - Horizon silhouette rim light (separates ship & ridges from atmospheric haze)
 *   - Procedural PMREM sky environment map (gives metallic & clearcoat ship surfaces authentic sky reflections)
 */
export class LightingManager {
  /** Primary directional key — sun in daylight/dawn/golden hour, planetlight at twilight/night. */
  readonly sun: THREE.DirectionalLight;
  /** Time-of-day tuned ACES tone-mapping exposure for the renderer. */
  readonly recommendedExposure: number;
  private offset: THREE.Vector3;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private readonly keyDirection: THREE.Vector3;
  private readonly keyColor: THREE.Color;
  private readonly keyIntensity: number;

  public update(position: THREE.Vector3) {
    this.sun.position.copy(position).add(this.offset);
    this.sun.target.position.copy(position);
    this.sun.target.updateMatrixWorld();
  }

  public dispose() {
    this.sun.shadow.dispose();
    if (this.envRT) {
      if (this.scene.environment === this.envRT.texture) {
        this.scene.environment = null;
      }
      this.envRT.dispose();
      this.envRT = null;
    }
  }

  constructor(
    private scene: THREE.Scene,
    private world: WorldProfile = createWorld(7129),
    renderer?: THREE.WebGLRenderer,
  ) {
    const time = world.conditions.timeOfDay;
    const rig = MOOD_RIGS[time] ?? MOOD_RIGS.Daylight;
    this.recommendedExposure = rig.exposure;

    const isNocturnal = time === 'Night' || time === 'Twilight';
    if (isNocturnal) {
      // Align nocturnal key light with the visible ringed planet's azimuth, elevated cleanly so
      // it sculpts ridge shadows without hitting the grazing mirror angle on level aircraft wings.
      const planetPos = new THREE.Vector3(...world.sky.planet.position).normalize();
      planetPos.y = Math.max(planetPos.y, 0.58);
      planetPos.normalize();
      this.keyDirection = planetPos;
      this.offset = planetPos.clone().multiplyScalar(480);
      this.keyColor = new THREE.Color(time === 'Night' ? '#9ec2ef' : '#d8a8be');
      this.keyIntensity = rig.keyScale;
    } else {
      this.offset = new THREE.Vector3(...world.lighting.position);
      this.keyDirection = this.offset.clone().normalize();
      this.keyColor = new THREE.Color(world.lighting.color);
      // Enrich golden hour & dawn warmth so overcast/high-cloud worlds still read distinctly golden.
      if (time === 'Golden hour') this.keyColor.lerp(new THREE.Color('#ffaa4d'), 0.45);
      else if (time === 'Dawn') this.keyColor.lerp(new THREE.Color('#ffc08c'), 0.25);
      this.keyIntensity = Math.max(0.95, world.lighting.intensity) * rig.keyScale;
    }

    this.sun = this.createPrimarySun();
    this.createAtmosphericRig(rig);
    if (renderer) {
      this.envRT = this.createSkyEnvironment(renderer, rig.envIntensity, isNocturnal);
      this.scene.environment = this.envRT.texture;
    }
  }

  // ── Primary key (sun or nocturnal planetlight) ────────────────────────────
  private createPrimarySun(): THREE.DirectionalLight {
    const cfg = CONFIG.visuals.lighting.sun;
    const sun = new THREE.DirectionalLight(this.keyColor, this.keyIntensity);
    sun.position.copy(this.offset);
    sun.castShadow = this.keyIntensity > 0;

    const shadowMapSize = Math.max(cfg.shadowMapSize, 2048);
    const shadowBounds = Math.max(cfg.shadowBounds, 240);
    sun.shadow.mapSize.width  = shadowMapSize;
    sun.shadow.mapSize.height = shadowMapSize;
    sun.shadow.camera.left    = -shadowBounds;
    sun.shadow.camera.right   =  shadowBounds;
    sun.shadow.camera.top     =  shadowBounds;
    sun.shadow.camera.bottom  = -shadowBounds;
    sun.shadow.camera.near    =  cfg.shadowNear;
    sun.shadow.camera.far     =  Math.max(cfg.shadowFar, 950);
    sun.shadow.bias           = -0.0004;
    sun.shadow.normalBias     =  0.35;

    this.scene.add(sun);
    this.scene.add(sun.target);
    return sun;
  }

  // ── Time-of-day atmospheric bounce, counter-fill & rim rig ────────────────
  private createAtmosphericRig(rig: MoodRig): void {
    const time = this.world.conditions.timeOfDay;
    const isNight = time === 'Night';

    // 1. Hemisphere bounce: sky overhead, darkened terrain bounce below so shadows hold depth.
    const hemiSky = new THREE.Color(isNight ? '#4a6890' : this.world.lighting.sky);
    if (time === 'Golden hour' || time === 'Dawn') {
      // Cool the sky bounce slightly against the warm sun key for classic warm/cool contrast.
      hemiSky.lerp(new THREE.Color(this.world.sky.zenith), 0.35);
    }
    const hemiGround = new THREE.Color(isNight ? '#0e1726' : this.world.lighting.ground);
    hemiGround.multiplyScalar(isNight ? 1.0 : 0.58);
    this.scene.add(new THREE.HemisphereLight(hemiSky, hemiGround, rig.hemiIntensity));

    // 2. Subtle chromatic ambient (never pure white) so deep shadows keep atmospheric hue.
    const ambientColor = new THREE.Color(isNight ? '#1b2c47' : this.world.sky.middle);
    this.scene.add(new THREE.AmbientLight(ambientColor, rig.ambientIntensity * this.world.lighting.ambientScale));

    // 3. Counter-azimuth sky fill: opposite the key horizontally for sculptural low-poly facets.
    const fillColor = new THREE.Color(isNight ? '#4d6f99' : this.world.sky.middle)
      .lerp(new THREE.Color(this.world.sky.zenith), 0.38);
    const fill = new THREE.DirectionalLight(fillColor, rig.fillIntensity);
    fill.position.set(-this.keyDirection.x * 220, 95, -this.keyDirection.z * 220);
    this.scene.add(fill);

    // 4. Horizon rim / backlight: cross-angled from the opposite horizontal side of the key so it
    // carves ship silhouette and forward ridges from fog without stacking specular hotspots with the key.
    const rimColor = new THREE.Color(isNight ? '#7ea9de' : this.world.sky.horizon);
    if (time === 'Golden hour') rimColor.lerp(new THREE.Color('#ffbe73'), 0.45);
    else if (time === 'Dawn') rimColor.lerp(new THREE.Color('#ffcca0'), 0.35);
    const rim = new THREE.DirectionalLight(rimColor, rig.rimIntensity);
    rim.position.set(-this.keyDirection.x * 180, 65, 220);
    this.scene.add(rim);
  }

  // ── Procedural Sky PMREM Environment Map (IBL) ────────────────────────────
  private createSkyEnvironment(
    renderer: THREE.WebGLRenderer,
    envIntensity: number,
    isNocturnal: boolean,
  ): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    const sky = this.world.sky;
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        zenith:    { value: new THREE.Color(sky.zenith) },
        middle:    { value: new THREE.Color(sky.middle) },
        horizon:   { value: new THREE.Color(sky.horizon) },
        ground:    { value: new THREE.Color(sky.ground).multiplyScalar(0.55) },
        keyColor:  { value: this.keyColor.clone() },
        keyDir:    { value: this.keyDirection.clone() },
        hotspot:   { value: isNocturnal ? 0.18 : 0.48 },
        intensity: { value: envIntensity },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 zenith, middle, horizon, ground, keyColor, keyDir;
        uniform float hotspot, intensity;
        void main() {
          vec3 d = normalize(vDir);
          float elev = max(d.y, 0.0);
          vec3 col = mix(horizon, middle, smoothstep(0.0, 0.35, elev));
          col = mix(col, zenith, smoothstep(0.12, 0.85, elev));
          col = mix(ground, col, smoothstep(-0.22, 0.04, d.y));
          float facing = max(dot(d, keyDir), 0.0);
          // Restrained atmospheric lobe + controlled specular glint (stays below bloom blowout).
          col += keyColor * (pow(facing, 10.0) * 0.28 + pow(facing, 64.0) * hotspot);
          gl_FragColor = vec4(col * intensity, 1.0);
        }
      `,
    });

    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    envScene.add(new THREE.Mesh(domeGeo, mat));
    const renderTarget = pmrem.fromScene(envScene, 0.04);

    domeGeo.dispose();
    mat.dispose();
    pmrem.dispose();
    return renderTarget;
  }
}

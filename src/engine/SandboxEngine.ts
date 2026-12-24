import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CONFIG } from './constants';
import { Upgrades } from './PersistenceService';
import { ShipController } from './ShipController';
import { SimulationClock } from './Simulation';
import { SandboxInputSnapshot, SandboxTutorial, SandboxTutorialState } from './SandboxTutorial';

export interface SandboxStats {
  speedKmh: number;
  mode: 'Cruise' | 'Brake' | 'Boost';
  boosting: boolean;
  tutorial: SandboxTutorialState;
}

const FLOOR_Y = -70;
const FLOOR_SAFE_MIN_Y = FLOOR_Y + 18;
const MARKER_SPACING = 240;
const MARKER_GRID_RADIUS = 3; // 7×7 scrolling range pylons around ship

/**
 * Crash-free aerospace test range for new pilot orientation:
 * clean gradient skybox, simple matte flat floor, and sparse physical range markers.
 * Runs the real ShipController, SimulationClock, chase camera, and BoostSound.
 */
export class SandboxEngine {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private outputPass = new OutputPass();
  private clock = new THREE.Clock();
  private simulation = new SimulationClock();
  private ship: ShipController;
  private tutorial = new SandboxTutorial();
  private keys: Record<string, boolean> = {};
  private envRT: THREE.WebGLRenderTarget | null = null;
  private floorTexture: THREE.CanvasTexture | null = null;

  private skyDome: THREE.Mesh;
  private floorMesh: THREE.Mesh;
  private markersGroup: THREE.Group;
  private speedLines: THREE.Points;
  private speedLinePositions: Float32Array;
  private speedLineVelocities: Float32Array;

  private previousPosition = new THREE.Vector3();
  private previousQuaternion = new THREE.Quaternion();
  private renderPosition = new THREE.Vector3();
  private renderQuaternion = new THREE.Quaternion();
  private lastRenderPosition = new THREE.Vector3();
  private cameraTravel = new THREE.Vector3();
  private physicalPosition = new THREE.Vector3();
  private physicalQuaternion = new THREE.Quaternion();

  private _idealCamPos = new THREE.Vector3();
  private _shipUpVec = new THREE.Vector3();
  private _camLookAt = new THREE.Vector3();
  private _fwd = new THREE.Vector3();
  private statsTimer = 0;
  private disposed = false;

  public onUpdateStats?: (stats: SandboxStats) => void;

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys[e.key.toLowerCase()] = true;
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.key.toLowerCase()] = false;
  };
  private onBlur = () => {
    this.keys = {};
  };
  private onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  };

  constructor(container: HTMLElement, upgrades: Upgrades, options?: { invertWSPitch?: boolean }) {
    const { camera, visuals } = CONFIG;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xb8cad8);
    this.scene.fog = new THREE.FogExp2(0xc2d2df, 0.00085);

    this.camera = new THREE.PerspectiveCamera(camera.fov, window.innerWidth / window.innerHeight, camera.near, camera.far);
    this.renderer = new THREE.WebGLRenderer({ antialias: false });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, camera.pixelRatioCap));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    // Clean daylight 3-point rig + skybox PMREM IBL
    this.setupLighting();

    // Smooth gradient skybox dome (no stars, no planets)
    this.skyDome = this.buildSkyDome();
    this.scene.add(this.skyDome);

    // Simple matte proving-ground floor (infinite scrolling via world-snapped UVs/position)
    this.floorMesh = this.buildFloor();
    this.scene.add(this.floorMesh);

    // Sparse physical range markers (slender pylons with soft beacon caps)
    this.markersGroup = this.buildRangeMarkers();
    this.scene.add(this.markersGroup);

    // Subtle airflow speed lines
    const { points, positions, velocities } = this.buildSpeedLines();
    this.speedLines = points;
    this.speedLinePositions = positions;
    this.speedLineVelocities = velocities;
    this.scene.add(this.speedLines);

    // Real ShipController (authentic flight physics + BoostSound)
    this.ship = new ShipController(upgrades, options?.invertWSPitch ?? false);
    this.ship.group.position.set(0, 0, 0);
    this.scene.add(this.ship.group);

    this.previousPosition.copy(this.ship.group.position);
    this.previousQuaternion.copy(this.ship.group.quaternion);
    this.renderPosition.copy(this.ship.group.position);
    this.renderQuaternion.copy(this.ship.group.quaternion);
    this.lastRenderPosition.copy(this.ship.group.position);

    const [ox, oy, oz] = camera.offset;
    const [lx, ly, lz] = camera.lookAtOffset;
    this.camera.position.set(ox, oy, oz);
    this.camera.lookAt(lx, ly, lz);

    // Post-processing (matching GameEngine bloom envelope)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth / 2)), Math.max(1, Math.floor(window.innerHeight / 2))),
      visuals.bloom.baseStrength * 0.85,
      visuals.bloom.radius,
      visuals.bloom.threshold
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
  }

  private setupLighting() {
    const hemi = new THREE.HemisphereLight(0xbdd5ea, 0x7a8590, 0.72);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff5e6, 2.1);
    sun.position.set(160, 220, 110);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0x8db6d8, 0.45);
    fill.position.set(-140, 60, -100);
    this.scene.add(fill);

    // Procedural skybox PMREM IBL so metallic/clearcoat hull panels reflect the clean daylight sky
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const envMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        top: { value: new THREE.Color(0x466d94) },
        mid: { value: new THREE.Color(0xb8cad8) },
        low: { value: new THREE.Color(0x7c868f) },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 top; uniform vec3 mid; uniform vec3 low;
        varying vec3 vDir;
        void main(){
          float y = clamp(vDir.y, -1.0, 1.0);
          vec3 c = y >= 0.0 ? mix(mid, top, pow(y, 0.6)) : mix(mid, low, pow(-y, 0.5));
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    });
    const envMesh = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), envMat);
    envScene.add(envMesh);
    this.envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRT.texture;
    envMesh.geometry.dispose();
    envMat.dispose();
    pmrem.dispose();
  }

  private buildSkyDome(): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        zenith: { value: new THREE.Color(0x3a6188) },
        mid: { value: new THREE.Color(0x88adc9) },
        horizon: { value: new THREE.Color(0xc4d3df) },
        ground: { value: new THREE.Color(0xaab5be) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 zenith;
        uniform vec3 mid;
        uniform vec3 horizon;
        uniform vec3 ground;
        varying vec3 vDir;
        void main() {
          float y = clamp(vDir.y, -1.0, 1.0);
          vec3 col;
          if (y >= 0.0) {
            col = mix(horizon, mid, smoothstep(0.0, 0.28, y));
            col = mix(col, zenith, smoothstep(0.24, 0.88, y));
          } else {
            col = mix(horizon, ground, smoothstep(0.0, 0.25, -y));
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 20), mat);
  }

  private buildFloor(): THREE.Mesh {
    // Subtle matte proving-ground surface with faint tarmac/salt-flat seams (no neon grid)
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#aeb7bf';
      ctx.fillRect(0, 0, 256, 256);
      // Soft matte variation
      ctx.fillStyle = '#a6b0b8';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillRect(128, 128, 128, 128);
      // Very faint surface expansion seam
      ctx.strokeStyle = 'rgba(72, 86, 98, 0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 254, 254);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(40, 40);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.floorTexture = tex;

    const geo = new THREE.PlaneGeometry(4800, 4800);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.92,
      metalness: 0.02,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = FLOOR_Y;
    return mesh;
  }

  private buildRangeMarkers(): THREE.Group {
    const group = new THREE.Group();
    const count = (MARKER_GRID_RADIUS * 2 + 1) ** 2;

    // Slender dark-slate range poles anchored on the floor + subtle amber beacon tips
    const poleGeo = new THREE.CylinderGeometry(0.55, 1.0, 28, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4956, roughness: 0.72, metalness: 0.2 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, count);

    const baseGeo = new THREE.CylinderGeometry(2.6, 3.4, 1.6, 6);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x566470, roughness: 0.85, metalness: 0.1 });
    const bases = new THREE.InstancedMesh(baseGeo, baseMat, count);

    const capGeo = new THREE.OctahedronGeometry(1.7, 0);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xe69b4c,
      emissive: 0xe69b4c,
      emissiveIntensity: 0.9,
      roughness: 0.35,
    });
    const caps = new THREE.InstancedMesh(capGeo, capMat, count);

    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let gx = -MARKER_GRID_RADIUS; gx <= MARKER_GRID_RADIUS; gx++) {
      for (let gz = -MARKER_GRID_RADIUS; gz <= MARKER_GRID_RADIUS; gz++) {
        const x = gx * MARKER_SPACING + 120; // offset from x=0 flight centerline so ship never clips a pylon at spawn
        const z = gz * MARKER_SPACING;

        dummy.position.set(x, FLOOR_Y + 0.8, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bases.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(x, FLOOR_Y + 14, z);
        dummy.updateMatrix();
        poles.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(x, FLOOR_Y + 29.5, z);
        dummy.updateMatrix();
        caps.setMatrixAt(idx, dummy.matrix);

        idx++;
      }
    }
    bases.instanceMatrix.needsUpdate = true;
    poles.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;

    group.add(bases, poles, caps);
    return group;
  }

  private buildSpeedLines() {
    const { speedLines: cfg } = CONFIG.visuals;
    const positions = new Float32Array(cfg.count * 3);
    const velocities = new Float32Array(cfg.count);
    for (let i = 0; i < cfg.count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * cfg.spreadX;
      positions[i * 3 + 1] = (Math.random() - 0.5) * cfg.spreadY;
      positions[i * 3 + 2] = (Math.random() - 0.5) * cfg.spreadZ;
      velocities[i] = 1 + Math.random() * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: cfg.size,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    return { points: new THREE.Points(geo, mat), positions, velocities };
  }

  private readInputs(): SandboxInputSnapshot {
    return {
      pitch: !!(this.keys.w || this.keys.s || this.keys.arrowup || this.keys.arrowdown),
      bank: !!(this.keys.a || this.keys.d || this.keys.arrowleft || this.keys.arrowright),
      rudder: !!(this.keys.q || this.keys.e),
      brake: !!this.keys[' '],
      nos: !!this.keys.shift,
    };
  }

  private updateSpeedLines(dt: number) {
    const { speedLines: cfg } = CONFIG.visuals;
    const shipPos = this.renderPosition;
    const shipDir = this._fwd.set(0, 0, 1).applyQuaternion(this.renderQuaternion);
    const mat = this.speedLines.material as THREE.PointsMaterial;
    mat.opacity = Math.min(cfg.maxOpacity, 0.05 + this.ship.motionIntensity * 0.2);

    const posAttr = this.speedLines.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cfg.count; i++) {
      const ix = i * 3;
      const move = this.speedLineVelocities[i] * (1 + this.ship.motionIntensity * 2.5) * (dt * 60);
      this.speedLinePositions[ix] -= shipDir.x * move;
      this.speedLinePositions[ix + 1] -= shipDir.y * move;
      this.speedLinePositions[ix + 2] -= shipDir.z * move;

      const dx = this.speedLinePositions[ix] - shipPos.x;
      const dy = this.speedLinePositions[ix + 1] - shipPos.y;
      const dz = this.speedLinePositions[ix + 2] - shipPos.z;
      if (dx * dx + dy * dy + dz * dz > cfg.respawnDistance * cfg.respawnDistance) {
        this.speedLinePositions[ix] = shipPos.x + shipDir.x * cfg.zCullOffset + (Math.random() - 0.5) * cfg.spreadX;
        this.speedLinePositions[ix + 1] = shipPos.y + shipDir.y * cfg.zCullOffset + (Math.random() - 0.5) * cfg.spreadY;
        this.speedLinePositions[ix + 2] = shipPos.z + shipDir.z * cfg.zCullOffset + (Math.random() - 0.5) * cfg.spreadZ;
      }
    }
    posAttr.needsUpdate = true;
  }

  public animate() {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.1);

    const tutorialState = this.tutorial.update(dt, this.readInputs());

    this.simulation.advance(dt, (step) => {
      this.previousPosition.copy(this.ship.group.position);
      this.previousQuaternion.copy(this.ship.group.quaternion);
      this.ship.update(step * 60);

      // Crash-free floor cushion: never hit the ground; gently keep the craft above the proving floor
      if (this.ship.group.position.y < FLOOR_SAFE_MIN_Y) {
        this.ship.group.position.y = FLOOR_SAFE_MIN_Y;
      }
    });
    const alpha = this.simulation.alpha;

    this.renderPosition.lerpVectors(this.previousPosition, this.ship.group.position, alpha);
    this.renderQuaternion.copy(this.previousQuaternion).slerp(this.ship.group.quaternion, alpha);
    this.cameraTravel.subVectors(this.renderPosition, this.lastRenderPosition);
    this.lastRenderPosition.copy(this.renderPosition);

    // Keep skybox centered on camera; snap floor & range markers modulo spacing for an infinite test range
    this.skyDome.position.copy(this.renderPosition);
    const tileStep = 4800 / 40; // 120 units per floor texture repeat
    this.floorMesh.position.set(
      Math.round(this.renderPosition.x / tileStep) * tileStep,
      FLOOR_Y,
      Math.round(this.renderPosition.z / tileStep) * tileStep
    );
    this.markersGroup.position.set(
      Math.round(this.renderPosition.x / MARKER_SPACING) * MARKER_SPACING,
      0,
      Math.round(this.renderPosition.z / MARKER_SPACING) * MARKER_SPACING
    );

    // Chase camera (matching GameEngine offset, lookAt, and dynamic speed FOV)
    const { camera: camCfg, speed } = CONFIG;
    const [ox, oy, oz] = camCfg.offset;
    const [lx, ly, lz] = camCfg.lookAtOffset;

    this._idealCamPos.set(ox, oy, oz).applyQuaternion(this.renderQuaternion).add(this.renderPosition);
    if (this._idealCamPos.y < FLOOR_Y + 4) this._idealCamPos.y = FLOOR_Y + 4;
    const camLerp = 1 - Math.pow(1 - camCfg.lerp, dt * 60);
    this.camera.position.add(this.cameraTravel);
    this.camera.position.lerp(this._idealCamPos, camLerp);
    if (this.camera.position.y < FLOOR_Y + 3) this.camera.position.y = FLOOR_Y + 3;

    this._shipUpVec.set(0, 1, 0).applyQuaternion(this.renderQuaternion);
    this.camera.up.lerp(this._shipUpVec, camLerp);
    this._camLookAt.set(lx, ly, lz).applyQuaternion(this.renderQuaternion).add(this.renderPosition);
    this.camera.lookAt(this._camLookAt);

    const speedRatio = THREE.MathUtils.clamp((this.ship.currentSpeed - speed.min) / (speed.max - speed.min), 0, 1);
    const targetFov = camCfg.fov + speedRatio * (camCfg.maxFov - camCfg.fov);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.pow(1 - 0.1, dt * 60));
    this.camera.updateProjectionMatrix();

    this.bloomPass.strength = CONFIG.visuals.bloom.baseStrength * 0.85 + speedRatio * CONFIG.visuals.bloom.speedBoost;
    this.updateSpeedLines(dt);

    // Render with interpolated transform, then restore physical transform
    this.physicalPosition.copy(this.ship.group.position);
    this.physicalQuaternion.copy(this.ship.group.quaternion);
    this.ship.group.position.copy(this.renderPosition);
    this.ship.group.quaternion.copy(this.renderQuaternion);
    try {
      this.composer.render();
    } finally {
      this.ship.group.position.copy(this.physicalPosition);
      this.ship.group.quaternion.copy(this.physicalQuaternion);
    }

    this.statsTimer += dt;
    if (this.statsTimer >= 0.05) {
      this.statsTimer = 0;
      const speedKmh = Math.round(this.ship.currentSpeed * CONFIG.shipControls.forwardScale * 60 * 3.6);
      const mode: SandboxStats['mode'] = this.ship.isThrusting ? 'Boost' : this.keys[' '] ? 'Brake' : 'Cruise';
      this.onUpdateStats?.({
        speedKmh,
        mode,
        boosting: this.ship.isThrusting,
        tutorial: tutorialState,
      });
    }
  }

  public setInvertWSPitch(enabled: boolean): void {
    this.ship.setInvertWSPitch(enabled);
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);

    this.ship.dispose();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.LineSegments) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m?.dispose();
      }
    });
    this.floorTexture?.dispose();
    this.envRT?.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

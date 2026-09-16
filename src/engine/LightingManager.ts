import * as THREE from 'three';
import { CONFIG } from './constants';
import { createWorld, WorldProfile } from './WorldProfile';

/**
 * LightingManager: Owns world sun and ambient lighting; ShipModel owns local thruster spill.
 *
 * Lights managed here:
 *   - Primary sun (DirectionalLight + shadow) — same bearing as the sky's visible sun
 *   - Preset lights (HemisphereLight, AmbientLight, fill DirectionalLight) — set once from activePreset
 *
 * Terrain generation does not mutate the atmosphere or light rig.
 */
export class LightingManager {
  /** Primary sun — color/bearing/intensity from WorldProfile; shadow budget from lightConfig. */
  readonly sun: THREE.DirectionalLight;
  private offset: THREE.Vector3;

  public update(position: THREE.Vector3) {
    this.sun.position.copy(position).add(this.offset);
    this.sun.target.position.copy(position);
    this.sun.target.updateMatrixWorld();
  }

  public dispose() { this.sun.shadow.dispose(); }

  constructor(private scene: THREE.Scene, private world: WorldProfile = createWorld(7129)) {
    this.offset = new THREE.Vector3(...world.lighting.position);
    this.sun = this.createPrimarySun();
    this.createPresetLights();
  }

  // ── Primary sun ────────────────────────────────────────────────────────────
  private createPrimarySun(): THREE.DirectionalLight {
    const cfg = CONFIG.visuals.lighting.sun;
    const sun = new THREE.DirectionalLight(this.world.lighting.color, this.world.lighting.intensity);
    sun.position.copy(this.offset);
    sun.castShadow = this.world.lighting.intensity > 0;
    sun.shadow.mapSize.width  = cfg.shadowMapSize;
    sun.shadow.mapSize.height = cfg.shadowMapSize;
    sun.shadow.camera.left   = -cfg.shadowBounds;
    sun.shadow.camera.right  =  cfg.shadowBounds;
    sun.shadow.camera.top    =  cfg.shadowBounds;
    sun.shadow.camera.bottom = -cfg.shadowBounds;
    sun.shadow.camera.near   =  cfg.shadowNear;
    sun.shadow.camera.far    =  cfg.shadowFar;
    this.scene.add(sun);
    this.scene.add(sun.target);
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.2;
    return sun;
  }

  // ── Preset-based fill / ambient / hemisphere ────────────────────────────────
  private createPresetLights(): void {
    const lighting = CONFIG.visuals.lighting;
    const p = lighting.presets[lighting.activePreset];

    const hemi = new THREE.HemisphereLight(this.world.lighting.sky, this.world.lighting.ground, p.hemiIntensity);
    this.scene.add(hemi);

    this.scene.add(new THREE.AmbientLight(p.ambientColor, p.ambientIntensity * this.world.lighting.ambientScale));

    const fill = new THREE.DirectionalLight(this.world.lighting.fill, p.fillIntensity);
    fill.position.set(p.fillPosition[0], p.fillPosition[1], p.fillPosition[2]);
    this.scene.add(fill);
  }

}

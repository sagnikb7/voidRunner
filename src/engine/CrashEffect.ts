import * as THREE from 'three';

export interface CrashPalette {
  hullColor?: THREE.ColorRepresentation;
  accentColor?: THREE.ColorRepresentation;
  terrainColor?: THREE.ColorRepresentation;
}

/**
 * Bounded, low-poly destructive impact burst; owns and releases every GPU resource.
 * Combines aircraft hull wreckage, shattered terrain rock slabs, molten sparks,
 * expanding shockwave, fireball core, and billowing impact smoke.
 */
export class CrashEffect {
  readonly group = new THREE.Group();
  // Keep child indices 0 (debris) and 4 (flash) stable for engine regression tests.
  private readonly debrisMaterial = new THREE.MeshStandardMaterial({ color: 0x778795, roughness: .82, flatShading: true, transparent: true });
  private readonly debrisGeometry = new THREE.TetrahedronGeometry(.42);
  private readonly debris = new THREE.InstancedMesh(this.debrisGeometry, this.debrisMaterial, 24);
  private readonly sparkMaterial = new THREE.MeshBasicMaterial({ color: 0xffc16c, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly sparkGeometry = new THREE.TetrahedronGeometry(.22, 0);
  private readonly sparks = new THREE.InstancedMesh(this.sparkGeometry, this.sparkMaterial, 26);
  private readonly smokeMaterial = new THREE.MeshBasicMaterial({ color: 0x383e46, transparent: true, opacity: .45, depthWrite: false });
  private readonly smokeGeometry = new THREE.IcosahedronGeometry(.75, 0);
  private readonly smoke = new THREE.InstancedMesh(this.smokeGeometry, this.smokeMaterial, 12);
  private readonly coreMaterial = new THREE.MeshBasicMaterial({ color: 0xffe4b8, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), this.coreMaterial);
  private readonly shockMaterial = new THREE.MeshBasicMaterial({ color: 0xffd296, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly shockRing = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 32), this.shockMaterial);
  private readonly flash = new THREE.PointLight(0xffc27e, 0, 56, 1.8);

  // Shattered terrain chunks blasted upward from the carved impact crater
  private readonly terrainChunkMaterial: THREE.MeshStandardMaterial;
  private readonly terrainChunkGeometry = new THREE.DodecahedronGeometry(0.78, 0);
  private readonly terrainChunks: THREE.InstancedMesh;

  // Larger broken aircraft hull & wing panels tinted to the ship's livery
  private readonly hullPanelMaterial: THREE.MeshStandardMaterial;
  private readonly hullPanelGeometry = new THREE.BoxGeometry(1.4, 0.14, 0.85);
  private readonly hullPanels: THREE.InstancedMesh;

  private readonly dummy = new THREE.Object3D();

  constructor(position: THREE.Vector3, heading: THREE.Quaternion, palette: CrashPalette = {}) {
    this.group.position.copy(position);
    this.group.quaternion.copy(heading);

    if (palette.accentColor !== undefined) {
      this.debrisMaterial.color.set(palette.accentColor).lerp(new THREE.Color(0x5d6b78), 0.45);
    }

    const terrainTint = new THREE.Color(palette.terrainColor ?? 0x6c6560);
    this.terrainChunkMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
      transparent: true,
    });
    this.terrainChunks = new THREE.InstancedMesh(this.terrainChunkGeometry, this.terrainChunkMaterial, 22);
    const chunkShade = new THREE.Color();
    for (let i = 0; i < this.terrainChunks.count; i++) {
      // Mix natural rock color with charred impact soot so broken slabs feel scorched.
      chunkShade.copy(terrainTint).multiplyScalar(0.55 + (i % 5) * 0.13);
      if (i % 3 === 0) chunkShade.lerp(new THREE.Color(0x1b1719), 0.45);
      this.terrainChunks.setColorAt(i, chunkShade);
    }
    if (this.terrainChunks.instanceColor) this.terrainChunks.instanceColor.needsUpdate = true;

    this.hullPanelMaterial = new THREE.MeshStandardMaterial({
      color: palette.hullColor ?? 0xdce4ec,
      roughness: 0.5,
      metalness: 0.25,
      flatShading: true,
      transparent: true,
    });
    this.hullPanels = new THREE.InstancedMesh(this.hullPanelGeometry, this.hullPanelMaterial, 10);

    // Orient shockwave ring facing back toward the approaching camera/ship trajectory
    this.shockRing.rotation.set(0.25, 0, 0);

    // Preserve indices 0 (debris) and 4 (flash)
    this.group.add(
      this.debris,
      this.sparks,
      this.smoke,
      this.core,
      this.flash,
      this.shockRing,
      this.terrainChunks,
      this.hullPanels,
    );
    for (const mesh of [this.debris, this.sparks, this.smoke, this.terrainChunks, this.hullPanels]) {
      mesh.frustumCulled = false;
    }
    this.update(0, false);
  }

  update(time: number, reducedMotion: boolean) {
    const t = Math.max(0, time);
    const motion = reducedMotion ? .4 : 1;
    const burst = 1 - Math.exp(-t * 10 * motion);
    const shockT = Math.min(1, t / 0.65);

    this.flash.intensity = reducedMotion ? 0 : 38 * Math.exp(-t * 10);
    this.coreMaterial.opacity = Math.max(0, 1 - t / .58);
    // Shift fireball color smoothly from white-hot flash to deep ember orange-red.
    this.coreMaterial.color.setHex(t < 0.09 ? 0xfff6e3 : t < 0.26 ? 0xffae4a : 0xb83e18);
    this.core.scale.setScalar(.32 + burst * 4.4);

    this.shockRing.scale.setScalar(1.0 + shockT * 20 * motion);
    this.shockMaterial.opacity = reducedMotion ? 0 : Math.pow(1 - shockT, 2.2) * 0.55;

    this.sparkMaterial.opacity = Math.max(0, 1 - t / 1.1);
    this.debrisMaterial.opacity = Math.max(0, 1 - t / 1.15);
    this.hullPanelMaterial.opacity = Math.max(0, 1 - Math.max(0, t - 0.85) / 0.65);
    this.terrainChunkMaterial.opacity = Math.max(0, 1 - Math.max(0, t - 0.9) / 0.6);
    this.smokeMaterial.opacity = Math.max(0, .44 - t * .25);

    const p = t * motion;

    // 1. Fine metallic debris (index 0)
    for (let i = 0; i < this.debris.count; i++) {
      const angle = i * 2.39996;
      const speed = 5.5 + (i % 6) * 2.1;
      const vy = 4.2 + (i % 5) * 2.4;
      this.dummy.position.set(
        Math.cos(angle) * speed * p,
        vy * p - 13.5 * p * p,
        (Math.sin(angle) * speed + 6.5) * p,
      );
      this.dummy.rotation.set(t * (i % 4 + 2), angle + t * 4.2, t * 2.3);
      this.dummy.scale.set(.65 + i % 3 * .28, .35 + i % 2 * .15, .85 + i % 4 * .25);
      this.dummy.updateMatrix();
      this.debris.setMatrixAt(i, this.dummy.matrix);
    }

    // 2. Shattered terrain rock slabs ejected violently from the crater
    for (let i = 0; i < this.terrainChunks.count; i++) {
      const angle = i * 1.913 + 0.4;
      const speed = 7.5 + (i % 5) * 3.4;
      const vy = 9.5 + (i % 4) * 4.8;
      this.dummy.position.set(
        Math.cos(angle) * speed * p,
        Math.max(-5, vy * p - 18.5 * p * p),
        Math.sin(angle) * speed * p,
      );
      this.dummy.rotation.set(angle + t * (1.8 + (i % 3)), t * (2.4 + (i % 4) * 0.6), angle * 0.5 + t * 1.5);
      const s = 0.5 + (i % 4) * 0.34;
      this.dummy.scale.set(s * 1.4, s * 0.65, s * 0.95);
      this.dummy.updateMatrix();
      this.terrainChunks.setMatrixAt(i, this.dummy.matrix);
    }

    // 3. Large broken spacecraft wing / fuselage wreckage panels
    for (let i = 0; i < this.hullPanels.count; i++) {
      const angle = i * 2.15 - 0.3;
      const speed = 8.0 + (i % 4) * 3.2;
      const vy = 6.5 + (i % 3) * 3.8;
      this.dummy.position.set(
        Math.cos(angle) * speed * p,
        vy * p - 14.0 * p * p,
        (Math.sin(angle) * speed + 9.0) * p,
      );
      this.dummy.rotation.set(t * (3.2 + i % 3), angle + t * 5.1, t * (2.6 + i % 2));
      const w = 0.75 + (i % 3) * 0.45;
      this.dummy.scale.set(w, 1, 0.7 + (i % 2) * 0.55);
      this.dummy.updateMatrix();
      this.hullPanels.setMatrixAt(i, this.dummy.matrix);
    }

    // 4. Molten sparks
    for (let i = 0; i < this.sparks.count; i++) {
      const angle = i * 2.39996;
      const y = 1 - 2 * (i + .5) / this.sparks.count;
      const radius = Math.sqrt(1 - y * y);
      const travel = (9.5 + i % 5 * 3.2) * p;
      this.dummy.position.set(
        Math.cos(angle) * radius * travel,
        Math.abs(y) * travel * 1.1 - 7.5 * p * p,
        Math.sin(angle) * radius * travel,
      );
      this.dummy.rotation.set(angle, angle * .7 + t * 10, t * 8);
      this.dummy.scale.set(.75, .75, 1.8 + i % 3 * .7);
      this.dummy.updateMatrix();
      this.sparks.setMatrixAt(i, this.dummy.matrix);
    }

    // 5. Rising impact smoke & dust plume
    for (let i = 0; i < this.smoke.count; i++) {
      const angle = i * 2.39996;
      const drift = p * (3.2 + i % 4 * 1.1);
      this.dummy.position.set(
        Math.cos(angle) * drift * 0.9,
        .6 + drift * 1.45,
        Math.sin(angle) * drift * 0.9,
      );
      this.dummy.scale.setScalar(.8 + Math.min(2.6, t * 2.4) + i % 3 * .35);
      this.dummy.rotation.set(angle, angle * .7, t * 0.8 + angle);
      this.dummy.updateMatrix();
      this.smoke.setMatrixAt(i, this.dummy.matrix);
    }

    this.debris.instanceMatrix.needsUpdate = true;
    this.terrainChunks.instanceMatrix.needsUpdate = true;
    this.hullPanels.instanceMatrix.needsUpdate = true;
    this.sparks.instanceMatrix.needsUpdate = true;
    this.smoke.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.debrisGeometry.dispose();
    this.debrisMaterial.dispose();
    this.sparkGeometry.dispose();
    this.sparkMaterial.dispose();
    this.smokeGeometry.dispose();
    this.smokeMaterial.dispose();
    this.core.geometry.dispose();
    this.coreMaterial.dispose();
    this.shockRing.geometry.dispose();
    this.shockMaterial.dispose();
    this.terrainChunkGeometry.dispose();
    this.terrainChunkMaterial.dispose();
    this.hullPanelGeometry.dispose();
    this.hullPanelMaterial.dispose();
    this.debris.dispose();
    this.sparks.dispose();
    this.smoke.dispose();
    this.terrainChunks.dispose();
    this.hullPanels.dispose();
    this.group.removeFromParent();
  }
}

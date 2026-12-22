import * as THREE from 'three';

/** One bounded, low-poly impact burst; owns and releases every GPU resource. */
export class CrashEffect {
  readonly group = new THREE.Group();
  private readonly debrisMaterial = new THREE.MeshStandardMaterial({ color: 0x778795, roughness: .82, flatShading: true, transparent: true });
  private readonly debrisGeometry = new THREE.TetrahedronGeometry(.35);
  private readonly debris = new THREE.InstancedMesh(this.debrisGeometry, this.debrisMaterial, 24);
  private readonly sparkMaterial = new THREE.MeshBasicMaterial({ color: 0xffc16c, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly sparkGeometry = new THREE.TetrahedronGeometry(.18, 0);
  private readonly sparks = new THREE.InstancedMesh(this.sparkGeometry, this.sparkMaterial, 18);
  private readonly smokeMaterial = new THREE.MeshBasicMaterial({ color: 0x5c6670, transparent: true, opacity: .3, depthWrite: false });
  private readonly smokeGeometry = new THREE.IcosahedronGeometry(.46, 0);
  private readonly smoke = new THREE.InstancedMesh(this.smokeGeometry, this.smokeMaterial, 7);
  private readonly coreMaterial = new THREE.MeshBasicMaterial({ color: 0xffe4b8, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly core = new THREE.Mesh(new THREE.IcosahedronGeometry(.78, 1), this.coreMaterial);
  private readonly shockMaterial = new THREE.MeshBasicMaterial({ color: 0xffc882, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  private readonly shockRing = new THREE.Mesh(new THREE.RingGeometry(0.65, 1.0, 24), this.shockMaterial);
  private readonly flash = new THREE.PointLight(0xffc27e, 0, 34, 2);
  private readonly dummy = new THREE.Object3D();

  constructor(position: THREE.Vector3, heading: THREE.Quaternion) {
    this.group.position.copy(position);
    this.group.quaternion.copy(heading);
    this.shockRing.rotation.x = -Math.PI / 2;
    this.group.add(this.debris, this.sparks, this.smoke, this.core, this.flash, this.shockRing);
    for (const mesh of [this.debris, this.sparks, this.smoke]) mesh.frustumCulled = false;
    this.update(0, false);
  }

  update(time: number, reducedMotion: boolean) {
    const t = Math.max(0, time);
    const motion = reducedMotion ? .4 : 1;
    const burst = 1 - Math.exp(-t * 11 * motion);
    const shockT = Math.min(1, t / 0.55);
    this.flash.intensity = reducedMotion ? 0 : 22 * Math.exp(-t * 14);
    this.coreMaterial.opacity = Math.max(0, 1 - t / .48);
    // Shift fireball color smoothly from white-hot core to deep ember orange.
    this.coreMaterial.color.setHex(t < 0.08 ? 0xfff3dd : t < 0.22 ? 0xffae4a : 0xbf4b1e);
    this.core.scale.setScalar(.22 + burst * 2.8);
    this.shockRing.scale.setScalar(0.5 + shockT * 9.5 * motion);
    this.shockMaterial.opacity = reducedMotion ? 0 : Math.pow(1 - shockT, 1.8) * 0.85;
    this.sparkMaterial.opacity = Math.max(0, 1 - t / .9);
    this.debrisMaterial.opacity = Math.max(0, 1 - t / 1.15);
    this.smokeMaterial.opacity = Math.max(0, .34 - t * .24);

    for (let i = 0; i < this.debris.count; i++) {
      const angle = i * 2.39996;
      const speed = 3.4 + (i % 6) * 1.25;
      const y = .35 + (i % 5) * .28;
      const p = t * motion;
      this.dummy.position.set(Math.cos(angle) * speed * p, y * p - 7.5 * p * p, (Math.sin(angle) * speed + 5) * p);
      this.dummy.rotation.set(t * (i % 4 + 1), angle + t * 3.4, t * 1.7);
      this.dummy.scale.set(.55 + i % 3 * .22, .3 + i % 2 * .1, .7 + i % 4 * .2);
      this.dummy.updateMatrix();
      this.debris.setMatrixAt(i, this.dummy.matrix);
    }

    for (let i = 0; i < this.sparks.count; i++) {
      const angle = i * 2.39996;
      const y = 1 - 2 * (i + .5) / this.sparks.count;
      const radius = Math.sqrt(1 - y * y);
      const travel = (4.5 + i % 5 * 1.7) * t * motion;
      this.dummy.position.set(Math.cos(angle) * radius * travel, y * travel - 4 * t * t, Math.sin(angle) * radius * travel);
      this.dummy.rotation.set(angle, angle * .7 + t * 8, t * 6);
      this.dummy.scale.set(.7, .7, 1.2 + i % 3 * .45);
      this.dummy.updateMatrix();
      this.sparks.setMatrixAt(i, this.dummy.matrix);
    }

    for (let i = 0; i < this.smoke.count; i++) {
      const angle = i * 2.39996;
      const drift = t * (1.6 + i % 3 * .4) * motion;
      this.dummy.position.set(Math.cos(angle) * drift, .3 + drift * .8, Math.sin(angle) * drift);
      this.dummy.scale.setScalar(.35 + Math.min(.8, t * 1.15) + i % 3 * .08);
      this.dummy.rotation.set(angle, angle * .7, t + angle);
      this.dummy.updateMatrix();
      this.smoke.setMatrixAt(i, this.dummy.matrix);
    }

    this.debris.instanceMatrix.needsUpdate = true;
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
    this.debris.dispose();
    this.sparks.dispose();
    this.smoke.dispose();
    this.group.removeFromParent();
  }
}

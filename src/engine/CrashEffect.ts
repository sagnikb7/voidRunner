import * as THREE from 'three';

/** One bounded, world-space impact burst; owns and releases all GPU resources. */
export class CrashEffect {
  readonly group = new THREE.Group();
  private readonly material = new THREE.MeshStandardMaterial({ color: 0x8795a2, roughness: .85, flatShading: true, transparent: true });
  private readonly geometry = new THREE.TetrahedronGeometry(.35);
  private readonly debris = new THREE.InstancedMesh(this.geometry, this.material, 28);
  private readonly flash = new THREE.PointLight(0xffc799, 0, 24, 2);
  private readonly dummy = new THREE.Object3D();
  constructor(position: THREE.Vector3, private readonly heading: THREE.Quaternion) {
    this.group.position.copy(position);
    this.debris.frustumCulled = false;
    this.group.add(this.debris, this.flash);
    this.update(0, false);
  }
  update(time: number, reducedMotion: boolean) {
    this.flash.intensity = reducedMotion ? 0 : 12 * Math.exp(-time * 22);
    this.material.opacity = Math.max(0, 1 - time / 1.1);
    for (let i = 0; i < this.debris.count; i++) {
      const angle = i * 2.39996;
      const speed = 3 + (i % 7) * 1.4;
      const t = reducedMotion ? time * .25 : time;
      this.dummy.position.set(Math.cos(angle) * speed * t, (3 + i % 5) * t - 9 * t * t, (Math.sin(angle) * speed + 6) * t).applyQuaternion(this.heading);
      this.dummy.rotation.set(t * (i % 4), angle + t * 3, t * 2);
      this.dummy.scale.set(.5 + i % 3, .25, 1);
      this.dummy.updateMatrix();
      this.debris.setMatrixAt(i, this.dummy.matrix);
    }
    this.debris.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.geometry.dispose(); this.material.dispose(); this.debris.dispose(); this.group.removeFromParent(); }
}

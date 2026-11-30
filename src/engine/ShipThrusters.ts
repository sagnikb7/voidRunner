import * as THREE from 'three';
import { CONFIG } from './constants';

/** Shared local exhaust lighting; geometry/materials are disposed with ShipModel. */
export class ShipThrusters {
  private units: { plume: THREE.Mesh; light: THREE.PointLight; halo: THREE.Mesh; material: THREE.ShaderMaterial }[] = [];
  private trails: THREE.Mesh[] = [];

  constructor(group: THREE.Group) {
    const plumeGeometry = new THREE.ConeGeometry(.2, 1.1, 12, 1, true);
    const haloGeometry = new THREE.SphereGeometry(.30, 12, 8);
    for (const side of [-1, 1]) {
      const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { strength: { value: .15 } },
        vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: 'varying vec2 vUv; uniform float strength; void main(){float fade=pow(1.0-vUv.y,1.7);gl_FragColor=vec4(mix(vec3(.22,.65,1.),vec3(.8,.94,1.),fade),fade*strength);}',
      });
      const plume = new THREE.Mesh(plumeGeometry, material);
      plume.name = side < 0 ? 'Exhaust left' : 'Exhaust right';
      plume.rotation.x = -Math.PI / 2;
      const light = new THREE.PointLight(0x8ad5ff, 1, 7, 2);
      light.name = side < 0 ? 'Thruster light left' : 'Thruster light right';
      light.position.set(side, .18, -1.43);
      // Short-range spill illuminates nearby nozzle/fin surfaces, not the whole world.
      const halo = new THREE.Mesh(haloGeometry, new THREE.MeshBasicMaterial({ color: 0x87d7ff, transparent: true, opacity: .07, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.position.set(side, 0, -1.28); halo.scale.set(1, 1, .45);
      plume.position.x = side;
      group.add(plume, light, halo);
      this.units.push({ plume, light, halo, material });
      const trail = new THREE.Mesh(new THREE.ConeGeometry(.022, 2.4, 6, 1, true), material.clone());
      trail.name = side < 0 ? 'Wing trail left' : 'Wing trail right';
      trail.rotation.x = -Math.PI / 2;
      trail.position.set(side * 3.35, .04, -1.95);
      group.add(trail); this.trails.push(trail);
    }
  }

  update(left: number, right: number, boosting = false) {
    [left, right].forEach((value, index) => {
      const unit = this.units[index];
      const power = THREE.MathUtils.clamp(value / CONFIG.shipGlow.thrustTarget, 0, 1);
      const length = .35 + power * 2.5;
      unit.plume.scale.y = length;
      unit.plume.position.z = -1.3 - .55 * length;
      unit.material.uniforms.strength.value = power * .65;
      unit.plume.visible = !boosting;
      unit.light.intensity = boosting ? 0 : power * 7;
      unit.halo.visible = !boosting;
      (unit.halo.material as THREE.MeshBasicMaterial).opacity = boosting ? 0 : power * .18;
    });
    const speedCue = THREE.MathUtils.smoothstep(Math.max(left, right) / CONFIG.shipGlow.thrustTarget, .25, 1);
    this.trails.forEach(trail => {
      trail.visible = boosting || speedCue > .01;
      const trailPower = boosting ? 1 : speedCue;
      trail.scale.y = .5 + trailPower;
      trail.position.z = -.75 - 1.2 * trail.scale.y;
      (trail.material as THREE.ShaderMaterial).uniforms.strength.value = trailPower * .3;
    });
  }
}

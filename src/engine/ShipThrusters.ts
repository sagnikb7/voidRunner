import * as THREE from 'three';
import { CONFIG } from './constants';

/**
 * Aerospace-grade local exhaust plumes & lighting; disposed with ShipModel.
 * Uses a dual-layer plume (soft Fresnel outer sheath + shock-diamond core needle)
 * and a smooth ignition/tail-off envelope so boost never looks snappy or cartoony.
 */
export class ShipThrusters {
  private units: {
    sheath: THREE.Mesh;
    core: THREE.Mesh;
    light: THREE.PointLight;
    halo: THREE.Mesh;
    sheathMat: THREE.ShaderMaterial;
    coreMat: THREE.ShaderMaterial;
  }[] = [];
  private boostBlend = 0;
  private lastTime = performance.now();

  constructor(group: THREE.Group) {
    const sheathGeo = new THREE.ConeGeometry(0.185, 1.0, 14, 1, true);
    const coreGeo = new THREE.ConeGeometry(0.105, 0.85, 12, 1, true);
    const haloGeo = new THREE.SphereGeometry(0.28, 12, 8);

    const vertexShader = [
      'varying vec2 vUv;',
      'varying vec3 vNormalView;',
      'void main(){',
      '  vUv = uv;',
      '  vNormalView = normalize(normalMatrix * normal);',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}',
    ].join('');

    for (const side of [-1, 1]) {
      const sheathMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          strength: { value: 0.16 },
          boost: { value: 0.0 },
          time: { value: 0.0 },
        },
        vertexShader,
        fragmentShader: [
          'varying vec2 vUv;',
          'varying vec3 vNormalView;',
          'uniform float strength;',
          'uniform float boost;',
          'uniform float time;',
          'void main(){',
          '  float edgeSoft = pow(abs(vNormalView.z), 1.35);',
          '  float axial = pow(1.0 - vUv.y, mix(2.0, 1.45, boost));',
          '  float ripple = 0.92 + 0.08 * sin(vUv.y * 22.0 - time * 38.0);',
          '  vec3 cool = vec3(0.16, 0.56, 1.0);',
          '  vec3 hot  = vec3(0.55, 0.88, 1.0);',
          '  vec3 col = mix(cool, hot, axial * (0.45 + 0.45 * boost));',
          '  float a = edgeSoft * axial * ripple * strength;',
          '  gl_FragColor = vec4(col, a);',
          '}',
        ].join(''),
      });

      const coreMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          strength: { value: 0.25 },
          boost: { value: 0.0 },
          time: { value: 0.0 },
        },
        vertexShader,
        fragmentShader: [
          'varying vec2 vUv;',
          'varying vec3 vNormalView;',
          'uniform float strength;',
          'uniform float boost;',
          'uniform float time;',
          'void main(){',
          '  float edgeSoft = pow(abs(vNormalView.z), 1.8);',
          '  float axial = pow(1.0 - vUv.y, mix(2.2, 1.55, boost));',
          '  float diamonds = 0.78 + 0.22 * pow(0.5 + 0.5 * sin(vUv.y * 26.0 - time * 5.0), 3.0);',
          '  vec3 col = mix(vec3(0.45, 0.82, 1.0), vec3(0.95, 0.99, 1.0), axial * 0.85);',
          '  gl_FragColor = vec4(col, edgeSoft * axial * diamonds * strength);',
          '}',
        ].join(''),
      });

      const sheath = new THREE.Mesh(sheathGeo, sheathMat);
      sheath.name = side < 0 ? 'Exhaust left' : 'Exhaust right';
      sheath.rotation.x = -Math.PI / 2;
      sheath.position.x = side;

      const core = new THREE.Mesh(coreGeo, coreMat);
      core.name = side < 0 ? 'Exhaust core left' : 'Exhaust core right';
      core.rotation.x = -Math.PI / 2;
      core.position.x = side;

      const light = new THREE.PointLight(0x8ad5ff, 1, 10, 2);
      light.name = side < 0 ? 'Thruster light left' : 'Thruster light right';
      light.position.set(side, 0.14, -1.42);

      const halo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({
        color: 0x7fd4ff,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      halo.position.set(side, 0, -1.27);
      halo.scale.set(0.95, 0.95, 0.38);

      group.add(sheath, core, light, halo);
      this.units.push({ sheath, core, light, halo, sheathMat, coreMat });
    }
  }

  update(left: number, right: number, boosting = false) {
    const now = performance.now();
    const dt = THREE.MathUtils.clamp((now - this.lastTime) / 1000, 0, 0.1);
    this.lastTime = now;
    const tSec = now * 0.001;

    // Fast crisp ignition surge (~0.12s), smooth graceful decay (~0.28s)
    const target = boosting ? 1 : 0;
    const rate = boosting ? 11.0 : 4.5;
    this.boostBlend = THREE.MathUtils.lerp(this.boostBlend, target, 1 - Math.exp(-rate * (dt || 0.016)));
    // Keep immediate test calls (dt === 0 or discrete frame jumps) responsive
    const b = boosting ? Math.max(this.boostBlend, 0.35) : this.boostBlend;

    [left, right].forEach((value, index) => {
      const unit = this.units[index];
      const basePower = THREE.MathUtils.clamp(value / CONFIG.shipGlow.thrustTarget, 0, 1);
      const power = Math.max(basePower, b * 0.92);
      const microFlicker = 0.96 + Math.sin(tSec * 52 + index * 2.3) * 0.04 * (0.3 + b * 0.7);

      const sheathLen = (0.45 + power * 2.05) * (1 + b * 0.62) * microFlicker;
      const coreLen = sheathLen * 0.68;
      const radius = 0.92 + b * 0.18;

      unit.sheath.visible = true;
      unit.sheath.scale.set(radius, sheathLen, radius);
      unit.sheath.position.z = -1.27 - 0.5 * sheathLen;
      unit.sheathMat.uniforms.strength.value = (0.14 + power * 0.42 + b * 0.34) * microFlicker;
      unit.sheathMat.uniforms.boost.value = b;
      unit.sheathMat.uniforms.time.value = tSec;

      unit.core.visible = true;
      unit.core.scale.set(0.85 + b * 0.22, coreLen, 0.85 + b * 0.22);
      unit.core.position.z = -1.27 - 0.42 * coreLen;
      unit.coreMat.uniforms.strength.value = (0.20 + power * 0.50 + b * 0.30) * microFlicker;
      unit.coreMat.uniforms.boost.value = b;
      unit.coreMat.uniforms.time.value = tSec;

      unit.light.intensity = (power * 7 + b * 3.5) * microFlicker;
      unit.halo.visible = true;
      unit.halo.scale.set(radius, radius, 0.38 + b * 0.22);
      (unit.halo.material as THREE.MeshBasicMaterial).opacity = (0.04 + power * 0.12 + b * 0.14) * microFlicker;
    });
  }
}

import * as THREE from 'three';
import { CONFIG } from './constants';

/** Bounded candidate search; sampled approach feasibility, not a full flight-path solver. */
export function choosePlasmaSite(position: THREE.Vector3, orientation: THREE.Quaternion, fuelPercent: number, speed: number, distance: number, difficulty: number, groundAt: (x: number, z: number) => number, random = Math.random, constrainX?: (x: number, z: number) => number) {
  const config = CONFIG.plasmaRecharger;
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(orientation);
  forward.y = 0;
  if (forward.lengthSq() < .001) forward.set(0, 0, 1);
  forward.normalize();
  const fuel = THREE.MathUtils.clamp(fuelPercent / 100, 0, 1);
  const reactionDistance = Math.max(config.spawning.minDistance, speed * config.spawning.reactionSeconds);
  let targetDistance = Math.min(config.spawning.maxSearchDistance, Math.max(distance, reactionDistance));
  if (fuel < .2) targetDistance = Math.min(targetDistance, Math.max(120, speed * 2.5));
  const angleLimit = config.maxAngleOffset * THREE.MathUtils.clamp(difficulty, 0, 1) * (.3 + .7 * fuel) / (1 + speed / 160);
  const preferred = (random() * 2 - 1) * angleLimit;
  const heading = Math.atan2(forward.x, forward.z);
  let best: { x: number; y: number; z: number; score: number; feasible: boolean } | undefined;
  const angles = [...new Set([preferred, 0, -angleLimit * .5, angleLimit * .5, -angleLimit, angleLimit])];
  for (const scale of [1, .8, 1.2]) for (const angle of angles) {
    let x = position.x + Math.sin(heading + angle) * targetDistance * scale;
    const z = position.z + Math.cos(heading + angle) * targetDistance * scale;
    if (constrainX) x = constrainX(x, z);
    const y = groundAt(x, z);
    if (![x,y,z].every(Number.isFinite)) continue;
    const routeDistance = Math.hypot(x-position.x,z-position.z);
    if (routeDistance < 1) continue;
    const targetY = THREE.MathUtils.clamp(position.y, y + 25, y + config.beamRange * .65);
    const padVariation = Math.max(...[[6,0],[-6,0],[0,6],[0,-6]].map(([dx,dz])=>Math.abs(groundAt(x+dx,z+dz)-y)));
    let obstruction = 0;
    for (let i = 1; i <= 10; i++) {
      const t = i / 10, altitude = THREE.MathUtils.lerp(position.y, targetY, t);
      for (const lane of [-8,0,8]) {
        const px = THREE.MathUtils.lerp(position.x,x,t) + Math.cos(heading+angle)*lane;
        const pz = THREE.MathUtils.lerp(position.z,z,t) - Math.sin(heading+angle)*lane;
        obstruction = Math.max(obstruction,groundAt(px,pz)+config.spawning.routeClearance-altitude);
      }
    }
    const climb = Math.abs(targetY-position.y)/routeDistance;
    const feasible = obstruction <= 0 && padVariation <= 5 && climb <= .25 && targetY < CONFIG.altitude.warningThreshold;
    const penalty = Math.max(0,obstruction)*30 + Math.max(0,padVariation-5)*10 + Math.max(0,climb-.25)*1000 + Math.max(0,targetY-CONFIG.altitude.warningThreshold)*20;
    const score = (feasible ? 0 : 10000) + penalty + Math.abs(angle-preferred)*40 + Math.abs(scale-1)*20 + Math.abs(targetY-position.y)*.15;
    if (!best || score < best.score) best = {x,y,z,score,feasible};
  }
  return best;
}

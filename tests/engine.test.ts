import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SimulationClock } from '../src/engine/Simulation';
import { TerrainManager } from '../src/engine/TerrainManager';
import { ShipController } from '../src/engine/ShipController';
import { ShipModel } from '../src/engine/ShipModel';
import { SkyManager } from '../src/engine/SkyManager';
import { CONFIG } from '../src/engine/constants';
import { PersistenceService } from '../src/engine/PersistenceService';
import { createWorld, discoverWorld, parseWorldCode } from '../src/engine/WorldProfile';
import skyDefaults from '../src/engine/ModuleConfigs/skyConfig';
import { previewFlightMotion } from '../src/components/PreviewFlightMotion';
import { PlasmaRecharger, PlasmaRechargerManager } from '../src/engine/PlasmaRecharger';
import { choosePlasmaSite } from '../src/engine/PlasmaPlacement';
import { createParticleTexture } from '../src/engine/ParticleTexture';
import { CrashEffect } from '../src/engine/CrashEffect';
import { speedBuffetEnvelope, easeSpeedBuffet } from '../src/engine/SpeedBuffet';
import { FlightRecord } from '../src/engine/FlightRecord';

const flightRecord = new FlightRecord();
flightRecord.advance(.5, 20, 360, 25);
flightRecord.advance(.25, 10, 720, 15);
flightRecord.recharges++;
assert.deepEqual(flightRecord.snapshot(), { seconds: .75, distance: 30, peakSpeed: 720, highestAltitude: 25, recharges: 1 });
const frozenRecord = flightRecord.snapshot();
flightRecord.advance(.25, 8, 400, 40);
assert.equal(frozenRecord.highestAltitude, 25);
assert.equal(new FlightRecord().snapshot().distance, 0);

assert.equal(speedBuffetEnvelope(210, 250), 0);
assert.equal(speedBuffetEnvelope(212.5, 250), 0);
assert.ok(speedBuffetEnvelope(225, 250) > 0 && speedBuffetEnvelope(225, 250) < .3);
assert.equal(speedBuffetEnvelope(250, 250), 1);
assert.equal(speedBuffetEnvelope(300, 250), 1);
assert.equal(speedBuffetEnvelope(100, 0), 0);
for (const hz of [30, 60, 120, 144]) {
  let intensity = 0;
  for (let i = 0; i < hz; i++) intensity = easeSpeedBuffet(intensity, 1, 1 / hz);
  assert.ok(Math.abs(intensity - (1 - Math.exp(-6))) < 1e-12);
  for (let i = 0; i < hz; i++) intensity = easeSpeedBuffet(intensity, 0, 1 / hz);
  assert.ok(intensity < .003);
}

const impact = new CrashEffect(new THREE.Vector3(2, 3, 4), new THREE.Quaternion());
const fragments = impact.group.children[0] as THREE.InstancedMesh;
const impactLight = impact.group.children[4] as THREE.PointLight;
assert.equal(fragments.count, 24);
impact.update(.2, false);
assert.ok([...fragments.instanceMatrix.array].every(Number.isFinite));
assert.ok(impactLight.intensity > 0);
impact.update(.2, true);
assert.equal(impactLight.intensity, 0, 'reduced motion suppresses impact flash');
impact.update(1.15, false);
assert.equal((fragments.material as THREE.MeshStandardMaterial).opacity, 0);
let impactDisposed = false;
fragments.geometry.addEventListener('dispose', () => { impactDisposed = true; });
impact.dispose();
assert.ok(impactDisposed);

const softParticle = createParticleTexture();
const texels = softParticle.image.data;
assert.equal(texels[3], 0, 'particle corners must be transparent');
assert.ok(texels[(8*16+8)*4+3] > 200, 'particle has a soft visible center');
softParticle.dispose();

{
const tower = new PlasmaRecharger(0,0,0);
assert.equal(tower.tryCollect(new THREE.Vector3(100,30,0)),0);
const fuel = tower.tryCollect(new THREE.Vector3(0,30,40),new THREE.Vector3(0,30,-40));
assert.ok(Math.abs(fuel - 75*(1-.65*30/90)) < 1e-8, 'precision proximity reward with swept boost collection');
assert.equal(tower.tryCollect(new THREE.Vector3(0,30,0)),0);
const resources = new Set<THREE.BufferGeometry | THREE.Material>();
tower.group.traverse(child=>{if(child instanceof THREE.Mesh){resources.add(child.geometry);(Array.isArray(child.material)?child.material:[child.material]).forEach(m=>resources.add(m));}});
let disposed=0;resources.forEach(r=>r.addEventListener('dispose',()=>disposed++));
tower.dispose(new THREE.Scene());assert.equal(disposed,resources.size);
const expired=new PlasmaRecharger(0,0,0);expired.tick(31);
assert.equal(expired.tryCollect(new THREE.Vector3(0,30,0)),0);expired.dispose(new THREE.Scene());
const scene=new THREE.Scene();const manager=new PlasmaRechargerManager(scene,()=>-40);
manager.update(new THREE.Vector3(0,45,0),new THREE.Quaternion(),50,.016);
assert.equal(scene.children.length,1);manager.reset();assert.equal(scene.children.length,0);
const start = new THREE.Vector3(0,40,0), facing=new THREE.Quaternion();
const flat=choosePlasmaSite(start,facing,100,60,500,1,()=>0,()=>.5)!;
assert.ok(flat.feasible && flat.z>0);
const blocked=choosePlasmaSite(start,facing,100,60,500,1,(x,z)=>Math.abs(x)<25&&z>100&&z<350?100:0,()=>.5)!;
assert.ok(blocked.feasible && Math.abs(blocked.x)>50, 'choose a clear side approach instead of the obstructed straight route');
const low=choosePlasmaSite(start,facing,10,60,500,1,()=>0,()=>.5)!;
assert.ok(Math.hypot(low.x,low.z)<Math.hypot(flat.x,flat.z), 'low fuel receives a closer site');
const vertical=choosePlasmaSite(start,new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2),100,60,500,0,()=>0)!;
assert.ok(Number.isFinite(vertical.z), 'near-vertical heading has a stable fallback');
}

assert.equal(previewFlightMotion(0).boost, 0);
assert.equal(previewFlightMotion(10).boost, 1);
assert.equal(previewFlightMotion(20).boost, 0);
for (let t = 0; t < 72; t += .05) {
  const motion = previewFlightMotion(t);
  assert.ok(Object.values(motion).every(Number.isFinite));
  assert.ok(Math.abs(motion.roll) <= 8 * Math.PI / 180 && Math.abs(motion.pitch) <= 2 * Math.PI / 180);
  assert.ok(Math.abs(motion.z) <= 1 && Math.abs(motion.y) <= .22);
  assert.ok(Math.abs(motion.boost - previewFlightMotion(t + .001).boost) < .001, 'throttle transitions remain smooth');
}
console.log('PASS preview cruise/boost choreography, smooth transitions and pose envelope');

const events = new EventTarget();
Object.assign(globalThis, { window: events });
const upgrades = { skin: '#cccccc', accentColor: '#dd8844', fuelEfficiency: 0, maxHealth: 0 };
function flight(fps: number) {
  const ship = new ShipController(upgrades);
  const clock = new SimulationClock();
  const key = new Event('keydown');
  Object.assign(key, { key: 'd', code: 'KeyD' });
  events.dispatchEvent(key);
  for (let i = 0; i < fps * 2; i++) clock.advance(1 / fps, dt => ship.update(dt * 60));
  ship.resetInputs();
  for (let i = 0; i < fps * 2; i++) clock.advance(1 / fps, dt => ship.update(dt * 60));
  const result = [...ship.group.position.toArray(), ...ship.group.quaternion.toArray(), ship.currentSpeed];
  ship.dispose();
  return result;
}
const baseline = flight(60);
for (const fps of [30, 120, 144]) flight(fps).forEach((v, i) => assert.ok(Math.abs(v - baseline[i]) < 1e-8, `flight differs at ${fps}Hz`));
const clock = new SimulationClock();
let steps = 0;
clock.advance(10, () => steps++);
assert.equal(steps, 12, 'background stalls must not fast-forward flight');
console.log('PASS fixed-step flight at 30 / 60 / 120 / 144 Hz and stall clamp');

function terrain(seed: number) {
  const scene = new THREE.Scene();
  const manager = new TerrainManager(seed);
  return { scene, manager };
}
const a = terrain(42), b = terrain(42);
const probes = [[-101, 92], [18, 21], [99, 99], [300, 20], [1500, -240], [3000, 500]];
const heights = probes.map(([x, z]) => a.manager.getHeight(x, z));
probes.toReversed().forEach(([x, z]) => b.manager.getHeight(x, z));
probes.forEach(([x, z], i) => assert.equal(b.manager.getHeight(x, z), heights[i], 'query-order independence'));
for (let i = 0; i < 25; i++) a.manager.update(new THREE.Vector3(), a.scene, 0);
a.scene.updateMatrixWorld(true);
const ray = new THREE.Raycaster();
for (const [x, z] of probes.slice(0, 4)) {
  ray.set(new THREE.Vector3(x, 1000, z), new THREE.Vector3(0, -1, 0));
  const surfaces = a.scene.children.map(group => group.children[0]);
  const hit = ray.intersectObjects(surfaces)[0];
  assert.ok(hit, 'terrain ray should hit mesh');
  assert.ok(Math.abs(hit.point.y - a.manager.getHeight(x, z) - CONFIG.terrain.groupYOffset) < 0.0001, 'collision must match visible triangle');
}
a.manager.update(new THREE.Vector3(8000, 0, 8000), a.scene, 11000);
probes.forEach(([x, z], i) => assert.equal(a.manager.getHeight(x, z), heights[i], 'unloading must not change heights'));
a.manager.dispose(a.scene); b.manager.dispose(b.scene);
console.log('PASS seeded terrain, query ordering, triangle raycasts, unloading');

const ship = new ShipModel('#cccccc');
assert.ok(ship.group.getObjectByName('Engine nacelle left'), 'left engine nacelle exists');
assert.ok(ship.group.getObjectByName('Engine nacelle right'), 'right engine nacelle exists');
assert.ok(ship.group.getObjectByName('Fin left'), 'left vertical fin exists');
assert.ok(ship.group.getObjectByName('Fin right'), 'right vertical fin exists');
const canopy = ship.group.getObjectByName('Canopy') as THREE.Mesh;
assert.ok(canopy.material instanceof THREE.MeshPhysicalMaterial);
assert.equal((canopy.material as THREE.MeshPhysicalMaterial).clearcoat, 1);
ship.setThrusterGlow(0, CONFIG.shipGlow.thrustTarget, false);
const leftLight = ship.group.getObjectByName('Thruster light left') as THREE.PointLight;
const rightLight = ship.group.getObjectByName('Thruster light right') as THREE.PointLight;
assert.equal(leftLight.intensity, 0);
assert.ok(rightLight.intensity >= 6.4 && rightLight.intensity <= 7.4, 'full differential thrust lights the active engine');
assert.equal(rightLight.castShadow, false, 'local exhaust spill must not allocate shadow maps');
const leftExhaust = ship.group.getObjectByName('Exhaust left')!;
const rightExhaust = ship.group.getObjectByName('Exhaust right')!;
assert.ok(rightExhaust.scale.y > leftExhaust.scale.y, 'differential thrust controls each exhaust independently');
// Sustained boost must keep thrusters ON, surge exhausts, have no wingtip NOS trails, and stay bloom-safe.
for (let frame = 0; frame < 180; frame++) {
  ship.setThrusterGlow(CONFIG.shipGlow.thrustTarget, CONFIG.shipGlow.thrustTarget, true);
}
assert.equal(leftExhaust.visible, true, 'thruster exhaust must stay visible during boost');
assert.ok(leftLight.intensity > 7.4, 'boost must increase thruster light intensity');
assert.ok(ship.glowMaterialLeft.emissiveIntensity > 0 && ship.glowMaterialLeft.emissiveIntensity <= 4.2, 'boost emissive must stay within bloom budget');
assert.equal(ship.group.getObjectByName('Wing trail left'), undefined, 'wingtip NOS trails must be removed');
ship.setThrusterGlow(CONFIG.shipGlow.idleBase, CONFIG.shipGlow.idleBase, false);
assert.ok(ship.glowMaterialLeft.emissiveIntensity > 0 && ship.glowMaterialLeft.emissiveIntensity <= 2.6, 'cruise emissive stays bounded');
for (const name of ['Wing left', 'Wing right']) {
  const wing = ship.group.getObjectByName(name) as THREE.Mesh;
  const normal = wing.geometry.attributes.normal;
  assert.ok(normal.getY(0) > 0, 'both wing top surfaces must face upward');
}
const shipBounds = new THREE.Box3().setFromObject(ship.group);
assert.ok([...shipBounds.min.toArray(), ...shipBounds.max.toArray()].every(Number.isFinite));
assert.ok(shipBounds.max.x <= 8.8 && shipBounds.min.x >= -8.8, 'retain the original scout wingspan');
ship.setControlSurfaces(.5, .5, 1);
const leftFlap = ship.group.getObjectByName('Flap left')!;
const rightFlap = ship.group.getObjectByName('Flap right')!;
assert.notEqual(leftFlap.rotation.x, rightFlap.rotation.x, 'banking moves paired control surfaces differently');
const brakeBefore = leftFlap.rotation.x;
for (let i = 0; i < 30; i++) ship.setControlSurfaces(0, 0, 1, true, 0);
assert.ok(leftFlap.rotation.x > brakeBefore && rightFlap.rotation.x > 0.6, 'airbrake deploys both flaps downward');
const shipResources = new Set<THREE.BufferGeometry | THREE.Material>();
ship.group.traverse(object => { if (object instanceof THREE.Mesh) { shipResources.add(object.geometry); (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => shipResources.add(m)); } });
let shipDisposed = 0;
shipResources.forEach(resource => resource.addEventListener('dispose', () => shipDisposed++));
ship.dispose();
assert.equal(shipDisposed, shipResources.size, 'shared ship resources disposed exactly once');
assert.doesNotThrow(() => PersistenceService.getCurrentUser());
const pilot = PersistenceService.login('__proto__');
assert.equal(pilot.username, '__proto__');
assert.equal(PersistenceService.getCurrentUser()?.username, '__proto__');
PersistenceService.logout();
assert.equal(PersistenceService.getCurrentUser(), null);
console.log('PASS mirrored wing normals and storage-unavailable session');

const skyScene = new THREE.Scene();
const sky = new SkyManager(skyScene);
const moon = sky.group.getObjectByName('Mineral moon')!;
const moonBearing = moon.position.clone();
sky.update(new THREE.Vector3(8000, 70, -4000), 1);
assert.ok(moon.position.equals(moonBearing), 'travel must not change celestial bearing');
assert.ok(sky.group.position.equals(new THREE.Vector3(8000, 70, -4000)));
let resources = 0, disposed = 0;
sky.group.traverse(object => {
  if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
  resources += 2;
  object.geometry.addEventListener('dispose', () => disposed++);
  (object.material as THREE.Material).addEventListener('dispose', () => disposed++);
});
sky.dispose();
assert.equal(disposed, resources, 'all sky GPU resources must be released on restart');
assert.equal(skyScene.children.length, 0);
console.log('PASS celestial bearings and sky resource teardown');

const defaultsBefore = JSON.stringify(skyDefaults);
const families = new Map<string, number>();
for (let seed = 0; seed < 100; seed++) {
  const world = createWorld(seed);
  assert.deepEqual(world, createWorld(seed), 'world code must reproduce all profile parameters');
  assert.equal(parseWorldCode(world.code), seed);
  families.set(world.kind, families.get(world.kind) ?? seed);
  assert.ok(world.sky.celestialHaze > 0 && world.sky.hazeDensity > 0);
  assert.equal(world.terrain.colors.length, world.terrain.regions.length);
  assert.equal(world.terrain.forms.length, world.terrain.regions.length);
}
assert.equal(families.size, 4, 'seeds must cover all four world families');
assert.equal(JSON.stringify(skyDefaults), defaultsBefore, 'profiles cannot mutate shared defaults');
assert.equal(parseWorldCode(' ffffffff '), 4294967295);
for (const code of ['123', 'ZZZZZZZZ', '-0000001', '100000000', '']) assert.equal(parseWorldCode(code), null);
for (const [kind, seed] of families) {
  const world = createWorld(seed);
  const manager = new TerrainManager(world), repeat = new TerrainManager(createWorld(seed));
  const scene = new THREE.Scene();
  const regionNames = new Set<string>();
  manager.onBiomeChange = name => regionNames.add(name);
  // Off-axis samples exercise continuous geography, negative coordinates and region boundaries.
  for (let x = -4000; x <= 4000; x += 400) {
    for (let z = -4000; z <= 4000; z += 400) {
      const height = manager.getHeight(x, z);
      assert.ok(Number.isFinite(height), kind + ' height must be finite');
      assert.equal(height, repeat.getHeight(x, z), 'independent instances reproduce geography');
      assert.ok(Math.abs(manager.getHeight(x + 0.001, z) - height) < .1, 'heightfield must be continuous');
    }
  }
  assert.notDeepEqual(manager.getRegionAt(2000, 0), manager.getRegionAt(0, 2000), 'regions must not be radial rings');
  for (let i = 0; i < 12; i++) manager.update(new THREE.Vector3(1200, 0, -800), scene);
  scene.updateMatrixWorld(true);
  const surfaces = scene.children.map(group => group.children[0]);
  ray.set(new THREE.Vector3(1221, 1000, -789), new THREE.Vector3(0, -1, 0));
  const hit = ray.intersectObjects(surfaces)[0];
  assert.ok(hit && Math.abs(hit.point.y - manager.getHeight(1221, -789) - CONFIG.terrain.groupYOffset) < .0001, kind + ' rendered terrain must match collision');
  assert.ok([...regionNames].every(name => world.terrain.regions.includes(name)));
  manager.dispose(scene); repeat.dispose(new THREE.Scene());
}
console.log('PASS 100 deterministic world profiles, all families, code validation, spatial continuity and per-family collision meshes');
console.log('World QA seeds:', Object.fromEntries(families));

const timeSeeds = new Map<string, number>();
const familyTimes = new Map<string, Set<string>>();
const clouds = new Set<string>();
for (let seed = 0; seed < 400; seed++) {
  const w = createWorld(seed);
  timeSeeds.set(w.conditions.timeOfDay, timeSeeds.get(w.conditions.timeOfDay) ?? seed);
  if (!familyTimes.has(w.kind)) familyTimes.set(w.kind, new Set());
  familyTimes.get(w.kind)!.add(w.conditions.timeOfDay);
  clouds.add(JSON.stringify(w.sky.cloudOffset));
  assert.deepEqual(w, createWorld(seed), 'sky conditions must reproduce with the same code');
  assert.equal(w.conditions.skyRevision, 4);
  const hazeLimit = w.conditions.weather === 'Clear' ? 0.00255 : w.conditions.weather === 'Hazy' ? 0.0051 : 0.00382;
  assert.ok(w.sky.hazeDensity <= hazeLimit, 'weather haze must stay within visibility budget');
  assert.ok(w.sky.celestialHaze < 1.05, 'celestial haze must preserve visible planet detail');
  if (w.conditions.timeOfDay === 'Daylight') assert.equal(w.sky.stars.brightness, 0, 'no daylight stars');
  if (w.conditions.timeOfDay === 'Night') {
    assert.equal(w.sky.sunStrength, 0, 'no night sun halo');
    assert.equal(w.lighting.intensity, 0, 'no sunlight from below the terrain');
    assert.ok(w.lighting.position[1] < 0);
  }
  assert.ok(w.lighting.position.every(Number.isFinite));
}
assert.equal(timeSeeds.size, 5);
for (const [family, times] of familyTimes) assert.equal(times.size, 5, family + ' must support every time of day');
assert.equal(clouds.size, 400, 'cloud formations must vary with world seeds');
console.log('PASS seeded time/weather variety across every world family; day/night illumination');
console.log('Sky QA seeds:', Object.fromEntries(timeSeeds));
let destination = createWorld(8);
const tour = new Set<string>();
for (let i = 0; i < 10; i++) {
  const next = discoverWorld(destination, i);
  assert.notEqual(next.kind, destination.kind);
  assert.notEqual(next.conditions.timeOfDay, destination.conditions.timeOfDay);
  assert.notEqual(next.conditions.skyStyle, destination.conditions.skyStyle);
  assert.deepEqual(next, createWorld(next.seed));
  tour.add(next.conditions.timeOfDay); destination = next;
}
assert.equal(tour.size, 5, 'discovery includes night and all other lighting moods');
for (const hz of [30, 60, 90, 144]) {
  const clock = new SimulationClock(); let previous = 0, current = 0, lastRendered = 0;
  for (let frame = 0; frame < hz; frame++) {
    clock.advance(1 / hz, step => { previous = current; current += step * 100; });
    const rendered = previous + (current - previous) * clock.alpha;
    if (frame > 1) assert.ok(Math.abs(rendered - lastRendered - 100 / hz) < 1e-7, 'render interpolation removes fixed-step cadence jitter');
    lastRendered = rendered;
  }
  clock.reset(); assert.equal(clock.alpha, 0);
}

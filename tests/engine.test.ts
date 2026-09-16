import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SimulationClock } from '../src/engine/Simulation';
import { TerrainManager } from '../src/engine/TerrainManager';
import { ShipController } from '../src/engine/ShipController';
import { ShipModel } from '../src/engine/ShipModel';
import { SkyManager } from '../src/engine/SkyManager';
import { CONFIG } from '../src/engine/constants';
import { PersistenceService } from '../src/engine/PersistenceService';
import { createWorld, parseWorldCode } from '../src/engine/WorldProfile';
import skyDefaults from '../src/engine/ModuleConfigs/skyConfig';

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
// Wings follow fuselage, nose and canopy in the procedural assembly.
for (const index of [3, 4]) {
  const wing = ship.group.children[index] as THREE.Mesh;
  const normal = wing.geometry.attributes.normal;
  assert.ok(normal.getY(0) > 0, 'both wing top surfaces must face upward');
}
ship.dispose();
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

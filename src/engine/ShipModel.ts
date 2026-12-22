import * as THREE from 'three';
import { ShipThrusters } from './ShipThrusters';

// ─── Types ────────────────────────────────────────────────────────────────────

type V3 = [number, number, number];
type WingStation = {
  absX: number;
  zFront: number;
  zRear: number;
  thick: number;   // half-thickness at main crown
  yOffset: number; // centerline vertical offset
};

interface ShipMaterials {
  hull:   THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  canopy: THREE.MeshPhysicalMaterial;
  engine: THREE.MeshStandardMaterial;
  dark:   THREE.MeshStandardMaterial;
  metal:  THREE.MeshStandardMaterial;
}

// ─── Shape Parameters ─────────────────────────────────────────────────────────
// Matches the cohesive low-poly scout turnaround while preserving the exact
// VoidRunner silhouette (~2:1 wide wingspan, hex nose, twin nacelles + fins).

const SHIP_SCALE = 2.25;

// Swept tapered airfoil wing stations (symmetric about x = 0)
const WING_STATIONS: WingStation[] = [
  { absX: 0.24, zFront:  0.26, zRear: -0.70, thick: 0.072, yOffset: -0.015 }, // embedded into fuselage hex bevel
  { absX: 1.00, zFront:  0.08, zRear: -0.68, thick: 0.056, yOffset: -0.008 }, // cleanly behind engine intake throat
  { absX: 2.35, zFront: -0.06, zRear: -0.72, thick: 0.038, yOffset:  0.000 }, // mid-outer wing
  { absX: 3.80, zFront: -0.22, zRear: -0.80, thick: 0.022, yOffset:  0.004 }, // wingtip inside cannon pod
];

// Nacelle centerline (mirrored ±x)
const ENGINE = { absX: 1.0, y: 0.0, sides: 10 };

// Swept F-16 style vertical stabiliser fin atop each nacelle
const FIN = {
  baseY:   0.26, // embedded inside nacelle crown so zero gap
  collarY: 0.39, // top of dorsal fillet collar
  topY:    0.84, // fin apex
  rootFrontZ:  0.14,
  rootRearZ:  -0.96,
  tipFrontZ:  -0.46,
  tipRearZ:   -0.92,
  rootHalfW:   0.058,
  tipHalfW:    0.018,
};

// Wingtip cannon mounting pod (mirrored ±x)
const CANNON = { absX: 3.80, y: 0.004 };

// ─── ShipModel ────────────────────────────────────────────────────────────────

export class ShipModel {
  private flaps: THREE.Group[] = [];
  private thrusters: ShipThrusters;
  public group: THREE.Group;
  public glowMaterialLeft:  THREE.MeshStandardMaterial;
  public glowMaterialRight: THREE.MeshStandardMaterial;

  private static readonly GLOW_COLOR = 0x66ccff; // Sky blue plasma

  constructor(skinColor: string, accentColor = '#ff0000') {
    const makeGlow = () => new THREE.MeshStandardMaterial({
      color: ShipModel.GLOW_COLOR,
      emissive: ShipModel.GLOW_COLOR,
      emissiveIntensity: 1.6,
    });
    this.glowMaterialLeft  = makeGlow();
    this.glowMaterialRight = makeGlow();
    this.group = this.buildShip(skinColor, accentColor);
    this.thrusters = new ShipThrusters(this.group);
    this.setThrusterGlow(1.6, 1.6);
  }

  /** Set emissive intensity for each thruster independently. */
  public setThrusterGlow(left: number, right: number, boosting = false): void {
    // Hard-cap emissive intensity so UnrealBloomPass never blows out into a white block.
    // Normalize against typical thrust target (~8.0) into a crisp bloom-safe range.
    const safeLeft  = THREE.MathUtils.clamp(left * (boosting ? 0.52 : 0.42), 0, boosting ? 4.2 : 2.6);
    const safeRight = THREE.MathUtils.clamp(right * (boosting ? 0.52 : 0.42), 0, boosting ? 4.2 : 2.6);
    this.glowMaterialLeft.emissiveIntensity  = safeLeft;
    this.glowMaterialRight.emissiveIntensity = safeRight;
    const coreColor = boosting ? 0xb4eeff : ShipModel.GLOW_COLOR;
    this.glowMaterialLeft.emissive.setHex(coreColor);
    this.glowMaterialRight.emissive.setHex(coreColor);
    this.thrusters.update(left, right, boosting);
  }

  public setControlSurfaces(pitch: number, roll: number, dtScale: number, braking = false, yaw = 0) {
    this.flaps.forEach((flap, i) => {
      const sideSign = i === 0 ? -1 : 1;
      // Real elevon + airbrake behavior:
      // - pitch deflects both flaps together (W pull up → trailing edge up)
      // - roll deflects left/right differentially to bank/turn
      // - yaw adds subtle differential trim
      // - Space deploys both flaps downward as airbrakes
      const aileron = roll * (-sideSign * 0.52);
      const elevator = pitch * -0.42;
      const rudderTrim = yaw * (sideSign * 0.12);
      const airbrake = braking ? 0.78 : 0;
      const target = THREE.MathUtils.clamp(elevator + aileron + rudderTrim + airbrake, -0.85, 0.95);
      flap.rotation.x = THREE.MathUtils.lerp(flap.rotation.x, target, 1 - Math.pow(0.76, dtScale));
    });
  }

  public dispose() {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      geometries.add(obj.geometry);
      (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(mat => materials.add(mat));
    });
    geometries.forEach(geo => geo.dispose());
    materials.forEach(mat => mat.dispose());
  }

  // ── Orchestrator ────────────────────────────────────────────────────────────

  private buildShip(skinColor: string, accentColor: string): THREE.Group {
    const ship = new THREE.Group();
    const mats = ShipModel.buildMaterials(skinColor, accentColor);

    this.addFuselageAndNose(ship, mats.hull, mats.dark, mats.metal);
    this.addDorsalSpine(ship, mats.hull, mats.dark, mats.metal);
    this.addCockpit(ship, mats.canopy, mats.metal, mats.dark);
    this.addInterEngineDeck(ship, mats.hull);
    this.addWings(ship, mats.hull, mats.accent, mats.dark);
    this.addFlaps(ship, mats.accent);
    this.addEngines(ship, mats.engine, mats.accent, mats.dark, mats.metal);
    this.addFins(ship, mats.hull, mats.engine);
    this.addWingtipCannons(ship, mats.hull, mats.accent, mats.dark, mats.metal);

    ship.scale.setScalar(SHIP_SCALE);
    ship.traverse(child => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    return ship;
  }

  // ── Fuselage & Nose (single continuous faceted loft) ────────────────────────

  private addFuselageAndNose(
    ship: THREE.Group,
    hullMat: THREE.Material,
    darkMat: THREE.Material,
    metalMat: THREE.Material,
  ): void {
    // Each station: [z, topHW, midHW, botHW, topY, midY, botY]
    const stations: [number, number, number, number, number, number, number][] = [
      [-1.08, 0.22, 0.31, 0.20,  0.14,  0.00, -0.14], // rear bulkhead
      [-0.78, 0.30, 0.42, 0.28,  0.17,  0.00, -0.17], // aft fuselage
      [-0.12, 0.32, 0.46, 0.30,  0.18,  0.01, -0.17], // shoulder widest point
      [ 0.52, 0.27, 0.42, 0.25,  0.16,  0.00, -0.16], // cockpit waist
      [ 1.02, 0.22, 0.34, 0.20,  0.13, -0.01, -0.14], // nose root transition
      [ 1.62, 0.14, 0.22, 0.13,  0.08, -0.015, -0.10], // mid nose taper
      [ 2.16, 0.07, 0.11, 0.065, 0.04, -0.015, -0.05], // forward nose
      [ 2.40, 0.032, 0.048, 0.030, 0.015, -0.012, -0.025], // blunt closed tip
    ];

    const rings: V3[][] = stations.map(([z, tW, mW, bW, tY, mY, bY]) => [
      [-tW, tY, z], // top-left
      [ tW, tY, z], // top-right
      [ mW, mY, z], // right chine
      [ bW, bY, z], // bottom-right
      [-bW, bY, z], // bottom-left
      [-mW, mY, z], // left chine
    ]);

    const fuselage = new THREE.Mesh(ShipModel.loftRings(rings, true, true), hullMat);
    fuselage.name = 'Fuselage';
    ship.add(fuselage);

    // Subtle under-hull ventral keel for stronger side/3-4 profile
    const keelRings: V3[][] = [
      [[-0.14, -0.15, -0.96], [0.14, -0.15, -0.96], [0.09, -0.21, -0.90], [-0.09, -0.21, -0.90]],
      [[-0.18, -0.16, -0.10], [0.18, -0.16, -0.10], [0.11, -0.22, -0.10], [-0.11, -0.22, -0.10]],
      [[-0.13, -0.14,  0.88], [0.13, -0.14,  0.88], [0.06, -0.17,  0.82], [-0.06, -0.17,  0.82]],
    ];
    ship.add(new THREE.Mesh(ShipModel.loftRings(keelRings, true, true), darkMat));

    // Recessed dark central auxiliary vent at rear bulkhead (matches turnaround hero view)
    const ventFrameRings: V3[][] = [
      [[-0.16,  0.11, -1.10], [0.16,  0.11, -1.10], [0.21, 0.01, -1.10], [0.14, -0.09, -1.10], [-0.14, -0.09, -1.10], [-0.21, 0.01, -1.10]],
      [[-0.19,  0.13, -1.04], [0.19,  0.13, -1.04], [0.24, 0.01, -1.04], [0.17, -0.11, -1.04], [-0.17, -0.11, -1.04], [-0.24, 0.01, -1.04]],
    ];
    ship.add(new THREE.Mesh(ShipModel.loftRings(ventFrameRings, false, false), metalMat));
    const ventCapRings: V3[][] = [
      [[-0.14,  0.09, -1.09], [0.14,  0.09, -1.09], [0.18, 0.01, -1.09], [0.12, -0.07, -1.09], [-0.12, -0.07, -1.09], [-0.18, 0.01, -1.09]],
    ];
    // Cap facing -z
    const vc = ventCapRings[0];
    const ventVerts: number[] = [];
    for (let i = 1; i < vc.length - 1; i++) ventVerts.push(...vc[0], ...vc[i], ...vc[i + 1]);
    ship.add(new THREE.Mesh(ShipModel.bufGeo(ventVerts), darkMat));
  }

  // ── Tapered Dorsal Spine (flows smoothly off canopy rear) ───────────────────

  private addDorsalSpine(
    ship: THREE.Group,
    hullMat: THREE.Material,
    darkMat: THREE.Material,
    metalMat: THREE.Material,
  ): void {
    // [z, baseHW, topHW, baseY, topY]
    const spineStations: [number, number, number, number, number][] = [
      [-1.04, 0.21, 0.13, 0.10, 0.22], // rear deck
      [-0.64, 0.25, 0.15, 0.12, 0.29], // mid-aft
      [-0.18, 0.26, 0.14, 0.14, 0.34], // meets canopy rear ridge
      [ 0.10, 0.22, 0.12, 0.14, 0.35], // embedded behind canopy
    ];
    const rings: V3[][] = spineStations.map(([z, bW, tW, bY, tY]) => [
      [-tW, tY, z],
      [ tW, tY, z],
      [ bW, bY, z],
      [-bW, bY, z],
    ]);
    const spine = new THREE.Mesh(ShipModel.loftRings(rings, true, true), hullMat);
    spine.name = 'Dorsal spine';
    ship.add(spine);

    // Subtle recessed dorsal panel stripe / cooling louver along top centerline
    const ventGeo = new THREE.BoxGeometry(0.11, 0.016, 0.36);
    ShipModel.addPart(ship, ventGeo, darkMat, [0, 0.285, -0.58], [-0.14, 0, 0]);
    const trimGeo = new THREE.BoxGeometry(0.15, 0.012, 0.42);
    ShipModel.addPart(ship, trimGeo, metalMat, [0, 0.278, -0.58], [-0.14, 0, 0]);
  }

  // ── Cockpit Canopy + Fitted Frame/Coaming ───────────────────────────────────

  private addCockpit(
    ship: THREE.Group,
    canopyMat: THREE.Material,
    metalMat: THREE.Material,
    darkMat: THREE.Material,
  ): void {
    // Low-poly sculpted coaming base sitting flush on the fuselage top
    const coamingRings: V3[][] = [
      [[-0.22, 0.14,  0.00], [0.22, 0.14,  0.00], [0.24, 0.13,  0.00], [-0.24, 0.13,  0.00]],
      [[-0.25, 0.175, 0.08], [0.25, 0.175, 0.08], [0.28, 0.13,  0.08], [-0.28, 0.13,  0.08]],
      [[-0.24, 0.172, 0.56], [0.24, 0.172, 0.56], [0.27, 0.125, 0.56], [-0.27, 0.125, 0.56]],
      [[-0.14, 0.15,  0.86], [0.14, 0.15,  0.86], [0.17, 0.115, 0.86], [-0.17, 0.115, 0.86]],
    ];
    ship.add(new THREE.Mesh(ShipModel.loftRings(coamingRings, true, true), metalMat));

    // Minimal interior cockpit seat & console silhouette visible through translucent glass
    ShipModel.addPart(ship, new THREE.BoxGeometry(0.18, 0.11, 0.16), darkMat, [0, 0.21, 0.22], [-0.22, 0, 0]);
    ShipModel.addPart(ship, new THREE.BoxGeometry(0.24, 0.06, 0.16), darkMat, [0, 0.18, 0.50], [0.18, 0, 0]);

    // Clean, mullion-free faceted translucent glass canopy
    const canopyRings: V3[][] = [
      [[-0.13, 0.34, 0.06], [0.13, 0.34, 0.06], [0.22, 0.165, 0.04], [-0.22, 0.165, 0.04]],
      [[-0.12, 0.365, 0.22], [0.12, 0.365, 0.22], [0.225, 0.168, 0.22], [-0.225, 0.168, 0.22]],
      [[-0.10, 0.345, 0.50], [0.10, 0.345, 0.50], [0.205, 0.164, 0.52], [-0.205, 0.164, 0.52]],
      [[-0.03, 0.168, 0.82], [0.03, 0.168, 0.82], [0.115, 0.145, 0.82], [-0.115, 0.145, 0.82]],
    ];
    const canopy = new THREE.Mesh(ShipModel.loftRings(canopyRings, true, true), canopyMat);
    canopy.name = 'Canopy';
    ship.add(canopy);
  }

  // ── Inter-Engine Rear Deck (unifies fuselage & nacelles visually) ───────────

  private addInterEngineDeck(ship: THREE.Group, hullMat: THREE.Material): void {
    // Wing-root fillet strakes hugging fuselage sides without entering the intake throat.
    for (const side of [-1, 1]) {
      const f = (x: number, y: number, z: number): V3 => [side * x, y, z];
      const r0: V3[] = [f(0.28, 0.068, -0.74), f(0.64, 0.048, -0.74), f(0.64, -0.052, -0.74), f(0.28, -0.088, -0.74)];
      const r1: V3[] = [f(0.30, 0.072,  0.10), f(0.58, 0.036,  0.10), f(0.58, -0.040,  0.10), f(0.30, -0.082,  0.10)];
      const r2: V3[] = [f(0.26, 0.040,  0.54), f(0.42, 0.006,  0.34), f(0.42, -0.026,  0.34), f(0.26, -0.058,  0.54)];
      const rings = side > 0 ? [r0, r1, r2] : [r0.slice().reverse(), r1.slice().reverse(), r2.slice().reverse()];
      ship.add(new THREE.Mesh(ShipModel.loftRings(rings, true, true), hullMat));
    }
  }

  // ── Swept Tapered Airfoil Wings ─────────────────────────────────────────────

  private addWings(
    ship: THREE.Group,
    hullMat: THREE.Material,
    accentMat: THREE.Material,
    darkMat: THREE.Material,
  ): void {
    for (const side of [-1, 1] as const) {
      const rings = WING_STATIONS.map(s => ShipModel.wingSection(s, side));
      // Mirror order along span so outward normals stay CCW for both sides
      const ordered = side > 0 ? rings : rings.slice().reverse();
      const wing = new THREE.Mesh(ShipModel.loftRings(ordered, true, true), hullMat);
      wing.name = side < 0 ? 'Wing left' : 'Wing right';
      ship.add(wing);

      // Flush leading-edge root accent trim tucked cleanly inboard of the nacelle wall
      ShipModel.addWingPatch(
        ship, side, accentMat,
        0.42, 0.14, 0.04,
        0.60, 0.06, -0.04,
        0.008,
        0,
      );

      // Flush dark access panel on mid-wing top
      ShipModel.addWingPatch(ship, side, darkMat, 1.56, -0.16, -0.34, 2.02, -0.24, -0.42, 0.006, 0);
    }
  }

  // ── Swept Tapered Trailing-Edge Control Flaps ───────────────────────────────

  private addFlaps(ship: THREE.Group, accentMat: THREE.Material): void {
    const innerAbsX = 1.48;
    const outerAbsX = 3.16;

    for (const side of [-1, 1] as const) {
      const innerFrontZ = ShipModel.lerpWingZFrontRear(innerAbsX).zRear;
      const outerFrontZ = ShipModel.lerpWingZFrontRear(outerAbsX).zRear;
      const innerRearZ  = innerFrontZ - 0.24;
      const outerRearZ  = outerFrontZ - 0.16;
      const midX = side * ((innerAbsX + outerAbsX) * 0.5);
      const midZ = (innerFrontZ + outerFrontZ) * 0.5;
      const midY = ShipModel.sampleWingY((innerAbsX + outerAbsX) * 0.5);

      const flapGroup = new THREE.Group();
      flapGroup.name = side < 0 ? 'Flap left' : 'Flap right';
      flapGroup.position.set(midX, midY, midZ);

      const makeStation = (absX: number, fz: number, rz: number, h: number): V3[] => {
        const lx = side * absX - midX;
        const ly = ShipModel.sampleWingY(absX) - midY;
        const lf = fz - midZ + 0.04; // slight overlap into wing trailing edge so no gap
        const lr = rz - midZ;
        return [
          [lx, ly + h, lf],
          [lx, ly + h * 0.25, lr],
          [lx, ly - h * 0.25, lr],
          [lx, ly - h, lf],
        ];
      };

      const stIn  = makeStation(innerAbsX, innerFrontZ, innerRearZ, 0.026);
      const stOut = makeStation(outerAbsX, outerFrontZ, outerRearZ, 0.018);
      const rings = side > 0 ? [stIn, stOut] : [stOut, stIn];
      const flapMesh = new THREE.Mesh(ShipModel.loftRings(rings, true, true), accentMat);
      flapGroup.add(flapMesh);

      this.flaps.push(flapGroup);
      ship.add(flapGroup);
    }
  }

  // ── Twin Solid Faceted Engine Nacelles ──────────────────────────────────────

  private addEngines(
    ship: THREE.Group,
    engineMat: THREE.Material,
    accentMat: THREE.Material,
    darkMat: THREE.Material,
    metalMat: THREE.Material,
  ): void {
    const N = ENGINE.sides;
    const makeRing = (cx: number, cy: number, z: number, r: number): V3[] => {
      const pts: V3[] = [];
      // Clockwise around +z starting from top-left for consistent outward normals
      for (let i = 0; i < N; i++) {
        const a = Math.PI * 0.5 + (i / N) * Math.PI * 2;
        pts.push([cx - Math.cos(a) * r, cy + Math.sin(a) * r, z]);
      }
      return pts;
    };

    for (const side of [-1, 1] as const) {
      const cx = ENGINE.absX * side;
      const cy = ENGINE.y;
      const glowMat = side < 0 ? this.glowMaterialLeft : this.glowMaterialRight;

      // Main closed nacelle cowling (aft taper to front intake shoulder)
      const bodyRings = [
        makeRing(cx, cy, -1.04, 0.34),
        makeRing(cx, cy, -0.60, 0.385),
        makeRing(cx, cy, -0.02, 0.39),
        makeRing(cx, cy,  0.26, 0.365),
      ];
      const body = new THREE.Mesh(ShipModel.loftRings(bodyRings, true, true), engineMat);
      body.name = side < 0 ? 'Engine nacelle left' : 'Engine nacelle right';
      ship.add(body);

      // Flush chamfered accent band around mid-nacelle
      const bandRings = [
        makeRing(cx, cy, -0.10, 0.394),
        makeRing(cx, cy, -0.06, 0.412),
        makeRing(cx, cy,  0.06, 0.412),
        makeRing(cx, cy,  0.10, 0.390),
      ];
      ship.add(new THREE.Mesh(ShipModel.loftRings(bandRings, false, false), accentMat));

      // Front chamfered metallic intake lip rolling into recessed dark throat
      const intakeRings = [
        makeRing(cx, cy, 0.25, 0.365),
        makeRing(cx, cy, 0.34, 0.355),
        makeRing(cx, cy, 0.38, 0.315),
        makeRing(cx, cy, 0.20, 0.285),
      ];
      ship.add(new THREE.Mesh(ShipModel.loftRings(intakeRings, false, false), metalMat));

      // Dark recessed intake backing plate (facing +z)
      const backPlate = makeRing(cx, cy, 0.21, 0.295);
      const bpVerts: number[] = [];
      for (let i = 1; i < N - 1; i++) bpVerts.push(...backPlate[0], ...backPlate[i + 1], ...backPlate[i]);
      ship.add(new THREE.Mesh(ShipModel.bufGeo(bpVerts), darkMat));

      // Central metallic intake cone / shock spindle
      const spindle = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.22, N), metalMat);
      spindle.position.set(cx, cy, 0.28);
      spindle.rotation.x = Math.PI / 2;
      ship.add(spindle);

      // Tapered metallic rear exhaust nozzle collar
      const nozzleRings = [
        makeRing(cx, cy, -1.27, 0.245),
        makeRing(cx, cy, -1.14, 0.31),
        makeRing(cx, cy, -1.00, 0.355),
      ];
      ship.add(new THREE.Mesh(ShipModel.loftRings(nozzleRings, false, false), metalMat));

      // Dark inner nozzle wall backing + glowing sky-blue plasma exhaust core
      const glowCore = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, N), glowMat);
      glowCore.position.set(cx, cy, -1.23);
      glowCore.rotation.x = Math.PI / 2;
      ship.add(glowCore);

      // Aft dark nozzle rim ring
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.022, 5, N), darkMat);
      rim.position.set(cx, cy, -1.27);
      ship.add(rim);
    }
  }

  // ── Swept F-16 Vertical Stabiliser Fins (with solid dorsal collars) ────────

  private addFins(ship: THREE.Group, hullMat: THREE.Material, engineMat: THREE.Material): void {
    const { baseY, collarY, topY, rootFrontZ, rootRearZ, tipFrontZ, tipRearZ, rootHalfW, tipHalfW } = FIN;

    for (const side of [-1, 1] as const) {
      const cx = ENGINE.absX * side;

      // Solid beveled dorsal collar embedded inside nacelle crown (zero gap!)
      const collarRings: V3[][] = [
        [[cx - 0.14, baseY, rootFrontZ], [cx + 0.14, baseY, rootFrontZ], [cx + 0.14, baseY, rootRearZ], [cx - 0.14, baseY, rootRearZ]],
        [[cx - 0.075, collarY, rootFrontZ - 0.08], [cx + 0.075, collarY, rootFrontZ - 0.08], [cx + 0.075, collarY, rootRearZ + 0.03], [cx - 0.075, collarY, rootRearZ + 0.03]],
      ];
      ship.add(new THREE.Mesh(ShipModel.loftVertical(collarRings), engineMat));

      // Tapered airfoil-section vertical fin rising directly from the collar
      const finBase: V3[] = [
        [cx - rootHalfW, collarY - 0.03, rootRearZ + 0.04],
        [cx,             collarY - 0.03, rootFrontZ - 0.10],
        [cx + rootHalfW, collarY - 0.03, rootRearZ + 0.04],
      ];
      const finTip: V3[] = [
        [cx - tipHalfW, topY, tipRearZ],
        [cx,            topY, tipFrontZ],
        [cx + tipHalfW, topY, tipRearZ],
      ];
      // Build 4-sided diamond-like airfoil fin for crisp facet shading
      const finBaseQuad: V3[] = [
        [cx,             collarY - 0.03, rootFrontZ - 0.10],
        [cx + rootHalfW, collarY - 0.03, (rootFrontZ + rootRearZ) * 0.5 - 0.08],
        [cx,             collarY - 0.03, rootRearZ + 0.04],
        [cx - rootHalfW, collarY - 0.03, (rootFrontZ + rootRearZ) * 0.5 - 0.08],
      ];
      const finTipQuad: V3[] = [
        [cx,            topY, tipFrontZ],
        [cx + tipHalfW, topY, (tipFrontZ + tipRearZ) * 0.5],
        [cx,            topY, tipRearZ],
        [cx - tipHalfW, topY, (tipFrontZ + tipRearZ) * 0.5],
      ];
      void finBase; void finTip;
      const fin = new THREE.Mesh(ShipModel.loftVertical([finBaseQuad, finTipQuad]), hullMat);
      fin.name = side < 0 ? 'Fin left' : 'Fin right';
      ship.add(fin);
    }
  }

  // ── Wingtip Cannon Fairing Pods & Barrels ───────────────────────────────────

  private addWingtipCannons(
    ship: THREE.Group,
    hullMat: THREE.Material,
    accentMat: THREE.Material,
    darkMat: THREE.Material,
    metalMat: THREE.Material,
  ): void {
    const N = 6;
    const hex = (cx: number, cy: number, z: number, rx: number, ry: number): V3[] => {
      const pts: V3[] = [];
      for (let i = 0; i < N; i++) {
        const a = Math.PI * 0.5 + (i / N) * Math.PI * 2;
        pts.push([cx - Math.cos(a) * rx, cy + Math.sin(a) * ry, z]);
      }
      return pts;
    };

    for (const side of [-1, 1] as const) {
      const cx = CANNON.absX * side;
      const cy = CANNON.y;

      // Solid mounting pod wrapping the thin wingtip edge cleanly
      const podRings = [
        hex(cx, cy, -0.84, 0.045, 0.045),
        hex(cx, cy, -0.74, 0.075, 0.068),
        hex(cx, cy, -0.22, 0.078, 0.070),
        hex(cx, cy, -0.14, 0.056, 0.056),
      ];
      ship.add(new THREE.Mesh(ShipModel.loftRings(podRings, true, true), hullMat));

      // Forward accent cannon housing
      const bodyRings = [
        hex(cx, cy, -0.18, 0.058, 0.058),
        hex(cx, cy,  0.14, 0.052, 0.052),
      ];
      ship.add(new THREE.Mesh(ShipModel.loftRings(bodyRings, true, true), accentMat));

      // Metallic collar ring
      const collarRings = [
        hex(cx, cy, 0.12, 0.058, 0.058),
        hex(cx, cy, 0.18, 0.056, 0.056),
      ];
      ship.add(new THREE.Mesh(ShipModel.loftRings(collarRings, false, false), metalMat));

      // Dark tapered barrel tip
      const barrelRings = [
        hex(cx, cy, 0.18, 0.036, 0.036),
        hex(cx, cy, 0.44, 0.022, 0.022),
      ];
      ship.add(new THREE.Mesh(ShipModel.loftRings(barrelRings, false, true), darkMat));

      // Compact rear pod tip stabilizer
      const finlet = new THREE.BoxGeometry(0.024, 0.09, 0.22);
      ShipModel.addPart(ship, finlet, metalMat, [cx, cy + 0.045, -0.72], [-0.22, 0, 0]);
    }
  }

  // ── Static helpers ──────────────────────────────────────────────────────────

  private static buildMaterials(skinColor: string, accentColor: string): ShipMaterials {
    const hullColor = new THREE.Color(skinColor);
    const hsl = { h: 0, s: 0, l: 0 };
    hullColor.getHSL(hsl);
    // Darker liveries read as brushed/anodized metal; lighter ones read as satin aerospace ceramic.
    const isDarkMetallic = hsl.l < 0.36;

    const mat = (color: THREE.ColorRepresentation, roughness: number, metalness: number) =>
      new THREE.MeshStandardMaterial({ color, flatShading: true, roughness, metalness });

    return {
      hull: new THREE.MeshPhysicalMaterial({
        color: hullColor,
        flatShading: true,
        roughness: isDarkMetallic ? 0.38 : 0.48,
        metalness: isDarkMetallic ? 0.44 : 0.16,
        clearcoat: isDarkMetallic ? 0.38 : 0.22,
        clearcoatRoughness: isDarkMetallic ? 0.32 : 0.48,
      }),
      accent: new THREE.MeshPhysicalMaterial({
        color: accentColor,
        flatShading: true,
        roughness: 0.28,
        metalness: 0.38,
        clearcoat: 0.55,
        clearcoatRoughness: 0.18,
      }),
      canopy: new THREE.MeshPhysicalMaterial({
        color: 0x20688f,
        transparent: true,
        opacity: 0.68,
        roughness: 0.08,
        metalness: 0.16,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        flatShading: true,
      }),
      engine: mat(0x283440, 0.38, 0.58),
      dark:   mat(0x0f1821, 0.88, 0.10),
      metal:  mat(0x9cb0bf, 0.26, 0.78),
    };
  }

  /** Build a flat-shaded BufferGeometry from a flat position array. */
  private static bufGeo(verts: number[]): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Loft consecutive rings ordered from -Z (rear) to +Z (front).
   * Each ring must be ordered clockwise when viewed from +Z (top-left → top-right → ...).
   */
  private static loftRings(rings: V3[][], capRear = false, capFront = false): THREE.BufferGeometry {
    const verts: number[] = [];
    const n = rings[0].length;
    const tri = (a: V3, b: V3, c: V3) => verts.push(...a, ...b, ...c);

    for (let s = 0; s < rings.length - 1; s++) {
      const r0 = rings[s];
      const r1 = rings[s + 1];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        tri(r1[i], r1[j], r0[j]);
        tri(r1[i], r0[j], r0[i]);
      }
    }
    if (capRear) {
      const r = rings[0];
      for (let i = 1; i < n - 1; i++) tri(r[0], r[i], r[i + 1]);
    }
    if (capFront) {
      const r = rings[rings.length - 1];
      for (let i = 1; i < n - 1; i++) tri(r[0], r[i + 1], r[i]);
    }
    return ShipModel.bufGeo(verts);
  }

  /**
   * Loft vertical rings ordered bottom → top (each ring CW when viewed from +Y).
   */
  private static loftVertical(rings: V3[][]): THREE.BufferGeometry {
    const verts: number[] = [];
    const n = rings[0].length;
    const tri = (a: V3, b: V3, c: V3) => verts.push(...a, ...b, ...c);

    for (let s = 0; s < rings.length - 1; s++) {
      const r0 = rings[s];
      const r1 = rings[s + 1];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        tri(r0[i], r0[j], r1[j]);
        tri(r0[i], r1[j], r1[i]);
      }
    }
    // Top cap (+Y normal)
    const top = rings[rings.length - 1];
    for (let i = 1; i < n - 1; i++) tri(top[0], top[i], top[i + 1]);
    return ShipModel.bufGeo(verts);
  }

  /** Build a 6-point beveled airfoil cross-section for a wing station. */
  private static wingSection(s: WingStation, side: -1 | 1): V3[] {
    const x = s.absX * side;
    const y = s.yOffset;
    const chord = s.zFront - s.zRear;
    const zCrown = s.zFront - chord * 0.28;
    const zAft = s.zRear + chord * 0.14;
    const t = s.thick;
    // Ordered CW when viewed from +X so lofting inner→outer faces outward
    return [
      [x, y,          s.zFront], // leading edge
      [x, y + t,      zCrown],   // upper crown
      [x, y + t * 0.45, zAft],   // upper trailing blend
      [x, y,          s.zRear],  // trailing edge
      [x, y - t * 0.42, zAft],   // lower trailing blend
      [x, y - t * 0.85, zCrown], // lower crown
    ];
  }

  private static lerpWingZFrontRear(absX: number): { zFront: number; zRear: number; thick: number; yOffset: number } {
    for (let i = 0; i < WING_STATIONS.length - 1; i++) {
      const a = WING_STATIONS[i];
      const b = WING_STATIONS[i + 1];
      if (absX >= a.absX && absX <= b.absX) {
        const t = (absX - a.absX) / (b.absX - a.absX);
        return {
          zFront: THREE.MathUtils.lerp(a.zFront, b.zFront, t),
          zRear:  THREE.MathUtils.lerp(a.zRear,  b.zRear,  t),
          thick:  THREE.MathUtils.lerp(a.thick,  b.thick,  t),
          yOffset: THREE.MathUtils.lerp(a.yOffset, b.yOffset, t),
        };
      }
    }
    const last = WING_STATIONS[WING_STATIONS.length - 1];
    return { zFront: last.zFront, zRear: last.zRear, thick: last.thick, yOffset: last.yOffset };
  }

  private static sampleWingY(absX: number): number {
    return ShipModel.lerpWingZFrontRear(absX).yOffset;
  }

  /** Sample upper wing surface Y at (absX, z). */
  private static sampleWing(absX: number, z: number): number {
    const s = ShipModel.lerpWingZFrontRear(absX);
    const chord = s.zFront - s.zRear;
    const zCrown = s.zFront - chord * 0.28;
    const zAft = s.zRear + chord * 0.14;
    if (z >= zCrown) {
      const t = THREE.MathUtils.clamp((s.zFront - z) / Math.max(0.001, s.zFront - zCrown), 0, 1);
      return s.yOffset + t * s.thick;
    }
    if (z >= zAft) {
      const t = THREE.MathUtils.clamp((zCrown - z) / Math.max(0.001, zCrown - zAft), 0, 1);
      return s.yOffset + THREE.MathUtils.lerp(s.thick, s.thick * 0.45, t);
    }
    const t = THREE.MathUtils.clamp((zAft - z) / Math.max(0.001, zAft - s.zRear), 0, 1);
    return s.yOffset + THREE.MathUtils.lerp(s.thick * 0.45, 0, t);
  }

  /** Add a thin flush surface patch hugging the exact upper wing slope. */
  private static addWingPatch(
    ship: THREE.Group,
    side: -1 | 1,
    mat: THREE.Material,
    x0: number, z0f: number, z0r: number,
    x1: number, z1f: number, z1r: number,
    raise: number,
    _unused: number,
  ): void {
    void _unused;
    const st = (absX: number, zf: number, zr: number): V3[] => {
      const x = side * absX;
      const yf = ShipModel.sampleWing(absX, zf);
      const yr = ShipModel.sampleWing(absX, zr);
      return [
        [x, yf + raise, zf],
        [x, yr + raise, zr],
        [x, yr - 0.002, zr],
        [x, yf - 0.002, zf],
      ];
    };
    const r0 = st(x0, z0f, z0r);
    const r1 = st(x1, z1f, z1r);
    const rings = side > 0 ? [r0, r1] : [r1, r0];
    ship.add(new THREE.Mesh(ShipModel.loftRings(rings, true, true), mat));
  }

  /** Create and add a mesh with optional rotation. */
  private static addPart(
    ship: THREE.Group,
    geo:  THREE.BufferGeometry,
    mat:  THREE.Material,
    pos:  V3,
    rot:  V3 = [0, 0, 0],
  ): void {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    ship.add(mesh);
  }
}

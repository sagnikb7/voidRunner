// ─── Master Config ───────────────────────────────────────────────────────────
// Top-level gameplay configuration. Complex module configs are imported from
// ModuleConfigs/ and merged in — edit those files to tune terrain or lighting.

import lightConfig   from './ModuleConfigs/lightConfig';
import terrainConfig from './ModuleConfigs/terrainConfig';
import skyConfig from './ModuleConfigs/skyConfig';

const masterConfig = {

  // ── Health ──────────────────────────────────────────────────────────────────
  // Ship hull points. upgradeBonus is added per upgrade level (max 5 levels).
  health: {
    max: 100,
    upgradeBonus: 20,       // +20 HP per upgrade level → max 200 HP at level 5
  },

  // ── Fuel / Plasma ──────────────────────────────────────────────────────────
  // Plasma is consumed every frame. Flying too high drains it faster.
  // upgradeEfficiency reduces drain by 10% per level.
  fuel: {
    enabled: true,            // Independent survival module; disable for future combat modes.
    boostDrainMultiplier: 3.4,// Tactical NOS burn (~8.2 plasma/s, ~1.6× higher cost per km than cruise)
    max: 100,
    drainRate: 0.04,           // base plasma consumed per frame-tick
    upgradeEfficiency: 0.1,    // 10% drain reduction per upgrade level
    highAltMultiplier: 3,      // drain multiplier above warningThreshold
    criticalAltMultiplier: 10, // drain multiplier above criticalThreshold
  },

  // ── Tactical NOS Capacitor ─────────────────────────────────────────────────
  // Limits continuous boost bursts with strictly proportional recharge:
  // 3.5 s max burn → 10 s full recharge (1.75 s burn → 5 s recharge).
  // Overheating to 0% locks briefly until cooled to 35% (~3.5 s breather).
  nos: {
    maxDurationSeconds: 3.5,
    fullCooldownSeconds: 10.0,
    overheatUnlockFraction: 0.35,
  },

  // ── Ship Physics ────────────────────────────────────────────────────────────
  // Speed in m/s (HUD converts to km/h × 3.6).
  // Diving accelerates toward max, climbing decelerates toward min.
  // drag pulls speed back toward cruise when flying level.
  speed: {
    min: 40,                // stall speed — ship won't go slower
    max: 250,               // terminal velocity — cap from diving
    cruise: 100,            // neutral speed when flying level
    accelRate: 0.5,         // speed gained per tick while diving
    decelRate: 0.3,         // speed lost per tick while climbing
    gravityImpact: 0.8,     // how much pitch angle affects speed change
    throttleMultiplier: 1.5,// W-key thrust = accelRate × this
    drag: 0.01,             // pull toward cruise speed when level
    gravity: 0.075,         // base downward force applied every frame (units/tick)
  },

  // ── Ship Controls ──────────────────────────────────────────────────────────
  // Torque values = angular acceleration per input per frame.
  // Lower = sluggish, higher = twitchy. damping bleeds off rotation each frame.
  // agilityReduction: at max speed, torques are reduced by this fraction (0–1).
  shipControls: {
    pitchTorque: 0.0015,    // W/S nose up/down responsiveness
    rollTorque: 0.0035,     // A/D roll responsiveness
    yawTorque: 0.0008,      // Q/E rudder responsiveness
    bankingYaw: 0.0015,     // auto-yaw induced by rolling (coordinated turn)
    noseDip: 0.000035,      // Gentle drift; leaves room for deliberate aiming.
    legacyPitchBoost: false,
    airbrakeDrag: 0.04,
    damping: 0.88,          // 0.88 = 12% rotation decay per frame (air resistance)
    agilityReduction: 0.3,  // Keep aiming authority at high speed.
    forwardScale: 0.0135,   // converts speed to position movement per tick (true m/s = speed × forwardScale × 60)
    gravityScale: 0.15,     // scales gravity for flight feel (lower = floatier)
  },

  // ── Engine Glow ────────────────────────────────────────────────────────────
  // Controls the exhaust glow animation on the ship engines.
  shipGlow: {
    idleBase: 1.4,          // resting glow intensity
    idleAmplitude: 0.3,     // how much the idle pulse oscillates (±0.3)
    idleFrequency: 0.0015,  // pulse speed (radians per ms)
    thrustTarget: 8.0,      // glow intensity when W is held
    thrustLerp: 0.1,        // how fast glow ramps up on thrust
    fadeLerp: 0.04,         // how fast glow fades back to idle
    yawGlowDelta: 2.0,      // how much one thruster dims/brightens during yaw
  },

  // ── Camera ─────────────────────────────────────────────────────────────────
  // Third-person chase camera. offset = position behind ship, lookAtOffset = focus ahead.
  // FOV widens at high speed for a sense of velocity (fov → maxFov).
  camera: {
    fov: 73,                // base field of view (degrees) at min speed
    maxFov: 88,             // Dynamic speed-FOV expansion sells acceleration while preserving aim.
    aimDistance: 180,       // Boresight convergence distance for future weapons.
    near: 0.1,              // near clipping plane
    far: 3000,              // far clipping plane — matches fog fade
    pixelRatioCap: 1.5,     // caps devicePixelRatio for performance
    lerp: 0.1,              // camera smoothing (0 = frozen, 1 = instant)
    offset: [0, 6.5, -26] as [number, number, number],     // Slightly closer chase view, without the old close-up.
    lookAtOffset: [0, 3, 25] as [number, number, number],  // More route visibility above the ship.
    terrainClearance: 2,    // minimum height above terrain for camera
  },

  // ── Terrain ────────────────────────────────────────────────────────────────
  // Defined in ModuleConfigs/terrainConfig.ts — edit there to tune noise, biomes, canyon, colours.
  terrain: terrainConfig,

  // ── Plasma Recharger ───────────────────────────────────────────────────────
  // Beam stations that spawn ahead of the ship. Fly through the beam to refuel.
  // Fuel amount scales with proximity — closer to base = more fuel.
  plasmaRecharger: {
    baseRadius: 3.5,
    baseHeight: 1.2,
    beamConeSpread: 8,
    beamBaseRadius: 2,
    beamRange: 90,
    maxFuelReplenish: 75,   // max fuel at point-blank flyover (floor 18 on rim pass)
    collectionRadius: 15,   // horizontal collection radius inside the beam height
    shipGlowDuration: 1.2,  // seconds the ship glows after collecting
    lifetime: 30,           // seconds before uncollected recharger expires (last 6s amber pulse)
    maxAngleOffset: .85,    // ~49° max lateral deviation so flights genuinely bank & weave
    difficultyRampCount: 8, // collections before full weave spread unlocks
    collectPoints: 500,     // nominal score baseline (scaled 390–700 by precision)
    spawning: {
      reactionSeconds: 3.5,
      maxSearchDistance: 1050,
      routeClearance: 16,
      passedDistance: 180,
      firstDistance: 500,   // first recharger is placed ahead for immediate sightline
      minDistance: 320,     // closest spawn when fuel is low
      maxDistance: 950,     // farthest spawn when fuel is full (often beyond direct visibility → use radar)
    },
  },

  // ── Altitude Rules ─────────────────────────────────────────────────────────
  // Guardrails that punish flying too high or warn when too low.
  altitude: {
    warningThreshold: 150,  // alt (m) where "HIGH ALTITUDE" warning + 4× drain starts
    criticalThreshold: 200, // alt (m) where "PULL BACK" + 10× drain + death timer starts
    criticalTimeout: 3,     // seconds above critical before forced death
    groundWarningOffset: 15,// units above terrain that triggers "PULL UP!" warning
    collisionOffset: 1,     // units above terrain = instant crash
    spawnClearance: 35,     // units above terrain for ship spawn
    spawnMinY: 5,           // minimum spawn Y position
    spawnMaxY: 70,          // maximum spawn Y position
  },

  // ── Visuals ────────────────────────────────────────────────────────────────
  visuals: {
    atmosphere: skyConfig,

    // ── Lighting ──────────────────────────────────────────────────────────────
    // Defined in ModuleConfigs/lightConfig.ts — edit there to tune sun, presets, intensity walk.
    lighting: lightConfig,

    // Bloom post-processing — glow effect that intensifies at high speed
    bloom: {
    baseStrength: 0.35,   // Preserve facets; let plasma carry the glow.
    speedBoost: 0.15,
      radius: 0.3,          // blur spread
      threshold: 0.8,       // brightness cutoff for bloom
    },

    // Collectible particle burst — cyan sparkles that fly toward ship on fuel pickup
    particles: {
      count: 200,           // total particle pool size
      size: 3,              // screen-space pixel size; no near-camera enlargement
      opacity: 0.6,         // particle brightness
      lerp: 0.15,           // how fast particles home toward ship
      collectionThreshold: 0.5, // distance to ship before particle despawns
      minSpawnRadius: 5,    // closest particle spawn distance from pickup
      maxSpawnRadius: 10,   // farthest particle spawn distance from pickup
      heightSpread: 5,      // vertical scatter range
      activateCount: 50,    // particles activated per fuel event
    },

    // Speed lines — streaking dots visible during fast maneuvers
    speedLines: {
      count: 36,            // sparse speed cues; wing trails carry most of the effect
      size: 2,              // screen-space pixels, not world units
      respawnDistance: 50,  // reset line if this far from ship
      zCullOffset: 40,      // reset line if this far behind ship
      spreadX: 30,          // horizontal scatter on respawn
      spreadY: 20,          // vertical scatter on respawn
      spreadZ: 10,          // depth scatter on respawn
      maxOpacity: 0.25,     // keep the flight path readable
    },

    // Ship hull glow when plasma is collected
    shipGlow: {
      intensityMultiplier: 2.0, // glow strength = remaining timer × this
    },

    // ── Sky ───────────────────────────────────────────────────────────────────


  },

  // ── Crash Sequence ─────────────────────────────────────────────────────────
  // What happens visually when the ship dies.
  crash: {
    timerDuration: 1.45,    // impact burst / crater settle before the flight report
    shakeTimerInitial: 1.0, // camera shake duration on crash
    shakeMinimum: 0.8,      // minimum shake maintained during crash
    cameraRollSpeed: 0.2,   // camera barrel-roll speed during crash
    shipFallSpeed: 0.8,     // how fast the ship drops on death
  },

  // ── Motion Effects ─────────────────────────────────────────────────────────
  // Screen shake and intensity tracking based on speed changes and maneuvers.
  motion: {
    warningShakeTimer: 0.08,     // Subtle ground proximity feedback.
    shakeThreshold: 0.4,         // motion intensity needed to trigger speed shake
    shakeStrengthMultiplier: 1.2, // Keep the aiming picture stable.
    speedBuffetAmplitude: 0.22,   // Render-only unfiltered camera tremor at high speed (bypasses chase lerp).
    speedBuffetOnsetSpeed: 155,   // internal units (~452 km/h) where high-speed aerodynamic buffet begins.
    speedBuffetRoll: 0.0055,      // Radians: subtle horizon roll tremor (~0.32°) at terminal speed.
    hullBuffetOnset: .60,         // Render-only airframe rattle starts at 60% of max (~437 km/h) and escalates hard.
    hullBuffetAmplitude: .028,    // Radians: up to ~1.6° roll rattle at terminal speed; pitch is 55% of this.
    hullBuffetOffset: 0.24,       // World units: lateral/vertical airframe shudder relative to camera frame.
    speedChangeDivisor: 5.0,     // normalizes speed delta to 0–1 range
    pitchMultiplier: 2.0,        // weight of pitch input in motion intensity
    highSpeedContribution: 0.3,  // how much raw high speed adds to intensity
  },

  // ── Timing ─────────────────────────────────────────────────────────────────
  // Frame timing and UI durations.
  timing: {
    dtClampMax: 0.033,           // max delta time per frame (caps at ~30fps)
    dtLerpFactor: 0.2,           // delta time smoothing (prevents chunk-gen jitter)
    statusMessageDuration: 2.0,  // seconds "+35 PLASMA" text stays visible
  },

  // ── Upgrades & Economy ─────────────────────────────────────────────────────
  // Calibrated progression: ~2,500 cr per solid 45s flight; 5 tiers (~1.9× geometric curve,
  // 64,500 cr total ≈ 18–25 runs to max). Diminishing % steps keep each tier's real flight-time
  // gain evenly balanced (+5–6 s cruise, +1.4–1.8 s NOS per tier).
  economy: {
    creditsPerMeter: 0.20,       // 200 cr / km survived
    pickupBaseCredits: 250,      // guaranteed floor on any plasma tower pass
    pickupPrecisionBonus: 350,   // up to +350 cr (600 cr total) for low, centered bullseye passes
  },

  upgrades: {
    costs: [0, 2500, 5000, 9500, 17500, 30000],
    efficiencyByLevel: [0, 0.10, 0.19, 0.27, 0.34, 0.40],
  },

  // ── Flight Radio ───────────────────────────────────────────────────────────
  // Active radio playlist. Switch between 'space' (3 eerie deep-space tracks)
  // and 'synthwave' (legacy 4-track synthwave set); inactive tracks are never loaded.
  radio: {
    playlist: 'space' as 'space' | 'synthwave',
  },

};

export default masterConfig;

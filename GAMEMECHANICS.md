# Game Mechanics

Deep dive into the systems and algorithms that power VOIDRUNNER. For setup and configuration, see the [README](README.md).

---

## Table of Contents

- [Terrain Generation](#terrain-generation)
  - [Chunk System](#chunk-system)
  - [Fractal Brownian Motion (FBM)](#fractal-brownian-motion-fbm)
  - [Ridged Noise (Mountains)](#ridged-noise-mountains)
  - [Power Curve Shaping](#power-curve-shaping)
  - [Biome Blending](#biome-blending)
- [Canyon Terrain](#canyon-terrain)
- [Rock Scattering](#rock-scattering)
- [Crater Generation](#crater-generation)
- [Biome System](#biome-system)
  - [Biome Sequencing](#biome-sequencing)
  - [Visual Transitions](#visual-transitions)
- [Terrain Colour](#terrain-colour)
- [Flight Physics](#flight-physics)
  - [Quaternion Rotations](#quaternion-rotations)
  - [Momentum-Based Controls](#momentum-based-controls)
  - [Speed and Energy Model](#speed-and-energy-model)
  - [Agility Scaling](#agility-scaling)
- [Plasma Recharger System](#plasma-recharger-system)
  - [Spawning Logic](#spawning-logic)
  - [Fuel Calculation](#fuel-calculation)
  - [Difficulty Ramp](#difficulty-ramp)
- [Starfield Generation](#starfield-generation)
- [Planet and Moon Generation](#planet-and-moon-generation)
- [Lighting](#lighting)
- [Night Sky](#night-sky)
- [Post-Processing and Motion Effects](#post-processing-and-motion-effects)
- [Altitude Guardrails](#altitude-guardrails)
- [Upgrade System](#upgrade-system)

---

## Terrain Generation

**Source:** [`TerrainManager.ts`](src/engine/TerrainManager.ts)

### Chunk System

The world is an infinite grid of square terrain tiles called **chunks**. Only chunks within `renderDist` of the player are loaded — the rest don't exist in memory. As the player flies forward, new chunks are created ahead and old ones behind are disposed.

```
Player at chunk (5, 3), renderDist = 3:

   ┌───┬───┬───┬───┬───┬───┬───┐
   │2,0│3,0│4,0│5,0│6,0│7,0│8,0│
   ├───┼───┼───┼───┼───┼───┼───┤
   │   │   │   │   │   │   │   │  ← 7×7 grid of loaded chunks
   ├───┼───┼───┼───┼───┼───┼───┤
   │   │   │   │ P │   │   │   │  ← P = player
   ├───┼───┼───┼───┼───┼───┼───┤
   │   │   │   │   │   │   │   │
   └───┴───┴───┴───┴───┴───┴───┘
```

Each chunk is a `PlaneGeometry` subdivided `chunkRes × chunkRes` (default 16×16 = 17×17 vertices) whose Y values are displaced by `getHeight(x, z)`. That is ~512 triangles per chunk, and with `renderDist = 3` there are 7×7 = 49 chunks loaded ≈ 25K triangles total. The low-poly resolution keeps the frame rate high while still covering a large visible area; raise `chunkRes` for smoother terrain at a triangle-count cost.

**Key config:** `terrain.chunkSize`, `terrain.chunkRes`, `terrain.renderDist`

### Fractal Brownian Motion (FBM)

Each vertex height is computed using **Fractal Brownian Motion** — a technique that layers multiple "octaves" of 2D simplex noise at increasing frequencies and decreasing amplitudes.

```
Octave 0:  freq = base,        amplitude = 1.0    (broad rolling shapes)
Octave 1:  freq = base × 2.1,   amplitude = 0.5    (medium bumps)
Octave 2:  freq = base × 4.41,  amplitude = 0.25   (fine low-poly detail)
```

The `base` frequency is the per-biome `freq` (e.g. FLAT 0.002, HILLS 0.004, MOUNTAINS 0.006). Each successive octave's frequency is multiplied by `noise.frequencyMultiplier` (2.1) and its amplitude by `noise.amplitudeDecay` (0.5). The final value is the weighted average of all octaves (divided by total amplitude), producing a natural-looking height in the range [0, 1].

More octaves = finer detail but more expensive. Flat terrain uses 2 octaves (cheap), mountains use 4 (detailed ridges).

**Key config:** `terrain.noise.amplitudeDecay`, `terrain.noise.frequencyMultiplier`

### Ridged Noise (Mountains)

For the `MOUNTAINS` terrain type, standard noise produces rounded hills — not dramatic enough. Instead, the noise is **folded** to create sharp ridgelines:

```
Standard:   n = (noise + 1) / 2           → smooth [0, 1]
Ridged:     n = 1.0 - abs(noise)          → sharp peaks where noise crosses zero
            n = n * n                      → squaring sharpens the ridges further
```

The zero-crossings of simplex noise become sharp mountain spines, and the squaring step makes them even more pronounced while flattening the valleys.

### Power Curve Shaping

After FBM sampling, a **power curve** reshapes the height distribution:

```
height = noise ^ power
```

| Terrain | Power | Effect |
|---------|-------|--------|
| FLAT | 1.0 | Linear — no change |
| HILLS | 1.5 | Slightly sharpened peaks, flattened valleys |
| MOUNTAINS | 1.6 | Sharpened ridged peaks (combined with ridged noise) |
| GORGES | 0.6 | Inverted — flattens peaks, deepens valleys into canyons |

(CANYON does not use the power curve directly — see the dedicated section below.)

A power < 1 (gorges) pushes values toward 1, making the terrain mostly high with deep gashes cut into it. A power > 1 (mountains) pushes values toward 0, making the terrain mostly low with dramatic spikes.

### Biome Blending

At any world position, two adjacent biomes are blended based on how far the player is through the current biome segment:

```
transition = (distFromSegmentStart) / segmentLength    // 0 → 1

h1          = sampleBiomeHeight(x, z, biome1.terrainType)   // full height for biome 1
h2          = sampleBiomeHeight(x, z, biome2.terrainType)   // full height for biome 2
finalHeight = lerp(h1, h2, transition) - craterDepression
```

Each biome's full surface height (`noise ^ power × amp + baseHeight`, or the canyon formula) is computed independently, then the two are lerped. So terrain smoothly morphs from one type to another — flat plains grow into rolling hills, then into jagged mountains, with no hard edges. `getHeight()` is the single source of truth used by collision, object placement, and camera clamping.

**Key config:** `terrain.params` (per-type freq, amp, power, octaves, ridged)

---

## Canyon Terrain

**Source:** [`TerrainManager.ts → sampleCanyonHeight(), getCanyonCenter(), getCanyonHalfWidth()`](src/engine/TerrainManager.ts)

The `CANYON` terrain type carves a **navigable gorge** between tall walls — distinct from `GORGES` (which only cuts random gashes). It uses a separate noise instance (`noise2DCanyon`) so the gorge shape is independent of the surface noise.

**Shape:**
1. **Centerline** — `getCanyonCenter(z)` drifts the gorge's X position using low-frequency noise (`meanderFreq`), so the canyon gently meanders along Z (max drift `meanderAmplitude`).
2. **Half-width** — `getCanyonHalfWidth(z)` varies the gorge width along Z between `minHalfWidth` and `maxHalfWidth` using a second noise band (`widthFreq`).
3. **Floor ↔ wall lerp** — at any `(x, z)`:

```
d = |x - center(z)|                      // distance from the centerline
t = smoothstep(0, halfWidth(z), d)       // 0 inside gorge → 1 at rim and beyond

floorH = floorNoise × floorAmp + baseHeight - gorgeDepth   // low, flat, navigable
wallH  = wallNoise  × wallAmp  + baseHeight                 // tall slopes
height = lerp(floorH, wallH, t)
```

The smoothstep gives a smooth floor-to-wall blend. Plasma rechargers in canyon biomes are snapped to within `±0.7 × halfWidth` of the centerline (see `GameEngine.constrainSpawnX`), forcing the player to fly *into* the gorge to refuel.

**Key config:** `terrain.canyon.*`

---

## Rock Scattering

**Source:** [`TerrainManager.ts → scatterRocks()`](src/engine/TerrainManager.ts)

Rocks only spawn on `FLAT` and `HILLS` biomes (mountains and gorges are busy enough). They're placed in **clusters** to look like natural rock formations rather than random dots.

**Algorithm:**
1. Pick 2–5 random cluster centers within the chunk
2. For each cluster, spawn 3–7 individual rocks within a scatter radius
3. Each rock is a `DodecahedronGeometry` (12-sided polyhedron) at a random scale
4. Rock color = terrain grayscale + 5–10% brightness offset + slight per-rock jitter
5. Random rotation on all axes for visual variety

The cluster approach creates natural-looking boulder fields and outcroppings instead of evenly distributed noise.

**Key config:** `terrain.rocks.*`

---

## Crater Generation

**Source:** [`TerrainManager.ts → generateCraters()`](src/engine/TerrainManager.ts)

Craters appear only on `FLAT` biomes and are generated **deterministically** — the same chunk coordinates always produce the same craters, even if the chunk is unloaded and recreated later.

**Algorithm:**
1. Hash the chunk coordinates into a seed: `seed = cx × 73856093 XOR cz × 19349663`
2. Roll the seed through a `sin`-based PRNG to decide if this chunk gets craters (30% chance)
3. If yes, generate 1–2 craters with seeded random positions, radii, and depths
4. During height queries, subtract a smooth bowl depression:

```
normalizedDist = (distToCraterCenter / craterRadius)²
falloff = (1 - normalizedDist)²
depression = craterDepth × falloff
```

The `(1 - d²)²` falloff creates a smooth bowl with a flat bottom and gentle rim — like a real impact crater. The squared distance avoids a costly `sqrt` call.

Crater depressions span chunk boundaries, so `getHeight()` checks the current chunk plus all 8 neighbors.

**Key config:** `terrain.craters.*`

---

## Biome System

### Biome Sequencing

**Source:** [`TerrainManager.ts → growBiomes(), getBiomeAtDist()`](src/engine/TerrainManager.ts)

Biomes are sequenced by the player's **radial distance from the world origin** (not by direction). The first segment is always `firstLength` (500m) for a quick early transition; every later segment is a random length in `[minLength, minLength + maxExtraLength]` (1,000–2,500m).

The biome list is stored as a **cumulative length array** that grows lazily as the player flies further:

```
biomeLengths:     [500,  1800,  2200,  1300, ...]
biomeCumulative:  [0,    500,   2300,  4500, 5800, ...]
```

To find which biome the player is in at distance `d`, a binary search on `biomeCumulative` gives O(log n) lookup.

A random **biome offset** is applied at session start so each game begins on a different biome. The offset is restricted to FLAT or HILLS types so the player never spawns inside a mountain.

The biomes cycle in order (with the offset applied), defined in `constants.ts`. Each entry carries only a `name`, `fog` colour, and `terrainType`:

| Name | Terrain Type | Fog Color |
|------|-------------|-----------|
| EMBER PEAKS | MOUNTAINS | Dark ember |
| TEAL PLATEAU | FLAT | Near-black teal |
| EMBER FLATS | FLAT | Dark ember |
| AMBER GORGES | GORGES | Dark violet |
| GLACIAL HILLS | HILLS | Cold blue-black |
| VERDANT ROLL | HILLS | Near-black green |
| TIDAL EXPANSE | HILLS | Deep teal |
| FERNWEAVE HILLS | HILLS | Dark green |
| CRIMSON CHASM | CANYON | Dark red |
| AZURE RIFT | CANYON | Dark blue |

### Visual Transitions

When the player crosses a biome boundary, three things happen:
- **Terrain colour hops** to a new shade (see [Terrain Colour](#terrain-colour) below).
- **Sun intensity hops** to a new target (see [Lighting](#lighting) below).
- **Fog colour and sun intensity smoothly interpolate** from the old biome's values to the new ones via `lerpColors` / `lerp`.

Note the **sun colour is fixed** (set once in `lightConfig.ts`) — it does *not* change per biome. Only fog colour and sun intensity animate. The transition speed is `terrain.biomes.transitionSpeed` (default 0.005 per frame ≈ 200 frames for a full blend).

---

## Terrain Colour

**Source:** [`TerrainManager.ts → shadeToColor(), hopShade()`](src/engine/TerrainManager.ts)

Terrain isn't a fixed colour per biome. At session start one **palette** is chosen (random, or forced via `color.forcePalette`) — e.g. `gray`, `mars`, `sandy`, `polar`. Each palette defines a `leftShade` (dark/cool end) and `rightShade` (light/warm end).

A position on a number line `[hop.rangeMin, hop.rangeMax]` maps onto that palette via lerp (`shadeToColor`). On every biome change the position **hops** by a random signed amount (`hopMin`–`hopMax`). If a hop would cross either boundary, the position snaps back near the midpoint (± `midSnapJitter`) so the shade never sticks at an extreme. The result is a coherent palette that drifts shade-to-shade as you travel.

When `material.heightGradient` is enabled, each chunk additionally lerps vertex colours between dark/bright variants of the current shade by per-vertex height; otherwise the whole chunk is a flat shade.

**Key config:** `terrain.color.*`, `terrain.material.heightGradient*`

---

## Flight Physics

**Source:** [`ShipController.ts`](src/engine/ShipController.ts)

### Quaternion Rotations

The ship's orientation is stored as a **quaternion**, not Euler angles. This prevents gimbal lock and allows true 360-degree free-roam flight (including inverted flight, barrel rolls, and vertical loops).

Each frame, rotations are applied **incrementally** around the ship's local axes:
```
group.rotateX(pitch)   // local X = pitch
group.rotateZ(roll)    // local Z = roll
group.rotateY(yaw)     // local Y = yaw
```

**Important:** Never use Euler angles for the ship — it will break the flight model.

### Momentum-Based Controls

Inputs don't directly set rotation — they apply **angular torque** that accelerates angular velocities. This creates a momentum-based feel where the ship takes time to start and stop rotating.

```
Per frame:
  angularVelocity.pitch += (input × pitchTorque) × dtScale
  angularVelocity.roll  += (input × rollTorque)  × dtScale
  angularVelocity.yaw   += (input × yawTorque + bankingYaw) × dtScale

  // Air resistance bleeds off rotation
  angularVelocity.pitch *= damping    // 0.88 = 12% decay per frame
  angularVelocity.roll  *= damping
  angularVelocity.yaw   *= damping

  // Apply accumulated rotation
  ship.rotateX(angularVelocity.pitch)
  ship.rotateZ(angularVelocity.roll)
  ship.rotateY(angularVelocity.yaw)
```

**Banking yaw:** When the ship rolls, it automatically induces yaw in the roll direction (`bankingYaw`). This creates coordinated turns — rolling left makes the ship turn left — without needing explicit rudder input.

**Nose dip:** A small constant downward pitch torque (`noseDip`) is applied every frame, requiring the player to actively pitch up to maintain altitude. This prevents passive "set and forget" flying.

**Key config:** `shipControls.*`

### Speed and Energy Model

Speed is driven by the ship's pitch angle relative to the horizon:

```
forward = ship's local Z axis (world space)

if forward.y < -0.1:   // DIVING
    speed += accelRate + (|forward.y| × gravityImpact)     // gravity adds speed

if forward.y > 0.1:    // CLIMBING
    speed -= decelRate + (forward.y × gravityImpact)       // gravity removes speed
    speed += throttle if W is held                          // thrust fights gravity

else:                   // LEVEL FLIGHT
    speed += (cruiseSpeed - speed) × drag                  // drag toward cruise
    speed += throttle if W is held
```

Speed is clamped between `speed.min` (stall) and `speed.max` (terminal velocity). The ship then moves forward along its local Z axis by `speed × forwardScale × dtScale`.

Gravity is also applied as a constant downward displacement (`gravity × gravityScale × dtScale`), separate from the speed system.

**Key config:** `speed.*`, `gravity`

### Agility Scaling

At high speeds, the ship becomes harder to maneuver:

```
speedFactor = 1.0 - smoothstep(currentSpeed, cruiseSpeed, maxSpeed) × agilityReduction
effectiveTorque = baseTorque × speedFactor
```

At cruise speed, `speedFactor = 1.0` (full agility). At max speed, `speedFactor = 0.5` (half agility). This makes high-speed dives dangerous — you build speed fast but can't turn well to avoid terrain.

**Key config:** `shipControls.agilityReduction`

---

## Plasma Recharger System

**Source:** [`PlasmaRecharger.ts`](src/engine/PlasmaRecharger.ts)

### Spawning Logic

The manager ensures exactly **one active recharger** exists at all times. When the current one is collected or expires (after 30 seconds), the next one spawns.

**Spawn distance** scales with fuel level — emergency spawns when fuel is low:
```
fuelT = clamp(fuelPercent / 100, 0, 1)
distance = minDistance + (maxDistance - minDistance) × fuelT

// fuel at 10%  → spawns ~275 units ahead   (minDistance 250)
// fuel at 100% → spawns ~500 units ahead   (maxDistance 500)
```

The first recharger always spawns at a fixed distance (500 units) so the player sees it immediately.

### Fuel Calculation

Fuel collected scales with proximity on two axes:

```
verticalFactor = 1.0 - (shipAltAbovePad / beamRange) × 0.8
                 → 1.0 at pad level, 0.2 at beam top

horizFactor    = 1.0 - (horizDist / collectionRadius) × 0.5
                 → 1.0 at center, 0.5 at edge

fuel = maxFuelReplenish × verticalFactor × horizFactor
       → 70 fuel at point-blank, ~7 fuel at beam top edge   (beamRange 90)
```

This rewards precise flying — skimming low over the pad gives 10× more fuel than clipping the beam edge at altitude.

### Difficulty Ramp

Each collection increments a global counter. The **angle offset** of the next spawn increases with this counter:

```
difficultyT = min(collectCount / difficultyRampCount, 1)
maxOffset = maxAngleOffset × difficultyT
angleOffset = random(-maxOffset, +maxOffset)
```

- Collect #1: spawns directly ahead (0° offset)
- Collect #10: spawns up to ±30° off course
- Collect #20+: spawns up to ±60° off course (plateau)

This forces the player to actively scan for rechargers as the game progresses.

**Key config:** `plasmaRecharger.*`

---

## Starfield Generation

**Source:** [`GameEngine.ts → createStars()`](src/engine/GameEngine.ts)

Stars are rendered as three layers of `THREE.Points` on a sphere around the camera (so they move with you and feel infinitely distant).

**Algorithm:**
1. Generate 6 random **clump focal points** on the sphere using spherical coordinates
2. For each star, 45% chance to cluster near a random focal point (organic Milky Way look), 55% chance of uniform random placement
3. Stars are distributed across three size tiers for depth perception:
   - 60% tiny (size 2.0) — distant background
   - 30% small (size 3.5) — mid-field
   - 10% large (size 5.5) — bright foreground stars
4. Stars below `horizonCutoff` (-40 Y) are culled so they don't appear below the terrain

Total star count is randomised between 500 and 2,000 per session (`minCount` + up to `maxExtraCount`).

**Key config:** `visuals.stars.*`

---

## Planet and Moon Generation

**Source:** [`GameEngine.ts → createSpaceObjects()`](src/engine/GameEngine.ts)

1–3 low-poly planets/moons are placed on the skybox using `IcosahedronGeometry` (subdivision level 1 for a faceted alien look).

Each planet gets:
- Random HSL color with high saturation (0.7) and lightness (0.7) for vibrant alien tones
- Self-illumination via `emissiveIntensity` so they glow without external light
- Slow random rotation on all three axes (each axis up to ±0.002 rad/tick)
- Distance from camera: 1,200–1,700 units
- Size: 40–140 unit radius

Like stars, the space objects group follows the camera position so they appear fixed on the horizon.

**Key config:** `visuals.spaceObjects.*`

---

## Lighting

**Source:** [`LightingManager.ts`](src/engine/LightingManager.ts), [`ModuleConfigs/lightConfig.ts`](src/engine/ModuleConfigs/lightConfig.ts)

`LightingManager` owns every scene light. The rig has up to four lights:

| Light | Type | Purpose |
|-------|------|---------|
| **Primary sun** | DirectionalLight | Main illumination + shadow casting. Colour is **fixed** (`sun.color`); intensity is driven by the random walk below. |
| **Secondary sun** | DirectionalLight | Optional warm backlight from behind for silhouette edges (`secondarySun.enabled`). |
| **Hemisphere** | HemisphereLight | Sky-to-ground ambient gradient, from the active preset. |
| **Ambient + Fill** | AmbientLight + DirectionalLight | Flat fill so shadows aren't pure black, from the active preset. |

**Lighting presets (A–F):** the hemisphere / ambient / fill lights are not hand-tuned individually — they come as a bundle. `lightConfig.activePreset` selects one mood (e.g. *F: Ember Horizon*, *B: Cold Moonlight*, *E: Teal Void*). Change a single letter to swap the entire fill/ambient/hemisphere rig.

**Sun-intensity random walk:** instead of a per-biome sun colour, only the sun's *intensity* changes between biomes — and it drifts rather than jumping to fixed values. On each biome change `hopSunIntensity()` (in `TerrainManager`) applies a small signed hop within `[intensityWalk.min, intensityWalk.max]`; crossing a boundary snaps it back near the midpoint. The value then lerps smoothly over the biome transition.

The sun casts PCF soft shadows via a `shadowMapSize`² shadow map (default 2048²); the shadow camera frustum is `shadowBounds` units around the origin.

**Fog** uses `FogExp2` (exponential falloff) — its colour transitions between biomes to match the atmosphere. `visuals.fog.density` (default 0.0009) is low enough that it only fades distant chunks.

**Key config:** `lightConfig.*` (sun, secondarySun, intensityWalk, activePreset/presets), `visuals.fog.density`

---

## Night Sky

**Source:** [`GameEngine.ts → createHorizonGlow(), createGalacticBand(), createNebulae()`](src/engine/GameEngine.ts)

Three procedural layers sit on the sky sphere (all follow the camera) to give the void an alien-atmosphere feel. Config under `visuals.nightSky.*`:

- **Horizon glow** — a large open-ended `CylinderGeometry` ring at the horizon. Vertex colours encode a quadratic falloff from the mid-band (bright) to the top/bottom edges (transparent); additive blending means black reads as fully transparent. Bleeds coloured light up from the terrain line.
- **Galactic band** — a dense strip of micro-stars in a narrow `phi` band. The band's width swells and pinches around the ring via a sum of three incommensurate sine harmonics (so it never obviously repeats), wider sections rendering brighter. The whole band is randomly tilted per session, and only appears with probability `galacticBand.spawnChance`.
- **Nebulae** — soft cloud patches, each a `PlaneGeometry` textured with a canvas-baked radial gradient, placed by azimuth/elevation on the sky sphere and oriented to face the centre. Additive blending lets overlaps brighten seamlessly.

**Key config:** `visuals.nightSky.horizonGlow`, `visuals.nightSky.galacticBand`, `visuals.nightSky.nebulae`

---

## Post-Processing and Motion Effects

### Bloom

An `UnrealBloomPass` adds glow to bright surfaces (engine exhaust, plasma beams, stars). Bloom strength increases with speed:

```
bloomStrength = baseStrength + speedRatio × speedBoost
              = 0.8 at idle → 1.4 at max speed
```

### Speed Lines

100 point particles streak past the camera during high-speed maneuvers. Their opacity scales with `motionIntensity` — a 0–1 value computed from:

```
motionIntensity = speedChangeDelta + pitchInput × 2.0 + highSpeedFactor × 0.3
```

Rapid speed changes (diving/pulling up) and high-speed flight both contribute. Lines respawn in front of the ship when they fall behind.

### Screen Shake

Camera shake triggers from:
- **Terrain proximity** ("PULL UP" warning) — constant mild shake
- **High-speed maneuvers** — shake proportional to motion intensity, only above a speed threshold
- **Crash** — intense shake during the death sequence

Shake is applied as random displacement on the camera's ideal position before lerping.

### Ship Glow

When plasma is collected, all ship meshes get a temporary cyan emissive glow that fades over 1.2 seconds:
```
emissiveIntensity = glowTimer × intensityMultiplier
```

**Key config:** `visuals.bloom.*`, `visuals.speedLines.*`, `motion.*`, `crash.*`

---

## Altitude Guardrails

The game enforces altitude limits through escalating penalties:

| Altitude | Effect |
|----------|--------|
| Below `groundWarningOffset` (15m above terrain) | "PULL UP!" warning + screen shake |
| Below `collisionOffset` (1m above terrain) | Instant crash |
| Above `warningThreshold` (150m) | "HIGH ALTITUDE" warning + 3× plasma drain (`highAltMultiplier`) |
| Above `criticalThreshold` (200m) | "PULL BACK IMMEDIATELY!" + 10× drain (`criticalAltMultiplier`) + 3-second death timer |

This creates a vertical "corridor" — fly too low and you crash, fly too high and your fuel evaporates. The sweet spot is 15–150m altitude.

**Key config:** `altitude.*`, `fuel.highAltMultiplier`, `fuel.criticalAltMultiplier`

---

## Upgrade System

**Source:** [`App.tsx`](src/App.tsx), [`PersistenceService.ts`](src/engine/PersistenceService.ts)

Points earned during gameplay are saved as persistent credits (localStorage). Players spend credits in the Hangar shop on two upgrade tracks:

| Upgrade | Effect per Level | Max Level |
|---------|-----------------|-----------|
| **Plasma Efficiency** | -10% fuel drain rate | 5 (= 50% total reduction) |
| **Hull Reinforcement** | +20 max HP | 5 (= 200 HP total) |

Upgrade costs escalate: 0 → 5K → 15K → 30K → 60K → 100K credits.

Players can also swap between 5 ship colour palettes (free, cosmetic only).

> **Note:** Hull Reinforcement raises `maxHealth`, but the hull/health system is **not yet wired** — `GameEngine.health` is never reduced, so the HUD hull bar is currently hidden. The upgrade still applies; it just has no visible effect until a hull-damage feature lands (see `TODO.md`).

**Key config:** `upgrades.costs`, `health.upgradeBonus`, `fuel.upgradeEfficiency`

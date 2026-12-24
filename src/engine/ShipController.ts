import * as THREE from 'three';
import { CONFIG } from './constants';
import { Upgrades } from './PersistenceService';
import { ShipModel } from './ShipModel';
import { BoostSound } from './BoostSound';
import { NosCapacitor, NosSnapshot } from './NosCapacitor';

export class ShipController {
  public group: THREE.Group;
  public currentSpeed: number = CONFIG.speed.cruise;
  private shipModel: ShipModel;
  private keys: Record<string, boolean> = {};
  private boostSound = new BoostSound();
  public readonly nos = new NosCapacitor(CONFIG.nos);
  private inputLocked = false;
  private invertWSPitch: boolean;

  // Motion tracking for effects
  private lastSpeed: number = CONFIG.speed.cruise;
  private lastPitch: number = 0;
  private thrusterLeft: number = CONFIG.shipGlow.idleBase;
  private thrusterRight: number = CONFIG.shipGlow.idleBase;
  public motionIntensity: number = 0;
  public isThrusting = false;

  // Angular velocities for momentum-based flight (rotation per frame)
  private angularVelocity = {
    pitch: 0,
    roll: 0,
    yaw: 0
  };

  // Cached per-frame vector — allocated once, mutated each update() to avoid GC pressure
  private _forward = new THREE.Vector3();
  private _right = new THREE.Vector3();

  constructor(upgrades: Upgrades, invertWSPitch = false) {
    this.shipModel = new ShipModel(upgrades.skin, upgrades.accentColor);
    this.group = this.shipModel.group;
    this.invertWSPitch = invertWSPitch;
    this.setupInputs();
  }

  public setInvertWSPitch(enabled: boolean): void {
    this.invertWSPitch = Boolean(enabled);
  }

  public getInvertWSPitch(): boolean {
    return this.invertWSPitch;
  }

  // Bound listener references — kept so they can be removed in dispose()
  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (this.inputLocked) return;
    const key = e.key.toLowerCase();
    if (key === 'shift' && !e.repeat && !this.keys.shift && !this.nos.overheated && this.nos.charge > 0) {
      this.boostSound.start();
    }
    this.keys[key] = true;
  };
  private onKeyUp = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    if (key === 'shift' && (this.isThrusting || this.keys.shift)) this.boostSound.stop();
    this.keys[key] = false;
  };
  public setInputLocked(locked: boolean) {
    this.inputLocked = locked;
    if (locked) this.resetInputs();
  }
  public resetInputs = () => {
    if (this.isThrusting || this.keys.shift) this.boostSound.stop();
    this.keys = {};
    this.isThrusting = false;
  };
  public getNosSnapshot(): NosSnapshot {
    return this.nos.snapshot();
  }

  private setupInputs() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.resetInputs);
  }

  /** Remove input listeners and free the ship mesh's GPU resources. */
  public dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.resetInputs);
    this.boostSound.dispose();
    this.shipModel.dispose();
  }

  public update(dtScale: number = 1) {
    const { speed, shipControls, shipGlow } = CONFIG;
    const { gravity } = speed;

    // Pitch: default W (pull up) = -1, S (push down) = 1. When inverted, only W/S swap; ArrowUp/ArrowDown stay fixed.
    const pIn = this.keys.w ? (this.invertWSPitch ? 1 : -1)
      : this.keys.s ? (this.invertWSPitch ? -1 : 1)
      : this.keys.arrowup ? -1
      : this.keys.arrowdown ? 1
      : 0;

    // Roll: A (roll left) = -1, D (roll right) = 1
    const rIn = (this.keys.a || this.keys.arrowleft) ? -1 : (this.keys.d || this.keys.arrowright) ? 1 : 0;
    // Rudder (Yaw): Q (yaw left) = 1, E (yaw right) = -1
    const yIn = (this.keys.q) ? 1 : (this.keys.e) ? -1 : 0;

    // Shared thruster effects — idle pulse keeps engines running; Shift boosts via tactical NOS capacitor.
    // Yaw input dims one thruster and brightens the opposite (differential thrust).
    const rawBoostRequest = !!(this.keys.shift || (shipControls.legacyPitchBoost && pIn < 0));
    const wasThrusting = this.isThrusting;
    const isThrusting = this.nos.update(dtScale / 60, rawBoostRequest && !this.inputLocked);
    this.isThrusting = isThrusting;
    if (isThrusting && !wasThrusting) this.boostSound.start();
    else if (!isThrusting && wasThrusting) this.boostSound.stop();
    const idleGlow = shipGlow.idleBase + Math.sin(Date.now() * shipGlow.idleFrequency) * shipGlow.idleAmplitude;
    const baseGlow  = isThrusting ? shipGlow.thrustTarget : idleGlow;
    const lerpRate = 1 - Math.pow(1 - (isThrusting ? shipGlow.thrustLerp : shipGlow.fadeLerp), dtScale);
    const braking = !!this.keys[' '];
    this.shipModel.setControlSurfaces(pIn, rIn, dtScale, braking, yIn);

    // yIn > 0 (Q = yaw left)  → right thruster brightens, left dims
    // yIn < 0 (E = yaw right) → left thruster brightens, right dims
    const leftTarget  = THREE.MathUtils.clamp(baseGlow + yIn * shipGlow.yawGlowDelta, 0, shipGlow.thrustTarget);
    const rightTarget = THREE.MathUtils.clamp(baseGlow - yIn * shipGlow.yawGlowDelta, 0, shipGlow.thrustTarget);

    // Track unscaled logical thrust separately so display emissive scaling can never feed back.
    this.thrusterLeft  = THREE.MathUtils.lerp(this.thrusterLeft,  leftTarget,  lerpRate);
    this.thrusterRight = THREE.MathUtils.lerp(this.thrusterRight, rightTarget, lerpRate);
    this.shipModel.setThrusterGlow(this.thrusterLeft, this.thrusterRight, isThrusting);

    // Speed Logic
    const forward = this._forward.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    const isClimbing = forward.y > 0.1;
    const isDiving = forward.y < -0.1;

    // "W" also adds thrust
    const throttle = isThrusting ? speed.accelRate * speed.throttleMultiplier : 0;

    if (isDiving) {
        this.currentSpeed += (speed.accelRate + throttle + (Math.abs(forward.y) * speed.gravityImpact)) * dtScale;
    } else if (isClimbing) {
        this.currentSpeed -= ((speed.decelRate + (forward.y * speed.gravityImpact)) - throttle) * dtScale;
    } else {
        // Friction / drag towards cruise speed
        this.currentSpeed += (speed.cruise - this.currentSpeed) * speed.drag * dtScale;
        this.currentSpeed += throttle * dtScale;
    }

    if (this.keys[' ']) this.currentSpeed += (speed.min - this.currentSpeed) * (1 - Math.pow(1 - shipControls.airbrakeDrag, dtScale));
    this.currentSpeed = THREE.MathUtils.clamp(this.currentSpeed, speed.min, speed.max);

    // Agility Logic: Harder to turn at extreme high speeds
    const speedFactor = 1.0 - THREE.MathUtils.smoothstep(this.currentSpeed, speed.cruise, speed.max) * shipControls.agilityReduction;

    // Control authority - how much torque each input applies
    const pitchTorque = shipControls.pitchTorque * speedFactor;
    const rollTorque = shipControls.rollTorque * speedFactor;
    const yawTorque = shipControls.yawTorque * speedFactor;
    const bankingYawInfluence = shipControls.bankingYaw * speedFactor;

    // Natural nose dip (suppressed during locked orbital-drop glide so ship stays level)
    const noseDipTorque = this.inputLocked ? 0 : shipControls.noseDip * speedFactor;

    // Apply control inputs as torque → accelerate angular velocities
    this.angularVelocity.pitch += (pIn * pitchTorque + noseDipTorque) * dtScale;
    this.angularVelocity.roll += rIn * rollTorque * dtScale;

    // Yaw from rudder input + induced yaw from banking
    // World-space bank produces a sustained turn, even once roll input stops.
    const inducedYaw = -this._right.set(1, 0, 0).applyQuaternion(this.group.quaternion).y * bankingYawInfluence;
    this.angularVelocity.yaw += (yIn * yawTorque + inducedYaw) * dtScale;

    // Apply damping - air resistance slows rotations
    const damping = Math.pow(shipControls.damping, dtScale);
    this.angularVelocity.pitch *= damping;
    this.angularVelocity.roll *= damping;
    this.angularVelocity.yaw *= damping;

    // Apply angular velocities to actual ship rotation
    this.group.rotateX(this.angularVelocity.pitch * dtScale);
    this.group.rotateZ(this.angularVelocity.roll * dtScale);
    this.group.rotateY(this.angularVelocity.yaw * dtScale);

    // Constant forward movement in local forward direction
    forward.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    this.group.position.add(forward.multiplyScalar(this.currentSpeed * shipControls.forwardScale * dtScale));

    // Reduced gravity for better flight feel (held level during locked cloud-break glide)
    if (!this.inputLocked) {
      this.group.position.y -= gravity * shipControls.gravityScale * dtScale;
    }

    // Track motion changes for visual effects (only positive acceleration adds surge — never braking!)
    const speedDelta = this.currentSpeed - this.lastSpeed;
    const pitchDelta = Math.abs(pIn - this.lastPitch);
    this.lastSpeed = this.currentSpeed;
    this.lastPitch = pIn;

    // Speed-driven motion intensity (0..1): calm at stall/brake, gentle airflow at cruise, intense under NOS.
    const speedNorm = THREE.MathUtils.clamp((this.currentSpeed - speed.min) / (speed.max - speed.min), 0, 1);
    const accelIntensity = Math.max(0, speedDelta) / CONFIG.motion.speedChangeDivisor;
    const pitchIntensity = pitchDelta * CONFIG.motion.pitchMultiplier * speedNorm;
    const highSpeedFactor = THREE.MathUtils.clamp((this.currentSpeed - speed.cruise) / (speed.max - speed.cruise), 0, 1);
    this.boostSound.update(highSpeedFactor);

    this.motionIntensity = THREE.MathUtils.clamp(
      (speedNorm * 0.28) + (highSpeedFactor * 0.62) + accelIntensity + pitchIntensity,
      0,
      1
    );
  }
}

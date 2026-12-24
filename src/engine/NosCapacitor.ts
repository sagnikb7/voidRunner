export interface NosConfig {
  /** Max continuous NOS burn duration from full (seconds). */
  maxDurationSeconds: number;
  /** Full recharge time from empty to 100% (seconds). Partial burns scale proportionally. */
  fullCooldownSeconds: number;
  /** Charge fraction required to unlock after overheating to 0%. */
  overheatUnlockFraction: number;
}

export interface NosSnapshot {
  /** Remaining NOS capacitor charge in [0, 1]. */
  charge: number;
  /** True while NOS is actively boosting the craft. */
  active: boolean;
  /** True while locked out after draining to 0% until cooled past unlock threshold. */
  overheated: boolean;
  /** Estimated seconds until fully recharged (0 when full). */
  cooldownSeconds: number;
}

/**
 * Pure tactical NOS capacitor controller.
 * Keeps burn & cooldown strictly proportional (e.g. 3.5 s max burn → 10 s full recharge;
 * 1.75 s burn → 5 s recharge) and locks briefly on full exhaustion to reward throttle discipline.
 */
export class NosCapacitor {
  public charge = 1;
  public active = false;
  public overheated = false;
  private readonly drainPerSecond: number;
  private readonly rechargePerSecond: number;
  private readonly unlockFraction: number;
  private readonly fullCooldownSeconds: number;

  constructor(cfg: NosConfig) {
    this.drainPerSecond = 1 / Math.max(0.1, cfg.maxDurationSeconds);
    this.fullCooldownSeconds = Math.max(0.1, cfg.fullCooldownSeconds);
    this.rechargePerSecond = 1 / this.fullCooldownSeconds;
    this.unlockFraction = Math.max(0.05, Math.min(0.95, cfg.overheatUnlockFraction));
  }

  public update(dt: number, requested: boolean): boolean {
    const safeDt = Math.max(0, dt);
    if (requested && !this.overheated && this.charge > 0) {
      this.active = true;
      this.charge = Math.max(0, this.charge - this.drainPerSecond * safeDt);
      if (this.charge <= 0) {
        this.charge = 0;
        this.active = false;
        this.overheated = true;
      }
      return this.active;
    }

    this.active = false;
    if (this.charge < 1) {
      this.charge = Math.min(1, this.charge + this.rechargePerSecond * safeDt);
    }
    if (this.overheated && this.charge >= this.unlockFraction) {
      this.overheated = false;
    }
    return false;
  }

  public snapshot(): NosSnapshot {
    return {
      charge: this.charge,
      active: this.active,
      overheated: this.overheated,
      cooldownSeconds: this.charge >= 1 ? 0 : (1 - this.charge) * this.fullCooldownSeconds,
    };
  }

  public reset() {
    this.charge = 1;
    this.active = false;
    this.overheated = false;
  }
}

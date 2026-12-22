export type SandboxStepId = 'pitch' | 'bank' | 'rudder' | 'brake' | 'nos';

export interface SandboxStepSpec {
  id: SandboxStepId;
  title: string;
  keys: string[];
  hint: string;
  holdSeconds: number;
}

export interface SandboxInputSnapshot {
  pitch: boolean;
  bank: boolean;
  rudder: boolean;
  brake: boolean;
  nos: boolean;
}

export interface SandboxTutorialState {
  stepIndex: number;
  totalSteps: number;
  currentStep: SandboxStepSpec | null;
  progress: number;
  justVerified: boolean;
  completed: boolean;
}

export const SANDBOX_STEPS: readonly SandboxStepSpec[] = [
  {
    id: 'pitch',
    title: 'Pitch',
    keys: ['W', 'S'],
    hint: 'Pull the nose up or push down. Climbing slows you; diving builds speed.',
    holdSeconds: 0.55,
  },
  {
    id: 'bank',
    title: 'Bank & turn',
    keys: ['A', 'D'],
    hint: 'Roll the wings left or right. A held bank carves a steady turn.',
    holdSeconds: 0.65,
  },
  {
    id: 'rudder',
    title: 'Rudder trim',
    keys: ['Q', 'E'],
    hint: 'Yaw left or right to line up cleanly with distant plasma towers.',
    holdSeconds: 0.55,
  },
  {
    id: 'brake',
    title: 'Airbrake',
    keys: ['Space'],
    hint: 'Bleed airspeed when threading tight ridges or steep descents.',
    holdSeconds: 0.55,
  },
  {
    id: 'nos',
    title: 'NOS afterburner',
    keys: ['Shift'],
    hint: 'Ignite full twin-nozzle boost. On planets, NOS burns plasma 3.4× faster.',
    holdSeconds: 0.85,
  },
];

const VERIFY_PAUSE_SECONDS = 0.65;

/**
 * Pure step-by-step orientation tracker for the orbital flight sandbox.
 * Advances one control axis at a time with live hold-progress feedback.
 */
export class SandboxTutorial {
  private stepIndex = 0;
  private holdElapsed = 0;
  private verifyCooldown = 0;

  public update(dt: number, input: SandboxInputSnapshot): SandboxTutorialState {
    if (this.stepIndex >= SANDBOX_STEPS.length) {
      return this.snapshot();
    }

    if (this.verifyCooldown > 0) {
      this.verifyCooldown = Math.max(0, this.verifyCooldown - dt);
      if (this.verifyCooldown === 0) {
        this.stepIndex++;
        this.holdElapsed = 0;
      }
      return this.snapshot();
    }

    const step = SANDBOX_STEPS[this.stepIndex];
    const active = input[step.id];
    if (active) {
      this.holdElapsed = Math.min(step.holdSeconds, this.holdElapsed + dt);
      if (this.holdElapsed >= step.holdSeconds) {
        this.verifyCooldown = VERIFY_PAUSE_SECONDS;
      }
    }

    return this.snapshot();
  }

  public snapshot(): SandboxTutorialState {
    const completed = this.stepIndex >= SANDBOX_STEPS.length;
    const currentStep = completed ? null : SANDBOX_STEPS[this.stepIndex];
    const progress = completed
      ? 1
      : this.verifyCooldown > 0
        ? 1
        : Math.min(1, this.holdElapsed / currentStep!.holdSeconds);

    return {
      stepIndex: this.stepIndex,
      totalSteps: SANDBOX_STEPS.length,
      currentStep,
      progress,
      justVerified: !completed && this.verifyCooldown > 0,
      completed,
    };
  }
}

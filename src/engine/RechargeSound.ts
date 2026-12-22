/**
 * Procedural Web Audio plasma recharge confirmation cue.
 *
 * Plays when the spacecraft flies through a plasma beam and glows:
 * 1. Rising plasma absorption sweep (capacitor charge-up as the ship crosses the beam).
 * 2. Crisp ascending harmonic chime (D5 → A5 → D6 shimmer) that cuts cleanly above radio & NOS.
 * 3. Soft warm sub-pulse for tactile confirmation.
 *
 * Precision (normalized 0..1 from fuel gained) subtly brightens the upper harmonic shimmer.
 */
export class RechargeSound {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private disposed = false;

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0.34;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.masterGain = master;
    return ctx;
  }

  /** Trigger the recharge confirmation cue. `quality` in [0, 1] reflects pass precision. */
  public play(quality = 0.7) {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    const master = this.masterGain;
    if (!ctx || !master) return;

    const q = quality < 0 ? 0 : quality > 1 ? 1 : quality;
    const now = ctx.currentTime;

    // 1. Rising plasma absorption sweep (260 Hz → 587 Hz)
    const sweepOsc = ctx.createOscillator();
    sweepOsc.type = 'triangle';
    sweepOsc.frequency.setValueAtTime(260, now);
    sweepOsc.frequency.exponentialRampToValueAtTime(587.33, now + 0.24);

    const sweepFilter = ctx.createBiquadFilter();
    sweepFilter.type = 'bandpass';
    sweepFilter.Q.value = 2.2;
    sweepFilter.frequency.setValueAtTime(520, now);
    sweepFilter.frequency.exponentialRampToValueAtTime(2200, now + 0.24);

    const sweepGain = ctx.createGain();
    sweepGain.gain.setValueAtTime(0.0001, now);
    sweepGain.gain.linearRampToValueAtTime(0.28, now + 0.03);
    sweepGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    sweepOsc.connect(sweepFilter);
    sweepFilter.connect(sweepGain);
    sweepGain.connect(master);
    sweepOsc.start(now);
    sweepOsc.stop(now + 0.34);
    sweepOsc.onended = () => {
      sweepOsc.disconnect();
      sweepFilter.disconnect();
      sweepGain.disconnect();
    };

    // 2. Ascending crystalline confirmation chime (D5 → A5 → D6 shimmer)
    const notes: { freq: number; delay: number; duration: number; gain: number }[] = [
      { freq: 587.33, delay: 0.03, duration: 0.42, gain: 0.24 },
      { freq: 880.0,  delay: 0.11, duration: 0.50, gain: 0.22 },
      { freq: 1174.66, delay: 0.18, duration: 0.58, gain: 0.11 + q * 0.11 },
    ];

    for (const note of notes) {
      const t0 = now + note.delay;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, t0);

      const shimmer = ctx.createOscillator();
      shimmer.type = 'triangle';
      shimmer.detune.value = 5;
      shimmer.frequency.setValueAtTime(note.freq, t0);

      const shimmerGain = ctx.createGain();
      shimmerGain.gain.value = 0.28;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(note.gain, t0 + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + note.duration);

      osc.connect(env);
      shimmer.connect(shimmerGain);
      shimmerGain.connect(env);
      env.connect(master);

      osc.start(t0);
      shimmer.start(t0);
      osc.stop(t0 + note.duration + 0.02);
      shimmer.stop(t0 + note.duration + 0.02);
      osc.onended = () => {
        osc.disconnect();
        shimmer.disconnect();
        shimmerGain.disconnect();
        env.disconnect();
      };
    }

    // 3. Soft warm sub-pulse confirmation (D3)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(146.83, now);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.18, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    subOsc.connect(subGain);
    subGain.connect(master);
    subOsc.start(now);
    subOsc.stop(now + 0.26);
    subOsc.onended = () => {
      subOsc.disconnect();
      subGain.disconnect();
    };
  }

  public dispose() {
    this.disposed = true;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
  }
}

/**
 * Procedural Web Audio NOS / Nitrous Afterburner synthesizer.
 *
 * Zero-latency, cross-browser (including Safari without OGG/Vorbis) multi-layer cue:
 * 1. Ignition: punchy sub-bass kick, pressurized nitrous injection whoosh, and plasma snap.
 * 2. Sustained burn: stereo pink/brown afterburner roar with organic LFO turbulence,
 *    pressurized nitrous air-rush hiss, warm turbine spool harmonics, and sub-bass floor,
 *    all dynamically modulated by current ship speed.
 * 3. Release: smooth filter & turbine spool-down layered with a pressurized blowoff purge.
 */

interface ActiveBurn {
  envelope: GainNode;
  roarFilter: BiquadFilterNode;
  hissFilter: BiquadFilterNode;
  turbinePrimary: OscillatorNode;
  turbineHarmonic: OscillatorNode;
  subOsc: OscillatorNode;
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  startedAt: number;
}

const NOISE_DURATION_SECONDS = 4;
const MASTER_GAIN = 0.42;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Soft tanh saturation curve that adds analog warmth and punch to the roar and sub-thump. */
function createSaturationCurve(drive = 1.8, samples = 2048): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

/** Generate a seamless stereo white noise buffer with crossfaded edges for click-free looping. */
function createWhiteNoiseBuffer(ctx: AudioContext, durationSeconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  const fadeSamples = Math.min(Math.floor(ctx.sampleRate * 0.05), Math.floor(length / 4));

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    // Crossfade end into start so loop wrap never clicks.
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIndex = length - fadeSamples + i;
      data[tailIndex] = data[tailIndex] * (1 - t) + data[i] * t;
    }
  }
  return buffer;
}

/**
 * Generate a seamless stereo pink/brown-tilted noise buffer for deep rocket/jet roar.
 * Uses Paul Kellet's pink filter blended with a gentle leaky integrator for low-end body.
 */
function createRoarNoiseBuffer(ctx: AudioContext, durationSeconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  const fadeSamples = Math.min(Math.floor(ctx.sampleRate * 0.08), Math.floor(length / 4));

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    let brown = 0;
    let peak = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;

      brown = (brown + white * 0.04) * 0.985;
      const sample = pink * 0.72 + brown * 0.65;
      data[i] = sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }

    const scale = peak > 0 ? 0.88 / peak : 1;
    for (let i = 0; i < length; i++) {
      data[i] *= scale;
    }

    // Crossfade end into start for seamless looping.
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIndex = length - fadeSamples + i;
      data[tailIndex] = data[tailIndex] * (1 - t) + data[i] * t;
    }
  }
  return buffer;
}

export class BoostSound {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private saturator: WaveShaperNode | null = null;
  private whiteNoise: AudioBuffer | null = null;
  private roarNoise: AudioBuffer | null = null;
  private burn: ActiveBurn | null = null;
  private active = false;
  private disposed = false;
  private speedRatio = 0;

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

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.12;

    const master = ctx.createGain();
    master.gain.value = MASTER_GAIN;

    const saturator = ctx.createWaveShaper();
    saturator.curve = createSaturationCurve(1.8);
    saturator.oversample = '2x';

    compressor.connect(master);
    master.connect(ctx.destination);
    saturator.connect(compressor);

    this.ctx = ctx;
    this.compressor = compressor;
    this.masterGain = master;
    this.saturator = saturator;
    this.whiteNoise = createWhiteNoiseBuffer(ctx, NOISE_DURATION_SECONDS);
    this.roarNoise = createRoarNoiseBuffer(ctx, NOISE_DURATION_SECONDS);
    return ctx;
  }

  /** Play the one-shot NOS ignition punch, pressurized valve whoosh, and plasma snap. */
  private triggerIgnition(ctx: AudioContext) {
    const bus = this.compressor;
    const sat = this.saturator;
    const white = this.whiteNoise;
    if (!bus || !sat || !white) return;

    const now = ctx.currentTime;

    // 1. Sub-bass ignition kick (physical thrust punch)
    const kickOsc = ctx.createOscillator();
    kickOsc.type = 'sine';
    kickOsc.frequency.setValueAtTime(145, now);
    kickOsc.frequency.exponentialRampToValueAtTime(46, now + 0.22);

    const kickGain = ctx.createGain();
    kickGain.gain.setValueAtTime(0.0001, now);
    kickGain.gain.linearRampToValueAtTime(0.55, now + 0.008);
    kickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    kickOsc.connect(kickGain);
    kickGain.connect(sat);
    kickOsc.start(now);
    kickOsc.stop(now + 0.30);
    kickOsc.onended = () => {
      kickOsc.disconnect();
      kickGain.disconnect();
    };

    // 2. Pressurized NOS valve injection whoosh (PSSH-WHOOOSH)
    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = white;
    whooshSrc.loop = true;

    const whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = 'bandpass';
    whooshFilter.Q.value = 2.6;
    whooshFilter.frequency.setValueAtTime(650, now);
    whooshFilter.frequency.exponentialRampToValueAtTime(4600, now + 0.14);
    whooshFilter.frequency.exponentialRampToValueAtTime(2100, now + 0.38);

    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.0001, now);
    whooshGain.gain.linearRampToValueAtTime(0.42, now + 0.025);
    whooshGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.40);

    whooshSrc.connect(whooshFilter);
    whooshFilter.connect(whooshGain);
    whooshGain.connect(bus);
    whooshSrc.start(now, Math.random() * (NOISE_DURATION_SECONDS - 0.5));
    whooshSrc.stop(now + 0.42);
    whooshSrc.onended = () => {
      whooshSrc.disconnect();
      whooshFilter.disconnect();
      whooshGain.disconnect();
    };

    // 3. Crisp ignition snap transient
    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = white;
    snapSrc.loop = true;

    const snapFilter = ctx.createBiquadFilter();
    snapFilter.type = 'highpass';
    snapFilter.frequency.value = 1800;

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.22, now);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

    snapSrc.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(bus);
    snapSrc.start(now, Math.random() * (NOISE_DURATION_SECONDS - 0.2));
    snapSrc.stop(now + 0.075);
    snapSrc.onended = () => {
      snapSrc.disconnect();
      snapFilter.disconnect();
      snapGain.disconnect();
    };
  }

  /** Start the continuous multi-layered afterburner burn. */
  private beginBurn(ctx: AudioContext) {
    const bus = this.compressor;
    const sat = this.saturator;
    const white = this.whiteNoise;
    const roar = this.roarNoise;
    if (!bus || !sat || !white || !roar) return;

    // Fade out any previous burn gracefully before starting a fresh one.
    this.releaseBurn(0.04, false);

    const now = ctx.currentTime;
    const speed = this.speedRatio;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];

    // Shared envelope for clean fade-in and spool-down fade-out
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(1.0, now + 0.11);
    envelope.connect(bus);
    nodes.push(envelope);

    // Saturated sub-bus for roar + sub-bass warmth
    const burnSat = ctx.createWaveShaper();
    burnSat.curve = sat.curve;
    burnSat.oversample = '2x';
    burnSat.connect(envelope);
    nodes.push(burnSat);

    // --- Layer A: Deep Afterburner Roar with dual-LFO turbulence ---
    const roarSrc = ctx.createBufferSource();
    roarSrc.buffer = roar;
    roarSrc.loop = true;

    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.Q.value = 1.4;
    roarFilter.frequency.setValueAtTime(220, now);
    roarFilter.frequency.exponentialRampToValueAtTime(520 + speed * 240, now + 0.28);

    const roarPeak = ctx.createBiquadFilter();
    roarPeak.type = 'peaking';
    roarPeak.frequency.value = 180;
    roarPeak.Q.value = 1.1;
    roarPeak.gain.value = 5;

    const roarGain = ctx.createGain();
    roarGain.gain.value = 0.46;

    // Incommensurate LFOs keep the jet turbulence organic and non-repetitive
    const filterLfo = ctx.createOscillator();
    filterLfo.type = 'sine';
    filterLfo.frequency.value = 6.7;
    const filterLfoDepth = ctx.createGain();
    filterLfoDepth.gain.value = 65;
    filterLfo.connect(filterLfoDepth);
    filterLfoDepth.connect(roarFilter.frequency);

    const ampLfo = ctx.createOscillator();
    ampLfo.type = 'sine';
    ampLfo.frequency.value = 11.3;
    const ampLfoDepth = ctx.createGain();
    ampLfoDepth.gain.value = 0.04;
    ampLfo.connect(ampLfoDepth);
    ampLfoDepth.connect(roarGain.gain);

    roarSrc.connect(roarFilter);
    roarFilter.connect(roarPeak);
    roarPeak.connect(roarGain);
    roarGain.connect(burnSat);

    roarSrc.start(now, Math.random() * (NOISE_DURATION_SECONDS - 0.5));
    filterLfo.start(now);
    ampLfo.start(now);
    sources.push(roarSrc, filterLfo, ampLfo);
    nodes.push(roarSrc, roarFilter, roarPeak, roarGain, filterLfo, filterLfoDepth, ampLfo, ampLfoDepth);

    // --- Layer B: Pressurized Nitrous Stream (High Air-Rush Hiss) ---
    const hissSrc = ctx.createBufferSource();
    hissSrc.buffer = white;
    hissSrc.loop = true;

    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'bandpass';
    hissFilter.Q.value = 1.3;
    hissFilter.frequency.setValueAtTime(1600, now);
    hissFilter.frequency.exponentialRampToValueAtTime(3200 + speed * 1200, now + 0.25);

    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.16;

    hissSrc.connect(hissFilter);
    hissFilter.connect(hissGain);
    hissGain.connect(envelope);
    hissSrc.start(now, Math.random() * (NOISE_DURATION_SECONDS - 0.5));
    sources.push(hissSrc);
    nodes.push(hissSrc, hissFilter, hissGain);

    // --- Layer C: Sleek Turbine / Plasma Spool Whine ---
    const turbinePrimary = ctx.createOscillator();
    turbinePrimary.type = 'sawtooth';
    turbinePrimary.frequency.setValueAtTime(135, now);
    turbinePrimary.frequency.exponentialRampToValueAtTime(295 + speed * 85, now + 0.42);

    const turbineHarmonic = ctx.createOscillator();
    turbineHarmonic.type = 'triangle';
    turbineHarmonic.detune.value = 4;
    turbineHarmonic.frequency.setValueAtTime(202, now);
    turbineHarmonic.frequency.exponentialRampToValueAtTime(445 + speed * 125, now + 0.42);

    const turbineFilter = ctx.createBiquadFilter();
    turbineFilter.type = 'lowpass';
    turbineFilter.frequency.value = 950;
    turbineFilter.Q.value = 2.0;

    const primaryGain = ctx.createGain();
    primaryGain.gain.value = 0.085;
    const harmonicGain = ctx.createGain();
    harmonicGain.gain.value = 0.045;

    turbinePrimary.connect(primaryGain);
    turbineHarmonic.connect(harmonicGain);
    primaryGain.connect(turbineFilter);
    harmonicGain.connect(turbineFilter);
    turbineFilter.connect(envelope);

    turbinePrimary.start(now);
    turbineHarmonic.start(now);
    sources.push(turbinePrimary, turbineHarmonic);
    nodes.push(turbinePrimary, turbineHarmonic, primaryGain, harmonicGain, turbineFilter);

    // --- Layer D: Sub-Bass Thrust Floor ---
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(52, now);
    subOsc.frequency.exponentialRampToValueAtTime(68 + speed * 14, now + 0.30);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.22;

    subOsc.connect(subGain);
    subGain.connect(burnSat);
    subOsc.start(now);
    sources.push(subOsc);
    nodes.push(subOsc, subGain);

    this.burn = {
      envelope,
      roarFilter,
      hissFilter,
      turbinePrimary,
      turbineHarmonic,
      subOsc,
      sources,
      nodes,
      startedAt: now,
    };
  }

  /** Play the NOS blowoff valve / pressure purge when releasing Shift. */
  private triggerBlowoff(ctx: AudioContext, holdSeconds: number) {
    const bus = this.compressor;
    const white = this.whiteNoise;
    if (!bus || !white) return;

    const now = ctx.currentTime;
    const intensity = 0.45 + 0.55 * clamp01(holdSeconds / 0.25);

    const purgeSrc = ctx.createBufferSource();
    purgeSrc.buffer = white;
    purgeSrc.loop = true;

    const purgeFilter = ctx.createBiquadFilter();
    purgeFilter.type = 'bandpass';
    purgeFilter.Q.value = 3.2;
    purgeFilter.frequency.setValueAtTime(4200, now);
    purgeFilter.frequency.exponentialRampToValueAtTime(1100, now + 0.19);

    const purgeGain = ctx.createGain();
    purgeGain.gain.setValueAtTime(0.0001, now);
    purgeGain.gain.linearRampToValueAtTime(0.20 * intensity, now + 0.012);
    // Subtle two-stage blowoff flutter
    purgeGain.gain.linearRampToValueAtTime(0.07 * intensity, now + 0.065);
    purgeGain.gain.linearRampToValueAtTime(0.12 * intensity, now + 0.095);
    purgeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);

    purgeSrc.connect(purgeFilter);
    purgeFilter.connect(purgeGain);
    purgeGain.connect(bus);
    purgeSrc.start(now, Math.random() * (NOISE_DURATION_SECONDS - 0.3));
    purgeSrc.stop(now + 0.25);
    purgeSrc.onended = () => {
      purgeSrc.disconnect();
      purgeFilter.disconnect();
      purgeGain.disconnect();
    };
  }

  /** Smoothly spool down and release the active burn's nodes. */
  private releaseBurn(fadeSeconds: number, withSpoolDown: boolean) {
    const ctx = this.ctx;
    const burn = this.burn;
    this.burn = null;
    if (!ctx || !burn) return;

    const now = ctx.currentTime;
    const stopAt = now + fadeSeconds + 0.04;

    try {
      burn.envelope.gain.cancelScheduledValues(now);
      burn.envelope.gain.setValueAtTime(Math.max(0.0001, burn.envelope.gain.value), now);
      burn.envelope.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);

      if (withSpoolDown) {
        burn.roarFilter.frequency.cancelScheduledValues(now);
        burn.roarFilter.frequency.setValueAtTime(Math.max(80, burn.roarFilter.frequency.value), now);
        burn.roarFilter.frequency.exponentialRampToValueAtTime(140, now + fadeSeconds);

        burn.hissFilter.frequency.cancelScheduledValues(now);
        burn.hissFilter.frequency.setValueAtTime(Math.max(300, burn.hissFilter.frequency.value), now);
        burn.hissFilter.frequency.exponentialRampToValueAtTime(900, now + fadeSeconds * 0.85);

        burn.turbinePrimary.frequency.cancelScheduledValues(now);
        burn.turbinePrimary.frequency.setValueAtTime(Math.max(60, burn.turbinePrimary.frequency.value), now);
        burn.turbinePrimary.frequency.exponentialRampToValueAtTime(95, now + fadeSeconds);

        burn.turbineHarmonic.frequency.cancelScheduledValues(now);
        burn.turbineHarmonic.frequency.setValueAtTime(Math.max(90, burn.turbineHarmonic.frequency.value), now);
        burn.turbineHarmonic.frequency.exponentialRampToValueAtTime(142, now + fadeSeconds);
      }

      const lastSource = burn.sources[0];
      if (lastSource) {
        lastSource.onended = () => {
          for (const node of burn.nodes) {
            try {
              node.disconnect();
            } catch {
              // Already disconnected
            }
          }
        };
      }

      for (const src of burn.sources) {
        src.stop(stopAt);
      }
    } catch {
      // Already stopped or context closed
    }
  }

  /**
   * Modulate the active burn's filter cutoff and turbine pitch with normalized speed (0..1).
   * Safe to call every frame from ShipController.update().
   */
  update(speedRatio: number) {
    this.speedRatio = clamp01(speedRatio);
    if (!this.active || !this.ctx || !this.burn) return;

    const now = this.ctx.currentTime;
    // Wait until the initial ignition spool-up completes before smoothly tracking speed.
    if (now - this.burn.startedAt < 0.35) return;

    const s = this.speedRatio;
    const tau = 0.08;
    this.burn.roarFilter.frequency.setTargetAtTime(520 + s * 240, now, tau);
    this.burn.hissFilter.frequency.setTargetAtTime(3200 + s * 1200, now, tau);
    this.burn.turbinePrimary.frequency.setTargetAtTime(295 + s * 85, now, tau);
    this.burn.turbineHarmonic.frequency.setTargetAtTime(445 + s * 125, now, tau);
    this.burn.subOsc.frequency.setTargetAtTime(68 + s * 14, now, tau);
  }

  start() {
    if (this.active || this.disposed) return;
    this.active = true;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.triggerIgnition(ctx);
    this.beginBurn(ctx);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    const ctx = this.ctx;
    const holdSeconds = ctx && this.burn ? Math.max(0, ctx.currentTime - this.burn.startedAt) : 0;
    this.releaseBurn(0.32, true);
    if (ctx && !this.disposed) {
      this.triggerBlowoff(ctx, holdSeconds);
    }
  }

  dispose() {
    this.disposed = true;
    this.active = false;
    this.releaseBurn(0.02, false);
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.compressor = null;
    this.saturator = null;
    this.whiteNoise = null;
    this.roarNoise = null;
  }
}

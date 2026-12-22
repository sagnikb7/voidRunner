import startSrc from '../../music/boost/boost-start.ogg';
import loopSrc from '../../music/boost/boost-loop.ogg';
import endSrc from '../../music/boost/boost-end.ogg';

/**
 * Seamless Web Audio nitro cue:
 * Uses decoded AudioBuffers with sample-accurate looping and smooth gain ramps
 * so holding Shift produces a continuous burn instead of a gapped hiss-hiss-hiss.
 */
export class BoostSound {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private loopGain: GainNode | null = null;
  private loopSource: AudioBufferSourceNode | null = null;
  private buffers: { start?: AudioBuffer; loop?: AudioBuffer; end?: AudioBuffer } = {};
  private loadingPromise: Promise<void> | null = null;
  private active = false;
  private disposed = false;

  constructor() {
    this.preload();
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 1;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.masterGain = master;
    this.preload();
    return ctx;
  }

  private preload() {
    if (this.loadingPromise || this.disposed) return;
    const ctx = this.ctx;
    if (!ctx) return;
    const loadOne = async (url: string): Promise<AudioBuffer | undefined> => {
      try {
        const res = await fetch(url);
        const buf = await res.arrayBuffer();
        return await ctx.decodeAudioData(buf);
      } catch {
        return undefined;
      }
    };
    this.loadingPromise = Promise.all([
      loadOne(startSrc).then(b => { this.buffers.start = b; }),
      loadOne(loopSrc).then(b => { this.buffers.loop = b; }),
      loadOne(endSrc).then(b => { this.buffers.end = b; }),
    ]).then(() => {
      // If user is already holding Shift when decoding finishes, seamlessly engage the loop.
      if (this.active && !this.loopSource && !this.disposed) {
        this.beginLoop();
      }
    });
  }

  private beginLoop() {
    const ctx = this.ctx;
    const master = this.masterGain;
    const buffer = this.buffers.loop;
    if (!ctx || !master || !buffer || this.disposed) return;

    this.stopLoopNode(0.02);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    // Trim a tiny edge margin on OGG assets so loop wrap stays click/gap-free.
    if (buffer.duration > 0.2) {
      source.loopStart = 0.04;
      source.loopEnd = buffer.duration - 0.04;
    }

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.09);

    source.connect(gain);
    gain.connect(master);
    source.start(now);

    this.loopSource = source;
    this.loopGain = gain;
  }

  private stopLoopNode(fadeSeconds: number) {
    const ctx = this.ctx;
    const source = this.loopSource;
    const gain = this.loopGain;
    this.loopSource = null;
    this.loopGain = null;
    if (!ctx || !source || !gain) return;
    const now = ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);
      source.stop(now + fadeSeconds + 0.02);
    } catch {
      // Already stopped
    }
  }

  private playOneShot(buffer: AudioBuffer | undefined, volume: number) {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || !buffer || this.disposed) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(master);
    source.start(ctx.currentTime);
  }

  start() {
    if (this.active || this.disposed) return;
    this.active = true;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Start the seamless loop immediately with soft fade-in, layered with a subtle start burst.
    this.beginLoop();
    this.playOneShot(this.buffers.start, 0.13);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.stopLoopNode(0.12);
    this.playOneShot(this.buffers.end, 0.10);
  }

  dispose() {
    this.disposed = true;
    this.active = false;
    this.stopLoopNode(0.02);
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.buffers = {};
  }
}

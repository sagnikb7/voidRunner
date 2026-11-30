import startSrc from '../../music/boost/boost-start.ogg';
import loopSrc from '../../music/boost/boost-loop.ogg';
import endSrc from '../../music/boost/boost-end.ogg';

/** Low-footprint nitro cue: short start, seamless hold loop, short release. */
export class BoostSound {
  private readonly startAudio = new Audio(startSrc);
  private readonly loopAudio = new Audio(loopSrc);
  private readonly endAudio = new Audio(endSrc);
  private active = false;

  private readonly startEnded = () => {
    if (this.active) this.loopAudio.play().catch(() => {});
  };

  constructor() {
    this.startAudio.preload = 'auto';
    this.loopAudio.preload = 'auto';
    this.loopAudio.loop = true;
    this.endAudio.preload = 'auto';
    this.startAudio.volume = .34;
    this.loopAudio.volume = .2;
    this.endAudio.volume = .28;
    this.startAudio.addEventListener('ended', this.startEnded);
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.endAudio.pause();
    this.startAudio.currentTime = 0;
    this.loopAudio.currentTime = 0;
    this.startAudio.play().catch(() => {
      if (this.active) this.loopAudio.play().catch(() => {});
    });
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.startAudio.pause();
    this.loopAudio.pause();
    this.loopAudio.currentTime = 0;
    this.endAudio.currentTime = 0;
    this.endAudio.play().catch(() => {});
  }

  dispose() {
    this.active = false;
    this.startAudio.removeEventListener('ended', this.startEnded);
    for (const audio of [this.startAudio, this.loopAudio, this.endAudio]) {
      audio.pause();
      audio.currentTime = 0;
      audio.removeAttribute('src');
      audio.load();
    }
  }
}

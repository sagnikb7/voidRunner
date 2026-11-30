import apexTrajectory from '../../music/radio/Apex_Trajectory.mp3';
import gravityCurve from '../../music/radio/Gravity_Curve.mp3';
import canyonGlide from '../../music/radio/Canyon_Glide.mp3';
import velocityAtKeplerPrime from '../../music/radio/Velocity_at_Kepler_Prime.mp3';

export type RadioTrack = { title: string; src: string };

export const RADIO_TRACKS: RadioTrack[] = [
  { title: 'Apex Trajectory', src: apexTrajectory },
  { title: 'Gravity Curve', src: gravityCurve },
  { title: 'Canyon Glide', src: canyonGlide },
  { title: 'Velocity at Kepler Prime', src: velocityAtKeplerPrime },
];

const CROSSFADE_MS = 4200;
const FADE_IN_MS = 1400;
const TARGET_VOLUME = 0.26;
const PRELOAD_AHEAD_SECONDS = 12;
const POLL_MS = 250;

/** Two streaming decks support any playlist length without decoding every track up front. */
export class MusicManager {
  private readonly decks: [HTMLAudioElement, HTMLAudioElement] = [new Audio(), new Audio()];
  private readonly fadeIntervals: [ReturnType<typeof setInterval> | null, ReturnType<typeof setInterval> | null] = [null, null];
  private readonly deckPositions: [number | null, number | null] = [null, null];
  private readonly endedHandlers: [() => void, () => void];
  private order: number[] = [];
  private position = 0;
  private activeDeck = 0;
  private enabled = true;
  private started = false;
  private stopped = false;
  private crossfading = false;
  private pollInterval: ReturnType<typeof setInterval> | null = null;

  private readonly resume = () => {
    document.removeEventListener('keydown', this.resume);
    document.removeEventListener('pointerdown', this.resume);
    if (!this.stopped && this.enabled) this.playDeck(this.activeDeck, FADE_IN_MS);
  };

  constructor(
    private readonly tracks: RadioTrack[] = RADIO_TRACKS,
    private readonly onTrackChange: (track: RadioTrack) => void = () => {},
  ) {
    this.endedHandlers = [() => this.onEnded(0), () => this.onEnded(1)];
    for (let i = 0; i < this.decks.length; i++) {
      const deck = this.decks[i];
      deck.preload = 'metadata';
      deck.volume = 0;
      deck.addEventListener('ended', this.endedHandlers[i]);
    }
  }

  /** Pick one random order for this flight; preserve it for every later playlist repeat. */
  start(enabled = true) {
    if (this.started || !this.tracks.length) return;
    this.started = true;
    this.stopped = false;
    this.enabled = enabled;
    this.order = this.tracks.map((_, index) => index);
    for (let i = this.order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
    }

    this.position = 0;
    this.activeDeck = 0;
    this.prepareTrack(0, 0, 'auto');
    this.onTrackChange(this.tracks[this.order[0]]);
    this.prepareNext();
    if (this.enabled) this.playDeck(this.activeDeck, FADE_IN_MS);
    this.pollInterval = setInterval(() => this.tick(), POLL_MS);
  }

  setEnabled(enabled: boolean) {
    if (this.enabled === enabled || this.stopped) return;
    this.enabled = enabled;
    if (!enabled) {
      document.removeEventListener('keydown', this.resume);
      document.removeEventListener('pointerdown', this.resume);
      this.clearFades();
      for (const deck of this.decks) {
        deck.volume = 0;
        deck.pause();
      }
      this.crossfading = false;
      return;
    }
    if (this.started) this.playDeck(this.activeDeck, FADE_IN_MS);
  }

  /** Release timers, listeners, and both media streams when the flight ends. */
  stop() {
    this.stopped = true;
    if (this.pollInterval !== null) clearInterval(this.pollInterval);
    this.pollInterval = null;
    document.removeEventListener('keydown', this.resume);
    document.removeEventListener('pointerdown', this.resume);
    this.clearFades();
    for (let i = 0; i < this.decks.length; i++) {
      const deck = this.decks[i];
      deck.removeEventListener('ended', this.endedHandlers[i]);
      deck.pause();
      deck.removeAttribute('src');
      deck.load();
    }
  }

  private tick() {
    if (this.stopped || !this.enabled || this.crossfading) return;
    const lead = this.decks[this.activeDeck];
    if (!Number.isFinite(lead.duration) || lead.duration <= 0) return;
    const remaining = lead.duration - lead.currentTime;
    if (remaining <= PRELOAD_AHEAD_SECONDS) {
      const incoming = 1 - this.activeDeck;
      if (this.deckPositions[incoming] !== this.nextPosition()) this.prepareTrack(incoming, this.nextPosition(), 'auto');
      else if (this.decks[incoming].preload !== 'auto') {
        this.decks[incoming].preload = 'auto';
        this.decks[incoming].load();
      }
    }
    if (remaining <= CROSSFADE_MS / 1000 + 0.1) {
      const incoming = 1 - this.activeDeck;
      if (this.deckPositions[incoming] === this.nextPosition() && this.decks[incoming].readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        this.transition(true);
      }
    }
  }

  private onEnded(deck: number) {
    if (deck !== this.activeDeck || this.stopped || !this.enabled || this.crossfading) return;
    this.transition(false);
  }

  private transition(crossfade: boolean) {
    const outgoingIndex = this.activeDeck;
    const incomingIndex = 1 - outgoingIndex;
    const nextPosition = this.nextPosition();
    if (this.deckPositions[incomingIndex] !== nextPosition) this.prepareTrack(incomingIndex, nextPosition, 'auto');

    const outgoing = this.decks[outgoingIndex];
    const incoming = this.decks[incomingIndex];
    this.position = nextPosition;
    this.activeDeck = incomingIndex;
    this.crossfading = crossfade;
    this.onTrackChange(this.tracks[this.order[this.position]]);
    incoming.currentTime = 0;
    incoming.volume = 0;

    if (!crossfade) {
      outgoing.pause();
      outgoing.volume = 0;
    } else {
      this.rampVolume(outgoingIndex, 0, CROSSFADE_MS, () => {
        outgoing.pause();
        outgoing.currentTime = 0;
        this.crossfading = false;
        this.prepareNext();
      });
    }

    incoming.play().then(() => {
      if (this.stopped || !this.enabled) return;
      this.rampVolume(incomingIndex, TARGET_VOLUME, crossfade ? CROSSFADE_MS : FADE_IN_MS);
      if (!crossfade) this.prepareNext();
    }).catch(() => this.listenForGesture());
  }

  private nextPosition() { return (this.position + 1) % this.order.length; }

  private prepareNext() {
    if (!this.order.length) return;
    this.prepareTrack(1 - this.activeDeck, this.nextPosition());
  }

  private prepareTrack(deckIndex: number, playlistPosition: number, preload: 'metadata' | 'auto' = 'metadata') {
    const deck = this.decks[deckIndex];
    const track = this.tracks[this.order[playlistPosition % this.order.length]];
    if (this.deckPositions[deckIndex] === playlistPosition && deck.src) return;
    deck.pause();
    deck.volume = 0;
    deck.preload = preload;
    deck.src = track.src;
    deck.currentTime = 0;
    this.deckPositions[deckIndex] = playlistPosition;
    deck.load();
  }

  private playDeck(index: number, fadeMs: number) {
    this.decks[index].play().then(() => {
      if (!this.stopped && this.enabled) this.rampVolume(index, TARGET_VOLUME, fadeMs);
    }).catch(() => this.listenForGesture());
  }

  private listenForGesture() {
    if (this.stopped || !this.enabled) return;
    document.addEventListener('keydown', this.resume, { once: true });
    document.addEventListener('pointerdown', this.resume, { once: true });
  }

  private rampVolume(index: number, target: number, duration: number, onDone?: () => void) {
    const prior = this.fadeIntervals[index];
    if (prior !== null) clearInterval(prior);
    const deck = this.decks[index];
    const start = deck.volume;
    const steps = Math.max(1, Math.ceil(duration / 24));
    let step = 0;
    const timer = setInterval(() => {
      step++;
      deck.volume = Math.max(0, Math.min(1, start + (target - start) * (step / steps)));
      if (step >= steps) {
        clearInterval(timer);
        if (this.fadeIntervals[index] === timer) this.fadeIntervals[index] = null;
        deck.volume = target;
        onDone?.();
      }
    }, duration / steps);
    this.fadeIntervals[index] = timer;
  }

  private clearFades() {
    for (let i = 0; i < this.fadeIntervals.length; i++) {
      const timer = this.fadeIntervals[i];
      if (timer !== null) clearInterval(timer);
      this.fadeIntervals[i] = null;
    }
  }
}

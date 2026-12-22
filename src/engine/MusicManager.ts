import { CONFIG } from './constants';

export type RadioPlaylistId = 'space' | 'synthwave';
export type RadioTrack = { title: string; load: () => Promise<string> };

const lazyAsset = (importer: () => Promise<{ default: string }>) => {
  let cached: Promise<string> | null = null;
  return () => {
    if (!cached) cached = importer().then(mod => mod.default);
    return cached;
  };
};

export const RADIO_PLAYLISTS: Record<RadioPlaylistId, RadioTrack[]> = {
  space: [
    { title: 'Deep Orbit', load: lazyAsset(() => import('../../music/radio/space/Deep_Orbit.mp3')) },
    { title: 'Void Signal', load: lazyAsset(() => import('../../music/radio/space/Void_Signal.mp3')) },
    { title: 'Event Horizon', load: lazyAsset(() => import('../../music/radio/space/Event_Horizon.mp3')) },
  ],
  synthwave: [
    { title: 'Apex Trajectory', load: lazyAsset(() => import('../../music/radio/Apex_Trajectory.mp3')) },
    { title: 'Gravity Curve', load: lazyAsset(() => import('../../music/radio/Gravity_Curve.mp3')) },
    { title: 'Canyon Glide', load: lazyAsset(() => import('../../music/radio/Canyon_Glide.mp3')) },
    { title: 'Velocity at Kepler Prime', load: lazyAsset(() => import('../../music/radio/Velocity_at_Kepler_Prime.mp3')) },
  ],
};

export function getRadioTracks(playlist: RadioPlaylistId = CONFIG.radio.playlist): RadioTrack[] {
  return RADIO_PLAYLISTS[playlist] ?? RADIO_PLAYLISTS.space;
}

export const RADIO_TRACKS: RadioTrack[] = getRadioTracks();

const CROSSFADE_MS = 4200;
const FADE_IN_MS = 1400;
const TARGET_VOLUME = 0.26;
const PRELOAD_AHEAD_SECONDS = 16;
const POLL_MS = 250;

/**
 * Two streaming decks with true lazy loading:
 * - Only the active playlist's tracks are ever imported or fetched.
 * - At flight start, only Track 0 is resolved & loaded (and zero bytes if muted).
 * - The next track is lazily preloaded shortly before track end for a smooth 4.2 s crossfade.
 * - Finished tracks are released from the inactive deck once fade-out completes.
 */
export class MusicManager {
  private readonly decks: [HTMLAudioElement, HTMLAudioElement] = [new Audio(), new Audio()];
  private readonly fadeIntervals: [ReturnType<typeof setInterval> | null, ReturnType<typeof setInterval> | null] = [null, null];
  private readonly deckPositions: [number | null, number | null] = [null, null];
  private readonly deckLoading: [boolean, boolean] = [false, false];
  private readonly deckTokens: [number, number] = [0, 0];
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
    private readonly tracks: RadioTrack[] = getRadioTracks(),
    private readonly onTrackChange: (track: RadioTrack) => void = () => {},
  ) {
    this.endedHandlers = [() => this.onEnded(0), () => this.onEnded(1)];
    for (let i = 0; i < this.decks.length; i++) {
      const deck = this.decks[i];
      deck.preload = 'none';
      deck.volume = 0;
      deck.addEventListener('ended', this.endedHandlers[i]);
    }
  }

  /** Pick one random order for this flight; preserve it for every later playlist repeat. */
  start(enabled = true, fadeInMs = FADE_IN_MS) {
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
    this.onTrackChange(this.tracks[this.order[0]]);
    if (this.enabled) {
      void this.prepareTrack(0, 0).then(ready => {
        if (ready && !this.stopped && this.enabled && this.activeDeck === 0) {
          this.playDeck(0, fadeInMs);
        }
      });
    }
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
    if (!this.started) return;
    const deck = this.decks[this.activeDeck];
    if (this.deckPositions[this.activeDeck] === this.position && deck.src) {
      this.playDeck(this.activeDeck, FADE_IN_MS);
      return;
    }
    const targetDeck = this.activeDeck;
    const targetPos = this.position;
    void this.prepareTrack(targetDeck, targetPos).then(ready => {
      if (ready && !this.stopped && this.enabled && this.activeDeck === targetDeck) {
        this.playDeck(targetDeck, FADE_IN_MS);
      }
    });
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
      this.deckTokens[i]++;
      this.deckLoading[i] = false;
      this.deckPositions[i] = null;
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
    const incoming = 1 - this.activeDeck;
    const nextPos = this.nextPosition();
    if (remaining <= PRELOAD_AHEAD_SECONDS && this.deckPositions[incoming] !== nextPos && !this.deckLoading[incoming]) {
      void this.prepareTrack(incoming, nextPos);
    }
    if (remaining <= CROSSFADE_MS / 1000 + 0.1) {
      if (this.deckPositions[incoming] === nextPos && this.decks[incoming].readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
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
    const outgoing = this.decks[outgoingIndex];
    const incoming = this.decks[incomingIndex];

    this.position = nextPosition;
    this.activeDeck = incomingIndex;
    this.crossfading = crossfade;
    this.onTrackChange(this.tracks[this.order[this.position]]);

    if (!crossfade) {
      this.releaseDeck(outgoingIndex);
      void this.prepareTrack(incomingIndex, nextPosition).then(ready => {
        if (!ready || this.stopped || !this.enabled || this.activeDeck !== incomingIndex) return;
        incoming.currentTime = 0;
        incoming.volume = 0;
        this.playDeck(incomingIndex, FADE_IN_MS);
      });
      return;
    }

    incoming.currentTime = 0;
    incoming.volume = 0;
    this.rampVolume(outgoingIndex, 0, CROSSFADE_MS, () => {
      this.releaseDeck(outgoingIndex);
      this.crossfading = false;
    });

    incoming.play().then(() => {
      if (this.stopped || !this.enabled) return;
      this.rampVolume(incomingIndex, TARGET_VOLUME, CROSSFADE_MS);
    }).catch(() => this.listenForGesture());
  }

  private nextPosition() { return (this.position + 1) % this.order.length; }

  private releaseDeck(deckIndex: number) {
    this.deckTokens[deckIndex]++;
    this.deckLoading[deckIndex] = false;
    this.deckPositions[deckIndex] = null;
    const deck = this.decks[deckIndex];
    deck.pause();
    deck.volume = 0;
    deck.removeAttribute('src');
    deck.load();
  }

  private async prepareTrack(deckIndex: number, playlistPosition: number): Promise<boolean> {
    const deck = this.decks[deckIndex];
    const track = this.tracks[this.order[playlistPosition % this.order.length]];
    if (this.deckPositions[deckIndex] === playlistPosition && deck.src) return true;

    const token = ++this.deckTokens[deckIndex];
    this.deckLoading[deckIndex] = true;
    try {
      const src = await track.load();
      if (this.stopped || this.deckTokens[deckIndex] !== token) return false;
      deck.pause();
      deck.volume = 0;
      deck.preload = 'auto';
      deck.src = src;
      deck.currentTime = 0;
      this.deckPositions[deckIndex] = playlistPosition;
      deck.load();
      return true;
    } finally {
      if (this.deckTokens[deckIndex] === token) this.deckLoading[deckIndex] = false;
    }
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

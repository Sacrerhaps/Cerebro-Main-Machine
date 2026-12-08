// Playback transport. One audio element, one clock.
//
// The element lives at module scope, outside the React tree, so it survives re-renders.
// A single requestAnimationFrame loop reads element.currentTime and writes it to timeBus.
// Every panel reads that same time, so there is only one "now" on screen.
import { timeBus } from "./timeBus";
import { getOrCreateSource } from "./audioSourceCache";

export interface Track {
  id: string;
  src: string;
  title?: string;
}

export interface PlayerState {
  track: Track | null;
  playing: boolean;
  /** True before anything has played and after stop(). Panels show their idle state. */
  stopped: boolean;
  duration: number;
  volume: number;
  muted: boolean;
}

const state: PlayerState = { track: null, playing: false, stopped: true, duration: 0, volume: 0.8, muted: false };

type Listener = (s: PlayerState) => void;
const listeners = new Set<Listener>();
const emit = () => {
  const s = { ...state };
  for (const l of listeners) l(s);
};

let el: HTMLAudioElement | null = null;
let gain: GainNode | null = null;
let raf = 0;
let onEnded: (() => void) | null = null;

/** Created lazily: `new Audio()` does not exist during server rendering. */
function audio(): HTMLAudioElement {
  if (el) return el;
  el = new Audio();
  el.preload = "auto";
  el.crossOrigin = "anonymous";
  el.addEventListener("loadedmetadata", () => {
    if (el && isFinite(el.duration)) {
      state.duration = el.duration;
      emit();
    }
  });
  el.addEventListener("ended", () => {
    state.playing = false;
    emit();
    onEnded?.();
  });
  return el;
}

function loop() {
  raf = requestAnimationFrame(loop);
  if (!state.playing) return;
  // Safari can suspend the AudioContext in the middle of playback when a tab loses focus.
  if (gain && gain.context.state === "suspended") (gain.context as AudioContext).resume().catch(() => {});
  const t = el?.currentTime ?? 0;
  if (isFinite(t)) timeBus.set(t);
}

function applyGain() {
  if (gain) gain.gain.setValueAtTime(state.muted ? 0 : state.volume, gain.context.currentTime);
}

export const player = {
  state: (): PlayerState => ({ ...state }),

  /** Subscribe to state changes (not to time; use timeBus for that). Returns an unsubscribe function. */
  on(fn: Listener): () => void {
    listeners.add(fn);
    fn({ ...state });
    return () => {
      listeners.delete(fn);
    };
  },

  /** The raw element, for analysers. */
  audio,

  /** Load a track. Loading the track that is already loaded does nothing. */
  load(track: Track) {
    if (state.track?.id === track.id && el?.src) {
      state.track = track;
      emit();
      return;
    }
    const a = audio();
    a.pause();
    a.src = track.src;
    a.load();
    if (!gain) gain = getOrCreateSource(a).gainNode;
    applyGain();
    state.track = track;
    state.duration = 0;
    state.playing = false;
    state.stopped = false;
    timeBus.set(0);
    emit();
  },

  play() {
    if (!state.track) return;
    state.stopped = false;
    state.playing = true;
    if (gain && gain.context.state === "suspended") (gain.context as AudioContext).resume().catch(() => {});
    audio().play().catch(() => {});
    if (!raf) raf = requestAnimationFrame(loop);
    emit();
  },

  pause() {
    state.playing = false;
    el?.pause();
    emit();
  },

  toggle() {
    if (state.playing) this.pause();
    else this.play();
  },

  stop() {
    state.playing = false;
    state.stopped = true;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    timeBus.set(0);
    emit();
  },

  seek(t: number) {
    const d = state.duration || 0;
    const x = Math.max(0, d ? Math.min(d, t) : t);
    if (el) el.currentTime = x;
    timeBus.set(x);
    if (state.stopped && x > 0) {
      state.stopped = false;
      emit();
    }
  },

  setVolume(v: number) {
    state.volume = Math.max(0, Math.min(1, v));
    applyGain();
    emit();
  },

  setMuted(m: boolean) {
    state.muted = m;
    applyGain();
    emit();
  },

  /** What to do when a track ends (repeat, next, nothing). */
  setOnEnded(fn: (() => void) | null) {
    onEnded = fn;
  },
};

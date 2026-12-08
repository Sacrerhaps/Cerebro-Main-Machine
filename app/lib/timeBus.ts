// A single playback clock that lives outside React.
//
// The player writes the current time here on every animation frame. Panels read it
// with get() or subscribe with on() and decide for themselves how often to re-render.
// Putting the time in React state at frame rate re-rendered the whole page several times
// a second; this keeps the page idle and lets each canvas redraw on its own schedule.

type Listener = (t: number) => void;

const listeners = new Set<Listener>();
let current = 0;

export const timeBus = {
  get: () => current,
  set(t: number) {
    current = t;
    for (const l of listeners) l(t);
  },
  on(fn: Listener): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};

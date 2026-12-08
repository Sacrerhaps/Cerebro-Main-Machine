// createMediaElementSource may be called only once per HTMLAudioElement, so the
// resulting graph is cached here and shared by the player and the spectrum panel.
//
// Routing:
//   element -> source -> gain -> destination   (what you hear; volume is applied here)
//   source -> analyser                          (analysis only, not connected to the output)

interface Entry {
  source: MediaElementAudioSourceNode;
  ctx: AudioContext;
  gainNode: GainNode;
}

const cache = new WeakMap<HTMLAudioElement, Entry>();

export function getOrCreateSource(el: HTMLAudioElement): Entry {
  const hit = cache.get(el);
  if (hit) return hit;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const source = ctx.createMediaElementSource(el);
  const gainNode = ctx.createGain();
  source.connect(gainNode);
  gainNode.connect(ctx.destination);
  const entry = { source, ctx, gainNode };
  cache.set(el, entry);
  return entry;
}

/** Safari only starts an AudioContext from a user gesture. Call this from the play handler. */
export function resumeAudioContext(el: HTMLAudioElement): void {
  const entry = cache.get(el);
  if (entry && entry.ctx.state === "suspended") entry.ctx.resume();
}

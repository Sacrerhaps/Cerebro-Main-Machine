/** Size a canvas to its CSS box at the device pixel ratio and return a ready 2D context. */
export function prepareCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const pw = Math.round(rect.width * dpr);
  const ph = Math.round(rect.height * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  return { ctx, w: rect.width, h: rect.height };
}

export const COLORS = {
  fg: "#e7e9ee",
  muted: "#8d93a1",
  faint: "#4b5160",
  line: "#262a35",
  accent: "#7dd3c0",
  warn: "#e0b45a",
  bad: "#e07a6a",
  stems: ["#7dd3c0", "#e0b45a", "#8aa9f0", "#d68fb5", "#a9c46c", "#c9a27e"],
};

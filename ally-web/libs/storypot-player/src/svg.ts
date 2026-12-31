/** Helpers that build SVG as text. Every piece of text from a storyboard goes through `esc`. */

export const n = (v: number): string => (Math.round(v * 100) / 100).toString();

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const esc = (s: string): string => s.replace(/[&<>"']/g, c => ESCAPES[c]);

export interface Tf {
  x?: number;
  y?: number;
  r?: number;
  s?: number;
  sx?: number;
  sy?: number;
}
/** Move, then turn, then scale, around the group's own origin. */
export function tf(o: Tf): string {
  const sx = o.sx ?? o.s ?? 1;
  const sy = o.sy ?? o.s ?? 1;
  let out = `translate(${n(o.x ?? 0)} ${n(o.y ?? 0)})`;
  if (o.r) out += ` rotate(${n(o.r)})`;
  if (sx !== 1 || sy !== 1) out += ` scale(${n(sx)} ${n(sy)})`;
  return out;
}
export const g = (o: Tf, inner: string, extra = ""): string =>
  `<g transform="${tf(o)}"${extra ? " " + extra : ""}>${inner}</g>`;

export function fade(opacity: number, inner: string): string {
  if (opacity <= 0.003) return "";
  if (opacity >= 0.997) return inner;
  return `<g opacity="${n(opacity)}">${inner}</g>`;
}

export const circle = (cx: number, cy: number, r: number, fill: string, extra = ""): string =>
  `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(Math.max(0, r))}" fill="${fill}"${extra ? " " + extra : ""}/>`;

export const rect = (
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  rx = 0,
  extra = "",
): string =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(Math.max(0, w))}" height="${n(Math.max(0, h))}" fill="${fill}"${rx ? ` rx="${n(rx)}"` : ""}${extra ? " " + extra : ""}/>`;

export const path = (d: string, fill: string, extra = ""): string =>
  `<path d="${d}" fill="${fill}"${extra ? " " + extra : ""}/>`;

export const stroke = (d: string, color: string, width: number, extra = ""): string =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"${extra ? " " + extra : ""}/>`;

/** A pie slice from 12 o'clock, clockwise, `deg` degrees wide. */
export function wedge(r: number, deg: number): string {
  const a = clampDeg(deg);
  if (a <= 0.01) return "";
  if (a >= 359.99) return `M 0 ${n(-r)} A ${n(r)} ${n(r)} 0 1 1 -0.01 ${n(-r)} Z`;
  const rad = (a * Math.PI) / 180;
  const x = Math.sin(rad) * r;
  const y = -Math.cos(rad) * r;
  return `M 0 0 L 0 ${n(-r)} A ${n(r)} ${n(r)} 0 ${a > 180 ? 1 : 0} 1 ${n(x)} ${n(y)} Z`;
}
const clampDeg = (d: number) => Math.min(360, Math.max(0, d));

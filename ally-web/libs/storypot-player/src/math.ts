/** Small, deterministic maths. The same time always gives the same picture. */

export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Progress of `t` through the span a..b, held at 0 before and 1 after. */
export const seg = (t: number, a: number, b: number): number => clamp((t - a) / (b - a));

export const ease = {
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inCubic: (t: number) => t * t * t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutQuart: (t: number) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2),
  inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  /** Goes a little past the end and settles. `s` is how far past. */
  outBack: (t: number, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
};

/** 0 to 1 with a springy overshoot; `t` is seconds since the start. */
export function spring(t: number, freq = 2.4, damp = 7): number {
  if (t <= 0) return 0;
  return 1 - Math.exp(-damp * t) * Math.cos(2 * Math.PI * freq * t);
}

/** 1 while inside a..b, easing in and out over `edge` seconds. */
export function pulse(t: number, a: number, b: number, edge = 0.25): number {
  return ease.inOutSine(seg(t, a, a + edge)) * (1 - ease.inOutSine(seg(t, b - edge, b)));
}

/** A sharp bump that repeats every `period` seconds and dies away. */
export function beat(t: number, period = 1, sharp = 6): number {
  if (t < 0) return 0;
  const frac = (t / period) % 1;
  return Math.exp(-sharp * frac);
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A repeatable number from 0 to 1 for a whole-number seed. */
export function rand(seed: number): number {
  let x = (seed + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/** Eyelids: 1 is open, 0 is shut. Blinks come every few seconds, never on a fixed beat. */
export function blink(t: number, seed: number): number {
  let open = 1;
  for (let k = 0; k < 16; k++) {
    const at = 1.1 + k * 2.6 + rand(seed + k * 31) * 1.3;
    const d = Math.abs(t - at);
    if (d < 0.1) open = Math.min(open, d / 0.1);
    if (at > t + 1) break;
  }
  return open;
}

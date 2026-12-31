import { esc, n, tf } from "./svg";

export interface Font {
  family: string;
  weight: number;
  size: number;
}
export type Measure = (text: string, font: Font) => number;

/**
 * Width by rule of thumb, for places with no browser. The preview and the
 * final video both run in Chrome and use `canvasMeasure`, so they agree.
 */
export const estimateMeasure: Measure = (text, font) => {
  let units = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === " ") units += 0.28;
    else if (code >= 0x0900 && code <= 0x097f)
      units += code >= 0x093a && code <= 0x094f ? 0.22 : 0.66;
    else if ("iIl.,'’!|:;".includes(ch)) units += 0.3;
    else if ("mwMW".includes(ch)) units += 0.88;
    else if (ch >= "A" && ch <= "Z") units += 0.68;
    else units += 0.58;
  }
  return units * font.size * (font.weight >= 800 ? 1.04 : 1);
};

/** Exact widths from a canvas. Call only after the fonts have loaded. */
export function canvasMeasure(): Measure {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return estimateMeasure;
  const cache = new Map<string, number>();
  return (text, font) => {
    const key = `${font.weight}|${font.size}|${font.family}|${text}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    ctx.font = `${font.weight} ${font.size}px "${font.family}"`;
    const w = ctx.measureText(text).width;
    cache.set(key, w);
    return w;
  };
}

export function wrap(text: string, maxWidth: number, font: Font, measure: Measure): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, font) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length === 2 && words.length > 2) {
    let best = lines;
    let bestWidth = Math.max(measure(lines[0], font), measure(lines[1], font));
    for (let cut = 1; cut < words.length; cut++) {
      const a = words.slice(0, cut).join(" ");
      const b = words.slice(cut).join(" ");
      const width = Math.max(measure(a, font), measure(b, font));
      if (width < bestWidth) {
        best = [a, b];
        bestWidth = width;
      }
    }
    return best;
  }
  return lines;
}

export interface Fitted {
  size: number;
  lines: string[];
  /** False when the text is still too wide or too long at the smallest size. */
  fits: boolean;
}
/** Largest size, from `font.size` down to `minSize`, at which the text fits. */
export function fit(
  text: string,
  maxWidth: number,
  maxLines: number,
  font: Font,
  minSize: number,
  measure: Measure,
): Fitted {
  let size = font.size;
  for (;;) {
    const f = { ...font, size };
    const lines = wrap(text, maxWidth, f, measure);
    const ok = lines.length <= maxLines && lines.every(l => measure(l, f) <= maxWidth);
    if (ok) return { size, lines, fits: true };
    if (size <= minSize) return { size, lines: lines.slice(0, maxLines), fits: false };
    size = Math.max(minSize, Math.floor(size * 0.94));
  }
}

export function textEl(
  str: string,
  x: number,
  y: number,
  font: Font,
  fill: string,
  anchor: "start" | "middle" | "end" = "middle",
  extra = "",
): string {
  // The font goes in `style`, not in attributes: a page's own stylesheet outranks an SVG
  // attribute, and text drawn in the page's font no longer matches what was measured. The
  // spacing and case are pinned for the same reason.
  const style = `font-family:'${font.family}';font-weight:${font.weight};font-size:${n(font.size)}px;font-style:normal;letter-spacing:0;word-spacing:0;text-transform:none`;
  return `<text x="${n(x)}" y="${n(y)}" style="${style}" fill="${fill}" text-anchor="${anchor}"${extra ? " " + extra : ""}>${esc(str)}</text>`;
}

export interface WordState {
  opacity: number;
  dy?: number;
  scale?: number;
}
/**
 * One centred line drawn word by word, so each word can arrive on its own.
 * `state(i)` says how far word `i` has arrived.
 */
export function wordsEl(
  line: string,
  cx: number,
  y: number,
  font: Font,
  fill: string,
  measure: Measure,
  state: (index: number) => WordState,
  firstIndex = 0,
): string {
  const words = line.split(" ").filter(Boolean);
  const total = measure(line, font);
  const left = cx - total / 2;
  let out = "";
  words.forEach((word, i) => {
    const st = state(firstIndex + i);
    if (st.opacity <= 0.003) return;
    const prefix = i === 0 ? "" : words.slice(0, i).join(" ") + " ";
    const wordW = measure(word, font);
    const wx = left + (prefix ? measure(prefix + word, font) - wordW : 0) + wordW / 2;
    const inner = textEl(word, 0, 0, font, fill, "middle");
    out += `<g transform="${tf({ x: wx, y: y + (st.dy ?? 0), s: st.scale ?? 1 })}"${st.opacity < 0.997 ? ` opacity="${n(st.opacity)}"` : ""}>${inner}</g>`;
  });
  return out;
}

/** Several centred lines, word by word, counting words across the lines. */
export function linesEl(
  lines: string[],
  cx: number,
  firstBaseline: number,
  lineHeight: number,
  font: Font,
  fill: string,
  measure: Measure,
  state: (index: number) => WordState,
): string {
  let out = "";
  let index = 0;
  lines.forEach((line, i) => {
    out += wordsEl(line, cx, firstBaseline + i * lineHeight, font, fill, measure, state, index);
    index += line.split(" ").filter(Boolean).length;
  });
  return out;
}

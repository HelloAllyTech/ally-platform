import { FONT_POPPINS } from "../../fonts/manifest";
import { beat, blink, clamp, ease, lerp, pulse, seg, spring } from "../../math";
import { circle, esc, fade, g, n, path, rect, stroke, wedge } from "../../svg";
import { fit, linesEl, textEl, wrap, type Font, type Measure, type WordState } from "../../text";
import {
  CAPTION_BOTTOM,
  H,
  W,
  countUp,
  daysBefore,
  pickColor,
  type Frame,
  type StylePack,
} from "../pack";
import { blockBook, blockCharacter, type BlockPose, type BlockSkin } from "./character";

import type {
  BigNumberScene,
  Box,
  CalendarScene,
  CallToActionScene,
  CharacterSpec,
  ImageScene,
  ListScene,
  OneCharacterScene,
  QuoteScene,
  Scene,
  Storyboard,
  TwoCharactersScene,
} from "../../types";

/**
 * Bold geometric blocks. Flat slabs of strong colour, square people, hard
 * offset shadows, things that slam in and bounce on a beat, and scenes that
 * change behind three bars of colour.
 */
export interface BlocksPalette extends BlockSkin {
  bg: string;
  coral: string;
  yellow: string;
  blue: string;
}

const CX = W / 2;
const display = (size: number): Font => ({ family: FONT_POPPINS, weight: 800, size });
const body = (size: number): Font => ({ family: FONT_POPPINS, weight: 700, size });

function palette(sb: Storyboard): BlocksPalette {
  return {
    bg: pickColor(sb.colors?.primary, "#1C3F8F"),
    coral: pickColor(sb.colors?.secondary, "#FF7A59"),
    yellow: pickColor(sb.colors?.accent, "#FFD23F"),
    blue: "#8FB8FF",
    ink: "#0E1F4D",
    white: "#FFFFFF",
    skinAdult: "#B87A55",
    skinChild: "#9A5B3C",
  };
}

/** Words that punch in one after another. */
const punch =
  (t: number, start: number, gap = 0.09) =>
  (i: number): WordState => {
    const d = t - (start + i * gap);
    if (d <= 0) return { opacity: 0 };
    return { opacity: 1, scale: clamp(spring(d, 2.6, 9), 0, 1.04) };
  };

/** A small shake of the whole picture when something lands at `at`. */
function shake(t: number, at: number, inner: string): string {
  const d = t - at;
  if (d < 0 || d > 0.4) return inner;
  const k = (1 - d / 0.4) * 9;
  return g({ x: Math.sin(d * 70) * k, y: Math.cos(d * 55) * k }, inner);
}

function backdrop(f: Frame, pal: BlocksPalette): string {
  const t = f.t;
  const turn = Math.floor(Math.max(0, t) / 1.5);
  const quarter = (turn + clamp(spring(Math.max(0, t) - turn * 1.5, 2.2, 8), 0, 1.2)) * 90;
  return (
    rect(0, 0, W, H, pal.bg) +
    path(`M ${W} 250 A 230 230 0 0 0 ${W - 230} 480 L ${W} 480 Z`, pal.blue, 'opacity="0.55"') +
    g({ x: 118, y: 1010, r: quarter }, rect(-46, -46, 92, 92, pal.coral))
  );
}

function idlePose(t: number, seed: number, spec: CharacterSpec): BlockPose {
  const b = beat(t + (seed % 10) / 20, 1, 5);
  return {
    lookX: 0,
    lookY: 0,
    expression: spec.expression,
    lively: 0,
    blink: blink(t, seed),
    tilt: 0,
    hop: -b * 5,
    stretch: 1 + b * 0.012,
  };
}

/** One quick jump starting at `at`. Returns how high, and the squash that goes with it. */
function jump(t: number, at: number, height = 46): { hop: number; stretch: number } {
  const d = (t - at) / 0.5;
  if (d <= 0 || d >= 1) return { hop: 0, stretch: 1 };
  const arc = Math.sin(d * Math.PI);
  return { hop: -arc * height, stretch: 1 + arc * 0.05 - (d > 0.85 ? 0.05 : 0) };
}

// ---- big number ------------------------------------------------------------

function bigNumber(s: BigNumberScene, f: Frame, pal: BlocksPalette): string {
  const t = f.t;
  const hasClock = s.icon === "clock";
  const start = hasClock ? 1.6 : 0.5;
  const shown = countUp(s.value, ease.outCubic(seg(t, start, start + 0.9)));
  const label = s.unit ? `${shown} ${s.unit}` : shown;
  const full = s.unit ? `${s.value} ${s.unit}` : s.value;
  const fitted = fit(full, 920, 1, display(196), 84, f.measure);
  const slam = t < start ? 0 : lerp(2.3, 1, clamp(spring(t - start, 2.2, 9), 0, 1.15));
  const numberY = hasClock ? 1190 : 900;
  const number = fade(
    seg(t, start, start + 0.08),
    g(
      { x: CX, y: numberY, s: slam },
      textEl(label, 0, fitted.size * 0.35, display(fitted.size), pal.white),
    ),
  );

  let art: string;
  if (hasClock) {
    const numeric = parseFloat(s.value);
    const hours = Number.isFinite(numeric) && numeric > 0 && numeric <= 12 ? numeric : 2;
    const landed = clamp(spring(t, 1.9, 6.5), 0, 1.25);
    const steps = 8;
    const raw = seg(t, 0.55, 1.5) * steps;
    const stepped = (Math.floor(raw) + clamp(spring((raw % 1) / 4, 2.4, 9), 0, 1.2)) / steps;
    const angle = Math.min(1, raw >= steps ? 1 : stepped) * hours * 30;
    const bump = 1 + beat(t - start, 1, 6) * 0.03 * (t > start ? 1 : 0);
    const hand = (deg: number, len: number) =>
      `<g transform="rotate(${n(deg)})">${rect(-11, -len, 22, len + 11, pal.ink)}</g>`;
    art = g(
      { x: CX, y: lerp(-500, 650, landed), r: lerp(-14, 0, clamp(landed)), s: bump * 1.08 },
      rect(-286, -286, 620, 620, pal.ink) +
        rect(-310, -310, 620, 620, pal.yellow) +
        path(wedge(250, Math.max(angle, 0.5)), pal.coral) +
        hand(0, 235) +
        hand(angle, 250),
    );
  } else {
    const landed = clamp(spring(t, 1.9, 6.5), 0, 1.25);
    const bump = 1 + beat(t - start, 1, 6) * 0.03 * (t > start ? 1 : 0);
    art = g(
      { x: CX, y: lerp(-500, 900, landed), s: bump },
      rect(-436, -256, 920, 560, pal.ink) + rect(-460, -280, 920, 560, pal.coral),
    );
  }
  return shake(t, start, backdrop(f, pal) + art + number);
}

// ---- one character ---------------------------------------------------------

const ONE = { x: CX, y: 900, s: 1.85, bookY: 1215 };
const FLOOR_Y = 1160;

function oneCharacter(s: OneCharacterScene, f: Frame, pal: BlocksPalette): string {
  const t = f.t;
  const spec = s.character;
  const hasBook = spec.holds === "book";
  const beatAt = Math.max(2.6, f.dur * 0.5);
  const turn1 = Math.max(2, f.dur * 0.34);
  const turn2 = f.dur * 0.78;

  const floorUp = clamp(spring(t, 2, 7), 0, 1.2);
  const floor = rect(0, lerp(H, FLOOR_Y, floorUp), W, H, pal.coral);

  const sunIn = clamp(spring(t - 0.3, 2.2, 6), 0, 1.3);
  const spins = Math.floor(Math.max(0, t - 1) / 1.4);
  const quarter = (spins + clamp(spring(Math.max(0, t - 1) - spins * 1.4, 2.2, 8), 0, 1.2)) * 90;
  const sun = g(
    { x: 810, y: lerp(-200, 440, sunIn), r: quarter },
    rect(-95, -95, 190, 190, pal.yellow),
  );

  const up = clamp(spring(t - 0.55, 1.8, 6), 0, 1.3);
  const lookUp = pulse(t, beatAt, beatAt + 1.7, 0.12);
  const reading = hasBook ? seg(t, 1.3, 1.45) * (1 - lookUp) : 0;
  const pose = idlePose(t, f.seed, spec);
  const j1 = jump(t, beatAt);
  const j2 = jump(t, beatAt + 0.55, 30);
  pose.lookY = reading * 0.9 - lookUp * 0.2;
  pose.lively = lookUp;
  pose.tilt = lookUp * 5;
  pose.hop += j1.hop + j2.hop;
  pose.stretch *= j1.stretch * j2.stretch * lerp(1.12, 1, clamp(up));
  const person = g(
    { x: ONE.x, y: lerp(ONE.y + 1100, ONE.y, up), s: ONE.s },
    blockCharacter(spec.kind, pose, pal, spec.kind === "adult" ? pal.blue : pal.yellow),
  );

  let book = "";
  if (hasBook) {
    const open = clamp(spring(t - 1.2, 2.4, 8), 0, 1.15);
    const turn = t < turn2 ? seg(t, turn1, turn1 + 0.32) : seg(t, turn2, turn2 + 0.32);
    book = fade(
      seg(t, 1.2, 1.25),
      g(
        { x: ONE.x, y: ONE.bookY + j1.hop * 0.5 - beat(t, 1, 5) * 4, s: ONE.s },
        blockBook(open, ease.inOutQuart(turn % 1), pal),
      ),
    );
  }
  return rect(0, 0, W, H, pal.bg) + sun + floor + person + book;
}

// ---- two characters --------------------------------------------------------

function slot(side: "left" | "right", spec: CharacterSpec, other: CharacterSpec) {
  const x = side === "left" ? 365 : 735;
  if (spec.kind === other.kind)
    return spec.kind === "adult" ? { x, y: 760, s: 1.5 } : { x, y: 900, s: 1.4 };
  return spec.kind === "adult" ? { x, y: 660, s: 1.7 } : { x, y: 930, s: 1.35 };
}

function twoCharacters(s: TwoCharactersScene, f: Frame, pal: BlocksPalette): string {
  const t = f.t;
  const L = slot("left", s.left, s.right);
  const R = slot("right", s.right, s.left);
  const arrive = 1;
  const settled = arrive + 0.7;
  const meet = pulse(t, settled, settled + 1.5, 0.12);
  const turnAt = Math.max(settled + 1.7, f.dur * 0.72);

  const disc = circle(
    CX,
    820,
    500 * clamp(spring(t, 1.8, 6), 0, 1.2) * (1 + beat(t - 1, 1, 6) * 0.012),
    pal.coral,
  );

  const rUp = clamp(spring(t - 0.35, 1.8, 6), 0, 1.3);
  const rPose = idlePose(t, f.seed + 7, s.right);
  const rj = jump(t, settled + 0.1, 40);
  rPose.lookX = -meet * 0.9;
  rPose.lookY = (s.right.holds === "book" ? (1 - meet) * 0.9 : 0) - meet * 0.5;
  rPose.lively = meet;
  rPose.tilt = -meet * 6;
  rPose.hop += rj.hop;
  rPose.stretch *= rj.stretch;
  const right = g(
    { x: R.x, y: lerp(R.y + 1000, R.y, rUp), s: R.s },
    blockCharacter(s.right.kind, rPose, pal, pal.yellow),
  );

  // The one on the left drops in beside them and lands with a squash.
  const fall = clamp(spring(t - arrive, 1.7, 5.5), 0, 1.3);
  const lPose = idlePose(t, f.seed + 23, s.left);
  const arrived = seg(t, arrive + 0.3, arrive + 0.4);
  lPose.lookX = arrived * 0.85;
  lPose.lookY = arrived * lerp(0.45, 0.9, seg(t, settled + 1.6, settled + 1.75));
  lPose.lively = meet * 0.8;
  lPose.tilt = arrived * 5;
  lPose.stretch *= lerp(1.14, 1, clamp(fall)) - (fall > 1 ? (fall - 1) * 0.5 : 0);
  const left =
    t < arrive
      ? ""
      : g(
          { x: L.x, y: lerp(L.y - 1500, L.y, fall), s: L.s },
          blockCharacter(s.left.kind, lPose, pal, pal.blue),
        );

  let books = "";
  const holders: Array<{ x: number; y: number; delay: number }> = [];
  if (s.right.holds === "book") holders.push({ x: R.x, y: R.y + 300, delay: 0.95 });
  if (s.left.holds === "book") holders.push({ x: L.x, y: L.y + 380, delay: arrive + 0.6 });
  holders.forEach(h => {
    const open = clamp(spring(t - h.delay, 2.4, 8), 0, 1.15);
    const turn = ease.inOutQuart(seg(t, turnAt, turnAt + 0.32));
    books += fade(
      seg(t, h.delay, h.delay + 0.05),
      g(
        { x: h.x, y: h.y + rj.hop * 0.5 - beat(t, 1, 5) * 3, s: holders.length > 1 ? 1.15 : 1.4 },
        blockBook(open, turn, pal),
      ),
    );
  });
  return shake(t, arrive + 0.28, rect(0, 0, W, H, pal.bg) + disc + left + right + books);
}

// ---- calendar --------------------------------------------------------------

function calendar(s: CalendarScene, f: Frame, pal: BlocksPalette): string {
  const t = f.t;
  const pages = [...daysBefore(s.day), s.day];
  const flips = pages.length - 1;
  const flipStart = 0.9;
  const flipGap = 0.45;
  const landed = flipStart + flips * flipGap;

  let current = 0;
  let flap = 1;
  for (let k = 0; k < flips; k++) {
    const p = seg(t, flipStart + k * flipGap, flipStart + k * flipGap + 0.2);
    if (p <= 0) break;
    // A split-flap board: the page squeezes shut, swaps, and snaps open.
    current = p < 0.5 ? k : k + 1;
    flap = p >= 1 ? 1 : Math.abs(1 - p * 2);
  }
  const fitted = fit(pages[current], 540, 1, display(232), 100, f.measure);
  const pop =
    t >= landed + 0.2 ? lerp(1.25, 1, clamp(spring(t - landed - 0.2, 2.4, 8), 0, 1.2)) : 1;
  const day = `<g transform="translate(0 280) scale(${n(pop)} ${n(Math.max(0.03, flap) * pop)})">${textEl(pages[current], 0, fitted.size * 0.36, display(fitted.size), pal.ink)}</g>`;

  const headIn = clamp(spring(t, 2, 7), 0, 1.2);
  const bodyIn = clamp(spring(t - 0.18, 2, 7), 0, 1.2);
  const bump = 1 + beat(t - landed - 0.2, 1, 6) * 0.025 * (t > landed + 0.2 ? 1 : 0);
  const cal = g(
    { x: CX, y: 370, s: bump },
    g(
      { y: lerp(1700, 0, bodyIn) },
      rect(-296, 174, 640, 560, pal.ink) +
        rect(-320, 150, 640, 560, pal.yellow) +
        g({ y: 150 }, day),
    ) + g({ y: lerp(-700, 0, headIn) }, rect(-320, 0, 640, 150, pal.coral)),
  );

  // One line when it fits at a readable size. Two lines are set smaller and sit on the same
  // bottom edge, so the second never slips under the caption band.
  const oneLine = fit(s.headline, 900, 1, display(118), 84, f.measure);
  const head = oneLine.fits ? oneLine : fit(s.headline, 900, 2, display(88), 60, f.measure);
  const lh = head.size * 1.1;
  const headline = linesEl(
    head.lines,
    CX,
    1228 - (head.lines.length - 1) * lh + head.size * 0.35,
    lh,
    display(head.size),
    pal.white,
    f.measure,
    punch(t, landed + 0.35, 0.12),
  );
  return shake(t, landed + 0.2, backdrop(f, pal) + cal + headline);
}

// ---- list ------------------------------------------------------------------

function list(s: ListScene, f: Frame, pal: BlocksPalette): string {
  const t = f.t;
  const title = fit(s.title, 900, 2, display(108), 60, f.measure);
  const titleH = title.size * 1.1;
  const count = s.items.length;
  const headH = title.lines.length * titleH + 70;
  const rowH = Math.min(260, (1070 - headH) / count);
  const start = 280 + (1070 - headH - rowH * count) / 2;
  let out =
    backdrop(f, pal) +
    linesEl(
      title.lines,
      CX,
      start + title.size * 0.82,
      titleH,
      display(title.size),
      pal.white,
      f.measure,
      punch(t, 0.1),
    );
  const top = start + headH;
  const gap = Math.min(1, Math.max(0.45, (f.dur - 2) / count));
  const colors = [pal.yellow, pal.coral, pal.blue];
  s.items.forEach((item, i) => {
    const at = 0.6 + i * gap;
    if (t < at) return;
    const e = clamp(spring(t - at, 2, 7), 0, 1.2);
    const cy = top + rowH * (i + 0.5);
    const barH = rowH - 34;
    const fitted = fit(item, 640, 2, body(60), 40, f.measure);
    const lh = fitted.size * 1.18;
    const first = cy - ((fitted.lines.length - 1) * lh) / 2 + fitted.size * 0.35;
    let lines = "";
    fitted.lines.forEach((line, k) => {
      lines += textEl(line, 130 + barH, first + k * lh, body(fitted.size), pal.ink, "start");
    });
    const isNewest = i === count - 1 || t < at + gap;
    const nudge = isNewest ? beat(t - at, 0.8, 6) * 10 : 0;
    const numFont = display(Math.min(70, barH * 0.5));
    out += g(
      { x: lerp(-1100, 0, e) + nudge },
      rect(102, cy - barH / 2 + 14, 900, barH, pal.ink) +
        rect(90, cy - barH / 2, 900, barH, colors[i % 3]) +
        rect(90, cy - barH / 2, barH, barH, pal.ink) +
        textEl(String(i + 1), 90 + barH / 2, cy + numFont.size * 0.35, numFont, pal.white) +
        lines,
    );
  });
  return out;
}

// ---- quote -----------------------------------------------------------------

function quote(s: QuoteScene, f: Frame, pal: BlocksPalette): string {
  const t = f.t;
  const fitted = fit(s.text, 760, 7, body(84), 46, f.measure);
  const lh = fitted.size * 1.25;
  const cardH = fitted.lines.length * lh + 260;
  const cy = 800;
  const inP = clamp(spring(t, 1.9, 6.5), 0, 1.2);
  const off = 30 * clamp(spring(t - 0.35, 2.4, 8), 0, 1.3) + beat(t - 1, 1.2, 6) * 6;
  const card =
    rect(-450 + off, -cardH / 2 + off, 900, cardH, pal.yellow) +
    rect(-450, -cardH / 2, 900, cardH, pal.coral);
  const marks = g(
    { x: -340, y: -cardH / 2 - 10, s: clamp(spring(t - 0.4, 2.4, 7), 0, 1.3) },
    textEl("\u201C", 0, 250, display(380), pal.yellow),
  );
  let lines = "";
  fitted.lines.forEach((line, i) => {
    const at = 0.7 + i * 0.22;
    if (t < at) return;
    const e = clamp(spring(t - at, 2.2, 9), 0, 1.1);
    lines += textEl(
      line,
      lerp(-140, 0, e),
      -cardH / 2 + 190 + i * lh + fitted.size * 0.35,
      body(fitted.size),
      pal.white,
    );
  });
  let by = "";
  if (s.attribution) {
    const at = 0.9 + fitted.lines.length * 0.22;
    if (t >= at) {
      const font = body(46);
      const text = wrap(s.attribution, 700, font, f.measure)[0] ?? "";
      const w = f.measure(text, font) + 70;
      const e = clamp(spring(t - at, 2.2, 8), 0, 1.2);
      by = g(
        { x: 450 - w / 2 - 30, y: cardH / 2 + 10, s: e, r: -3 },
        rect(-w / 2, -48, w, 96, pal.ink) + textEl(text, 0, font.size * 0.35, font, pal.white),
      );
    }
  }
  return backdrop(f, pal) + g({ x: CX, y: lerp(cy + 1500, cy, inP) }, card + marks + lines + by);
}

// ---- image -----------------------------------------------------------------

function image(s: ImageScene, f: Frame, pal: BlocksPalette): string {
  const t = f.t;
  const cy = s.headline ? 700 : 790;
  const openP = clamp(spring(t - 0.1, 1.9, 7), 0, 1.15);
  const clip = f.uid("img");
  const zoom = lerp(1.16, 1.02, seg(t, 0, f.dur));
  const off = 34 * clamp(spring(t - 0.45, 2.4, 8), 0, 1.3);
  const spins = Math.floor(Math.max(0, t - 0.8) / 1.3);
  const quarter = (spins + clamp(spring(Math.max(0, t - 0.8) - spins * 1.3, 2.2, 8), 0, 1.2)) * 90;
  const photo = `<clipPath id="${clip}"><rect x="${n(-380 * openP)}" y="-380" width="${n(760 * openP)}" height="760"/></clipPath><g clip-path="url(#${clip})"><image href="${esc(s.src)}" x="-380" y="-380" width="760" height="760" preserveAspectRatio="xMidYMid slice" transform="scale(${n(zoom)})"/></g>`;
  let out =
    backdrop(f, pal) +
    g(
      { x: CX, y: cy },
      rect(-380 * openP + off, -380 + off, 760 * openP, 760, pal.yellow) +
        photo +
        fade(
          seg(t, 0.8, 0.85),
          g({ x: -380, y: -380, r: quarter }, rect(-70, -70, 140, 140, pal.coral)),
        ),
    );
  if (s.headline) {
    const fitted = fit(s.headline, 880, 2, display(84), 52, f.measure);
    const lh = fitted.size * 1.1;
    out += linesEl(
      fitted.lines,
      CX,
      1275 - ((fitted.lines.length - 1) * lh) / 2 + fitted.size * 0.35,
      lh,
      display(fitted.size),
      pal.white,
      f.measure,
      punch(t, 0.8),
    );
  }
  return out;
}

// ---- call to action --------------------------------------------------------

function callToAction(s: CallToActionScene, f: Frame, pal: BlocksPalette): string {
  const t = f.t;
  const head = fit(s.headline, 900, 3, display(146), 74, f.measure);
  const lh = head.size * 1.08;
  const headTop = 360;
  let out =
    backdrop(f, pal) +
    linesEl(
      head.lines,
      CX,
      headTop + head.size * 0.82,
      lh,
      display(head.size),
      pal.white,
      f.measure,
      punch(t, 0.15, 0.12),
    );
  const btnY = Math.max(headTop + head.lines.length * lh + 250, 1000);
  const btnAt = 0.9;
  if (t >= btnAt) {
    const action = fit(s.action, 600, 1, display(84), 44, f.measure);
    const tw = f.measure(s.action, display(action.size));
    const bw = Math.max(560, tw + 300);
    const e = clamp(spring(t - btnAt, 2, 7), 0, 1.2);
    const press = beat(t - btnAt - 0.6, 1.1, 5) * (t > btnAt + 0.6 ? 14 : 0);
    const arrowX = bw / 2 - 115 + beat(t - btnAt - 0.6, 1.1, 4) * (t > btnAt + 0.6 ? 18 : 0);
    out += g(
      { x: CX, y: btnY, s: e },
      rect(-bw / 2 + 22, -84, bw, 212, pal.coral) +
        g(
          { x: press, y: press },
          rect(-bw / 2, -106, bw, 212, pal.yellow) +
            textEl(
              s.action,
              -bw / 2 + 60,
              action.size * 0.35,
              display(action.size),
              pal.ink,
              "start",
            ) +
            g(
              { x: arrowX, s: 1.3 },
              stroke(
                "M -34 0 L 30 0 M 4 -28 L 32 0 L 4 28",
                pal.ink,
                13,
                'stroke-linecap="square" stroke-linejoin="miter"',
              ),
            ),
        ),
    );
  }
  if (s.detail) {
    const d = fit(s.detail, 880, 2, body(62), 40, f.measure);
    out += linesEl(
      d.lines,
      CX,
      btnY + 230,
      d.size * 1.22,
      body(d.size),
      pal.blue,
      f.measure,
      punch(t, btnAt + 0.6, 0.06),
    );
  }
  return out;
}

// ---- caption ---------------------------------------------------------------

function captionLayout(scene: Scene, measure: Measure) {
  const fitted = fit(scene.caption, W - 180, 2, body(68), 46, measure);
  const lineH = fitted.size * 1.22;
  const textH = fitted.lines.length * lineH + 60;
  return { y: CAPTION_BOTTOM - textH, textH, fitted, lineH };
}

function caption(scene: Scene, f: Frame, pal: BlocksPalette): string {
  if (!scene.caption.trim()) return "";
  const t = f.t - (f.isFirst ? 0.3 : 0.05);
  if (t < 0) return "";
  const lay = captionLayout(scene, f.measure);
  const up = clamp(spring(t, 2.2, 8), 0, 1.15);
  const down = f.isLast ? 0 : ease.inCubic(seg(f.t, f.end - 0.26, f.end - 0.04));
  const text = linesEl(
    lay.fitted.lines,
    CX,
    lay.y + 30 + lay.lineH / 2 + lay.fitted.size * 0.35,
    lay.lineH,
    body(lay.fitted.size),
    pal.ink,
    f.measure,
    punch(t, 0.16, 0.07),
  );
  const travel = H - lay.y + 60;
  const step = Math.floor(f.t / 0.5);
  const slide = (step + clamp(spring(f.t - step * 0.5, 2.6, 9), 0, 1.2)) * 60;
  let row = "";
  for (let k = -2; k < 12; k++)
    row += rect(
      k * 120 - (slide % 120),
      CAPTION_BOTTOM + 150,
      60,
      60,
      pal.ink,
      0,
      'opacity="0.13"',
    );
  // The band runs to the bottom edge; the words sit in the part apps leave clear.
  return g(
    { y: lerp(travel, 0, up) + down * travel },
    rect(0, lay.y, W, H - lay.y + 200, pal.yellow) +
      rect(0, lay.y - 10, W, 10, pal.ink) +
      row +
      text,
  );
}

function captionBox(scene: Scene, measure: Measure) {
  const lay = captionLayout(scene, measure);
  return {
    x: 0,
    y: lay.y,
    w: W,
    h: lay.textH,
    fits: lay.fitted.fits,
    lines: lay.fitted.lines.length,
  };
}

const headBox = (x: number, y: number, s: number): Box => ({
  x: x - 95 * s,
  y: y - 200 * s,
  w: 190 * s,
  h: 215 * s,
});

function faces(scene: Scene): Box[] {
  if (scene.type === "oneCharacter") return [headBox(ONE.x, ONE.y, ONE.s)];
  if (scene.type === "twoCharacters") {
    const l = slot("left", scene.left, scene.right);
    const r = slot("right", scene.right, scene.left);
    return [headBox(l.x, l.y, l.s), headBox(r.x, r.y, r.s)];
  }
  return [];
}

function scene(s: Scene, f: Frame, pal: BlocksPalette): string {
  switch (s.type) {
    case "bigNumber":
      return bigNumber(s, f, pal);
    case "oneCharacter":
      return oneCharacter(s, f, pal);
    case "twoCharacters":
      return twoCharacters(s, f, pal);
    case "list":
      return list(s, f, pal);
    case "quote":
      return quote(s, f, pal);
    case "image":
      return image(s, f, pal);
    case "calendar":
      return calendar(s, f, pal);
    case "callToAction":
      return callToAction(s, f, pal);
  }
}

/** Three bars of colour slam across, and the next scene is there when they leave. */
function transition(a: string, b: string, p: number, _f: Frame, pal: BlocksPalette): string {
  const colors = [pal.coral, pal.yellow, pal.blue];
  const barH = H / 3;
  let bars = "";
  for (let i = 0; i < 3; i++) {
    const cover = ease.inOutQuart(seg(p, i * 0.07, 0.4 + i * 0.07));
    const leave = ease.inOutQuart(seg(p, 0.55 + i * 0.07, 0.93 + i * 0.07));
    const dir = i % 2 ? -1 : 1;
    const x = dir * (lerp(-W - 20, 0, cover) + leave * (W + 20));
    bars += rect(x - 4, i * barH - 2, W + 8, barH + 4, colors[i]);
  }
  return (p < 0.5 ? a : b) + bars;
}

export const blocksPack: StylePack<BlocksPalette> = {
  transitionSec: 0.6,
  palette,
  defs: () => "",
  scene,
  caption,
  captionBox,
  faces,
  transition,
};

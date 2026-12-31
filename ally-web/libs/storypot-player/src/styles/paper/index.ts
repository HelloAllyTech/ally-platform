import { FONT_BALOO } from "../../fonts/manifest";
import { blink, clamp, ease, lerp, pulse, seg } from "../../math";
import { circle, esc, fade, g, n, path, rect, stroke, wedge } from "../../svg";
import { fit, linesEl, textEl, wrap, type Font, type Measure, type WordState } from "../../text";
import {
  CAPTION_BOTTOM,
  H,
  SAFE,
  W,
  countUp,
  daysBefore,
  pickColor,
  type Frame,
  type StylePack,
} from "../pack";
import { paperBook, paperCharacter, type PaperPose, type PaperSkin } from "./character";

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
 * Soft paper shapes. Warm cut-card pieces with a faint shadow, round people,
 * slow easing, a gentle sway, and scenes that change like a sheet of paper
 * sliding up.
 */
export interface PaperPalette extends PaperSkin {
  bg: string;
  bgDeep: string;
  primary: string;
  secondary: string;
  accent: string;
}

const CX = W / 2;
const display = (size: number): Font => ({ family: FONT_BALOO, weight: 800, size });
const body = (size: number): Font => ({ family: FONT_BALOO, weight: 700, size });

function palette(sb: Storyboard): PaperPalette {
  return {
    bg: "#FFF3E4",
    bgDeep: "#FBE6CC",
    ink: "#2B1A14",
    hair: "#2B1A14",
    white: "#FFFFFF",
    page: "#F6EBDB",
    skinAdult: "#B87A55",
    skinChild: "#9A5B3C",
    primary: pickColor(sb.colors?.primary, "#C4502D"),
    secondary: pickColor(sb.colors?.secondary, "#2F5D50"),
    accent: pickColor(sb.colors?.accent, "#F2B33D"),
  };
}

const defs = (pal: PaperPalette): string =>
  `<defs><filter id="sp-sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="9" stdDeviation="9" flood-color="${pal.ink}" flood-opacity="0.17"/></filter></defs>`;
const shadow = (inner: string): string => `<g filter="url(#sp-sh)">${inner}</g>`;

/** Words that rise into place one after another. */
const rise =
  (t: number, start: number, gap = 0.1) =>
  (i: number): WordState => {
    const e = ease.outCubic(seg(t, start + i * gap, start + i * gap + 0.45));
    return { opacity: e, dy: (1 - e) * 36 };
  };

function backdrop(f: Frame, pal: PaperPalette): string {
  const t = f.t;
  return (
    rect(0, 0, W, H, pal.bg) +
    circle(110 + Math.sin(t * 0.5) * 22, 330 + Math.cos(t * 0.4) * 30, 250, pal.bgDeep) +
    circle(1010 + Math.cos(t * 0.45) * 26, 1230 + Math.sin(t * 0.5) * 34, 330, pal.bgDeep)
  );
}

function idlePose(t: number, seed: number, spec: CharacterSpec): PaperPose {
  const ph = (seed % 100) / 16;
  return {
    lookX: 0,
    lookY: 0,
    expression: spec.expression,
    lively: 0,
    blink: blink(t, seed),
    tilt: Math.sin(t * 0.8 + ph) * 1.8,
    bob: Math.sin(t * 2 + ph) * 2,
    breath: Math.sin(t * 2 + ph) * 0.5 + 0.5,
  };
}

/** A short shake of the head, as in a chuckle, starting at `at`. */
function chuckle(t: number, at: number): number {
  const d = t - at;
  if (d < 0 || d > 0.9) return 0;
  return -Math.abs(Math.sin(d * 13)) * 9 * (1 - d / 0.9);
}

/** Little bits of paper that float up from a book when its page turns. */
function sparks(t: number, at: number, x: number, y: number, pal: PaperPalette): string {
  const p = seg(t, at, at + 1.3);
  if (p <= 0 || p >= 1) return "";
  const colors = [pal.accent, pal.primary, pal.accent];
  let out = "";
  for (let k = 0; k < 3; k++) {
    const px = x + [-270, 270, -225][k] + Math.sin(p * 5 + k) * 14;
    const py = y - 40 - ease.outCubic(p) * (170 + k * 30);
    out += g({ x: px, y: py, r: p * 160 * (k % 2 ? -1 : 1) }, rect(-17, -17, 34, 34, colors[k], 8));
  }
  return fade(Math.sin(p * Math.PI), out);
}

// ---- big number ------------------------------------------------------------

function bigNumber(s: BigNumberScene, f: Frame, pal: PaperPalette): string {
  const t = f.t;
  const hasClock = s.icon === "clock";
  const start = hasClock ? 1.7 : 0.5;
  const shown = countUp(s.value, ease.outCubic(seg(t, start, start + 1.1)));
  const label = s.unit ? `${shown} ${s.unit}` : shown;
  const full = s.unit ? `${s.value} ${s.unit}` : s.value;
  const fitted = fit(full, 900, 1, display(210), 90, f.measure);
  const pop = ease.outBack(seg(t, start, start + 0.65), 2);
  const float = Math.sin(t * 1.4) * 5;
  let out = backdrop(f, pal);

  if (hasClock) {
    const numeric = parseFloat(s.value);
    const hours = Number.isFinite(numeric) && numeric > 0 && numeric <= 12 ? numeric : 2;
    const inP = ease.outBack(seg(t, 0, 0.85), 1.1);
    const sweep = ease.inOutCubic(seg(t, 0.5, 2.3));
    const tick = Math.floor(Math.max(0, t) * 2);
    const secA = (tick + ease.outBack(seg(Math.max(0, t) * 2 - tick, 0, 0.45), 2.6)) * 6;
    const hand = (deg: number, len: number, width: number, color: string) =>
      `<g transform="rotate(${n(deg)})">${stroke(`M 0 14 L 0 ${n(-len)}`, color, width)}</g>`;
    let marks = "";
    for (let k = 0; k < 12; k++) {
      marks += `<g transform="rotate(${k * 30})">${circle(0, -160, k % 3 === 0 ? 9 : 5, pal.ink, 'opacity="0.28"')}</g>`;
    }
    out += g(
      { x: CX, y: 640, s: inP * 1.22, r: lerp(-16, 0, inP) + Math.sin(t * 1.1) * 1.6 },
      shadow(circle(0, 0, 250, pal.accent)) +
        circle(0, 0, 192, pal.white) +
        path(wedge(180, sweep * hours * 30), pal.accent, 'opacity="0.42"') +
        marks +
        hand(sweep * hours * 30, 98, 22, pal.ink) +
        hand(sweep * hours * 360, 150, 16, pal.ink) +
        hand(secA, 162, 6, pal.primary) +
        circle(0, 0, 17, pal.ink),
    );
    out += fade(
      seg(t, start, start + 0.2),
      g({ x: CX, y: 1205 + float, s: pop }, textEl(label, 0, 0, display(fitted.size), pal.primary)),
    );
  } else {
    const inP = ease.outBack(seg(t, 0, 0.8), 1.2);
    let ring = "";
    for (let k = 0; k < 10; k++) {
      ring += `<g transform="rotate(${n(k * 36 + t * 14)})">${circle(0, -400, k % 2 ? 16 : 24, k % 2 ? pal.primary : pal.secondary)}</g>`;
    }
    out += g(
      { x: CX, y: 800, s: inP },
      shadow(circle(0, 0, 330, pal.accent)) + fade(seg(t, 0.4, 1), ring),
    );
    out += fade(
      seg(t, start, start + 0.2),
      g(
        { x: CX, y: 800 + fitted.size * 0.33 + float, s: pop },
        textEl(label, 0, 0, display(fitted.size), pal.ink),
      ),
    );
  }
  return out;
}

// ---- one character ---------------------------------------------------------

const ONE = { x: CX, y: 880, s: 1.85, bookY: 1215 };

function oneCharacter(s: OneCharacterScene, f: Frame, pal: PaperPalette): string {
  const t = f.t;
  const spec = s.character;
  const hasBook = spec.holds === "book";
  const beatAt = Math.max(2.6, f.dur * 0.5);
  const turn1 = Math.max(2, f.dur * 0.34);
  const turn2 = f.dur * 0.78;

  const sunUp = ease.outCubic(seg(t, 0.1, 1.9));
  const sun = circle(
    846 + sunUp * 14,
    lerp(900, 400, sunUp) + Math.sin(t * 0.9) * 9,
    118 * (1 + Math.sin(t * 1.7) * 0.03),
    pal.accent,
  );

  const hillY = lerp(520, 0, ease.outCubic(seg(t, -0.4, 0.6))) + Math.sin(t * 0.8) * 5;
  const hill = g(
    { y: hillY },
    shadow(
      path(
        "M -40 1300 C 180 1170 420 1160 610 1225 C 770 1280 900 1330 1000 1290 C 1045 1270 1068 1235 1120 1170 L 1120 2000 L -40 2000 Z",
        pal.secondary,
      ),
    ),
  );

  const up = ease.outBack(seg(t, 0.5, 1.5), 1.1);
  const lookUp = pulse(t, beatAt, beatAt + 1.7, 0.3);
  const reading = hasBook ? ease.inOutSine(seg(t, 1.3, 1.9)) * (1 - lookUp) : 0;
  const pose = idlePose(t, f.seed, spec);
  pose.lookY = reading * 0.9 - lookUp * 0.25;
  pose.lively = lookUp;
  pose.tilt += lookUp * 4 - reading * 2;
  pose.bob += chuckle(t, beatAt + 0.2) + chuckle(t, beatAt + 3.1) * 0.6;
  const person = g(
    { x: ONE.x, y: lerp(ONE.y + 760, ONE.y, up), s: ONE.s, r: Math.sin(t * 0.9) * 1.2 },
    shadow(
      paperCharacter(spec.kind, pose, pal, spec.kind === "adult" ? pal.secondary : pal.primary),
    ),
  );

  let book = "";
  if (hasBook) {
    const open = ease.outCubic(seg(t, 1.2, 1.9));
    const turn = t < turn2 ? seg(t, turn1, turn1 + 0.7) : seg(t, turn2, turn2 + 0.7);
    const skinTone = spec.kind === "adult" ? pal.skinAdult : pal.skinChild;
    book =
      fade(
        seg(t, 1.1, 1.3),
        g(
          {
            x: ONE.x,
            y: ONE.bookY + Math.sin(t * 2) * 3 + (1 - open) * 30,
            s: ONE.s,
            r: Math.sin(t * 0.8) * 1,
          },
          shadow(paperBook(open, ease.inOutCubic(turn % 1), pal, pal.primary, skinTone)),
        ),
      ) +
      sparks(t, turn1 + 0.35, ONE.x, ONE.bookY - 110, pal) +
      sparks(t, turn2 + 0.35, ONE.x, ONE.bookY - 110, pal);
  }
  return rect(0, 0, W, H, pal.bg) + sun + person + hill + book;
}

// ---- two characters --------------------------------------------------------

const TABLE_Y = 1180;
function slot(side: "left" | "right", spec: CharacterSpec, other: CharacterSpec) {
  const x = side === "left" ? 372 : 724;
  if (spec.kind === other.kind)
    return spec.kind === "adult" ? { x, y: 740, s: 1.55 } : { x, y: 900, s: 1.42 };
  return spec.kind === "adult" ? { x, y: 650, s: 1.75 } : { x, y: 930, s: 1.38 };
}

function twoCharacters(s: TwoCharactersScene, f: Frame, pal: PaperPalette): string {
  const t = f.t;
  const L = slot("left", s.left, s.right);
  const R = slot("right", s.right, s.left);
  const arrive = 0.9;
  const settled = arrive + 1.4;
  const meet = pulse(t, settled - 0.1, settled + 1.5, 0.3);
  const turnAt = Math.max(settled + 1.4, f.dur * 0.72);

  const tableUp = ease.outCubic(seg(t, -0.44, 0.3));
  const table = g({ y: lerp(800, 0, tableUp) }, shadow(rect(-20, TABLE_Y, W + 40, H, pal.accent)));

  // The one on the right is already there, reading.
  const rUp = ease.outBack(seg(t, 0.25, 1.15), 1.1);
  const rPose = idlePose(t, f.seed + 7, s.right);
  const rReads = s.right.holds === "book" ? 1 - meet : 0;
  rPose.lookX = -meet * 0.9;
  rPose.lookY = rReads * 0.9 - meet * 0.55;
  rPose.lively = meet;
  rPose.tilt += -meet * 5;
  rPose.bob += chuckle(t, settled + 0.15);
  const right = g(
    { x: R.x, y: lerp(R.y + 700, R.y, rUp), s: R.s },
    shadow(paperCharacter(s.right.kind, rPose, pal, pal.primary)),
  );

  // The one on the left comes in and sits down beside them.
  const walk = ease.outCubic(seg(t, arrive, arrive + 1));
  const sit = ease.inOutCubic(seg(t, arrive + 0.8, arrive + 1.4));
  const lPose = idlePose(t, f.seed + 23, s.left);
  const atBook = ease.inOutSine(seg(t, settled + 1.5, settled + 2));
  lPose.lookX = walk * 0.85;
  lPose.lookY = walk * lerp(0.45, 0.9, atBook);
  lPose.lively = meet * 0.8;
  lPose.tilt += lerp(7, 4, sit) * walk;
  const left = g(
    {
      x: lerp(-320, L.x, walk),
      y: L.y - 70 * (1 - sit) + 30 * Math.sin(sit * Math.PI),
      s: L.s,
      r: (1 - walk) * -6,
    },
    shadow(paperCharacter(s.left.kind, lPose, pal, pal.secondary)),
  );

  let books = "";
  const holders: Array<{ x: number; spec: CharacterSpec; delay: number }> = [];
  if (s.right.holds === "book") holders.push({ x: R.x, spec: s.right, delay: 0.9 });
  if (s.left.holds === "book") holders.push({ x: L.x, spec: s.left, delay: arrive + 1.2 });
  holders.forEach(h => {
    const open = ease.outCubic(seg(t, h.delay, h.delay + 0.7));
    const turn = ease.inOutCubic(seg(t, turnAt, turnAt + 0.7));
    const scale = holders.length > 1 ? 1.2 : 1.45;
    books +=
      fade(
        seg(t, h.delay - 0.1, h.delay + 0.1),
        g(
          { x: h.x, y: TABLE_Y + 15 + Math.sin(t * 2) * 2 + (1 - open) * 24, s: scale },
          shadow(
            paperBook(
              open,
              turn,
              pal,
              pal.primary,
              h.spec.kind === "adult" ? pal.skinAdult : pal.skinChild,
            ),
          ),
        ),
      ) + sparks(t, turnAt + 0.35, h.x, TABLE_Y - 70, pal);
  });
  return rect(0, 0, W, H, pal.bg) + left + right + table + books;
}

// ---- calendar --------------------------------------------------------------

function calendar(s: CalendarScene, f: Frame, pal: PaperPalette): string {
  const t = f.t;
  const pages = [...daysBefore(s.day), s.day];
  const flips = pages.length - 1;
  const flipStart = 0.75;
  const flipGap = 0.45;
  const landed = flipStart + flips * flipGap;

  const drop = ease.outCubic(seg(t, 0, 0.75));
  const swing =
    10 * Math.exp(-2.4 * Math.max(0, t)) * Math.cos(2 * Math.PI * 1.1 * t) +
    Math.sin(t * 1.3) * 0.9;
  const label = (text: string) => {
    const fitted = fit(text, 560, 1, display(250), 110, f.measure);
    return textEl(text, 0, 455 + fitted.size * 0.33, display(fitted.size), pal.ink);
  };
  const sheet = (text: string, sy: number, shade: number) =>
    `<g transform="translate(0 185) scale(1 ${n(Math.max(0.02, sy))}) translate(0 -185)">${rect(-346, 185, 692, 511, pal.white)}${label(text)}${shade > 0 ? rect(-346, 185, 692, 511, pal.ink, 0, `opacity="${n(shade)}"`) : ""}</g>`;

  let current = 0;
  let flipP = 0;
  for (let k = 0; k < flips; k++) {
    const p = seg(t, flipStart + k * flipGap, flipStart + k * flipGap + 0.36);
    if (p >= 1) current = k + 1;
    else if (p > 0) {
      current = k;
      flipP = p;
      break;
    }
  }
  const under = current < pages.length - 1 ? sheet(pages[current + 1], 1, 0) : "";
  const top =
    flipP > 0
      ? sheet(pages[current], 1 - ease.inCubic(flipP), flipP * 0.25)
      : sheet(pages[current], 1, 0);
  const stamp = 1 + 0.1 * (1 - ease.outCubic(seg(t, landed, landed + 0.4))) * (t >= landed ? 1 : 0);

  const ringP = ease.inOutCubic(seg(t, landed + 0.25, landed + 0.95));
  const ringLen = 1500;
  const ring =
    ringP > 0
      ? `<ellipse cx="0" cy="442" rx="305" ry="150" fill="none" stroke="${pal.accent}" stroke-width="15" stroke-linecap="round" stroke-dasharray="${ringLen}" stroke-dashoffset="${n(ringLen * (1 - ringP))}" transform="rotate(-5 0 442)"/>`
      : "";
  const pins =
    stroke("M -190 -46 L -190 46", pal.ink, 17) + stroke("M 190 -46 L 190 46", pal.ink, 17);
  const card = shadow(rect(-350, 0, 700, 700, pal.white) + rect(-350, 0, 700, 185, pal.primary));
  const frame = `<rect x="-350" y="0" width="700" height="700" fill="none" stroke="${pal.ink}" stroke-width="8"/>`;
  const cal = `<g transform="translate(${CX} ${n(lerp(-900, 330, drop))}) rotate(${n(swing)})">${card}<g transform="translate(0 442) scale(${n(stamp)}) translate(0 -442)">${under}${top}</g>${rect(-350, 0, 700, 185, pal.primary)}${frame}${ring}${pins}</g>`;

  const fitted = fit(s.headline, 880, 2, display(122), 70, f.measure);
  const lineH = fitted.size * 1.08;
  const baseline = 1215 - ((fitted.lines.length - 1) * lineH) / 2 + fitted.size * 0.33;
  const headline = linesEl(
    fitted.lines,
    CX,
    baseline + Math.sin(t * 1.5) * 3,
    lineH,
    display(fitted.size),
    pal.secondary,
    f.measure,
    rise(t, landed + 0.3, 0.12),
  );
  return backdrop(f, pal) + cal + headline;
}

// ---- list ------------------------------------------------------------------

function list(s: ListScene, f: Frame, pal: PaperPalette): string {
  const t = f.t;
  const title = fit(s.title, 880, 2, display(112), 64, f.measure);
  const titleH = title.size * 1.08;
  const count = s.items.length;
  const headH = title.lines.length * titleH + 80;
  const rowH = Math.min(270, (1090 - headH) / count);
  const start = 280 + (1090 - headH - rowH * count) / 2;
  let out =
    backdrop(f, pal) +
    linesEl(
      title.lines,
      CX,
      start + title.size * 0.8,
      titleH,
      display(title.size),
      pal.ink,
      f.measure,
      rise(t, 0.1),
    );
  const top = start + headH;
  const gap = Math.min(1.1, Math.max(0.5, (f.dur - 2) / count));
  const colors = [pal.primary, pal.secondary, pal.accent];
  s.items.forEach((item, i) => {
    const at = 0.7 + i * gap;
    const e = ease.outCubic(seg(t, at, at + 0.55));
    const cy = top + rowH * (i + 0.5);
    const isNewest = t >= at && (i === count - 1 || t < at + gap);
    const bulletS =
      ease.outBack(seg(t, at, at + 0.5), 2.2) *
      (1 + (isNewest ? Math.sin((t - at) * 4) * 0.05 : 0));
    const tick = ease.outCubic(seg(t, at + 0.3, at + 0.65));
    const font = body(70);
    const fitted = fit(item, 700, 2, font, 46, f.measure);
    const lh = fitted.size * 1.15;
    const first = cy - ((fitted.lines.length - 1) * lh) / 2 + fitted.size * 0.33;
    let lines = "";
    fitted.lines.forEach((line, k) => {
      lines += textEl(line, 262, first + k * lh, body(fitted.size), pal.ink, "start");
    });
    out += fade(
      e,
      g(
        { x: (1 - e) * 90, y: Math.sin(t * 1.2 + i) * 2 },
        g(
          { x: 160, y: cy, s: bulletS, r: (1 - e) * -90 },
          shadow(circle(0, 0, 56, colors[i % 3])) +
            stroke(
              "M -23 2 L -7 19 L 25 -17",
              pal.white,
              11,
              `stroke-dasharray="70" stroke-dashoffset="${n(70 * (1 - tick))}"`,
            ),
        ) + lines,
      ),
    );
  });
  return out;
}

// ---- quote -----------------------------------------------------------------

function quote(s: QuoteScene, f: Frame, pal: PaperPalette): string {
  const t = f.t;
  const fitted = fit(s.text, 740, 7, body(92), 50, f.measure);
  const lh = fitted.size * 1.22;
  const textH = fitted.lines.length * lh;
  const cardH = textH + (s.attribution ? 300 : 210);
  const cy = 800;
  const inP = ease.outCubic(seg(t, 0, 0.8));
  const card = shadow(rect(-440, -cardH / 2, 880, cardH, "#FFFBF4", 10));
  const marks = g(
    {
      x: -330,
      y: -cardH / 2 + 40,
      s: ease.outBack(seg(t, 0.35, 0.95), 2.4),
      r: -6 + Math.sin(t * 1.3) * 2,
    },
    textEl("\u201C", 0, 150, display(330), pal.primary),
  );
  let lines = "";
  fitted.lines.forEach((line, i) => {
    const e = ease.outCubic(seg(t, 0.7 + i * 0.32, 1.2 + i * 0.32));
    lines += fade(
      e,
      textEl(
        line,
        0,
        -cardH / 2 + 150 + i * lh + fitted.size * 0.33 + (1 - e) * 26,
        body(fitted.size),
        pal.ink,
      ),
    );
  });
  let by = "";
  if (s.attribution) {
    const at = 0.9 + fitted.lines.length * 0.32;
    const e = ease.outCubic(seg(t, at, at + 0.5));
    const font = body(50);
    const text = wrap(s.attribution, 720, font, f.measure)[0] ?? "";
    const w = f.measure(text, font);
    const y = cardH / 2 - 78;
    by =
      fade(e, textEl(text, 0, y, font, pal.secondary)) +
      stroke(`M ${n(-w / 2)} ${n(y + 24)} L ${n(-w / 2 + w * e)} ${n(y + 24)}`, pal.accent, 9);
  }
  return (
    backdrop(f, pal) +
    g(
      { x: CX, y: lerp(cy + 500, cy, inP), r: lerp(-7, -1.2, inP) + Math.sin(t * 0.9) * 0.7 },
      card + marks + lines + by,
    )
  );
}

// ---- image -----------------------------------------------------------------

function image(s: ImageScene, f: Frame, pal: PaperPalette): string {
  const t = f.t;
  const cy = s.headline ? 690 : 780;
  const inP = ease.outCubic(seg(t, 0, 0.85));
  const clip = f.uid("img");
  const zoom = 1 + 0.12 * seg(t, 0, f.dur);
  const photo = `<clipPath id="${clip}"><rect x="-340" y="-410" width="680" height="680"/></clipPath><g clip-path="url(#${clip})"><image href="${esc(s.src)}" x="-340" y="-410" width="680" height="680" preserveAspectRatio="xMidYMid slice" transform="translate(${n(Math.sin(t * 0.3) * 10)} -70) scale(${n(zoom)}) translate(0 70)"/></g>`;
  const tape = (x: number, r: number) =>
    g({ x, y: -448, r }, rect(-85, -24, 170, 48, pal.accent, 0, 'opacity="0.85"'));
  const frame = shadow(rect(-380, -450, 760, 900, pal.white, 6));
  let out =
    backdrop(f, pal) +
    g(
      { x: CX, y: lerp(-700, cy, inP), r: lerp(-11, -2.5, inP) + Math.sin(t * 0.9) * 0.8 },
      frame + photo + tape(-250, -8) + tape(250, 6),
    );
  if (s.headline) {
    const fitted = fit(s.headline, 860, 2, display(84), 54, f.measure);
    const lh = fitted.size * 1.08;
    out += linesEl(
      fitted.lines,
      CX,
      1290 - ((fitted.lines.length - 1) * lh) / 2 + fitted.size * 0.33,
      lh,
      display(fitted.size),
      pal.ink,
      f.measure,
      rise(t, 0.9),
    );
  }
  return out;
}

// ---- call to action --------------------------------------------------------

function callToAction(s: CallToActionScene, f: Frame, pal: PaperPalette): string {
  const t = f.t;
  const head = fit(s.headline, 880, 3, display(140), 76, f.measure);
  const lh = head.size * 1.05;
  const headTop = 380;
  let out =
    backdrop(f, pal) +
    linesEl(
      head.lines,
      CX,
      headTop + head.size * 0.8,
      lh,
      display(head.size),
      pal.ink,
      f.measure,
      rise(t, 0.15, 0.12),
    );
  const btnY = Math.max(headTop + head.lines.length * lh + 380, 1010);
  const btnAt = 0.9;
  const action = fit(s.action, 700, 1, display(92), 48, f.measure);
  const bw = Math.max(520, f.measure(s.action, display(action.size)) + 190);
  const pop = ease.outBack(seg(t, btnAt, btnAt + 0.6), 1.8);
  const breathe = 1 + Math.max(0, Math.sin((t - btnAt) * 3.2)) * 0.035 * (t > btnAt + 0.6 ? 1 : 0);
  out += fade(
    seg(t, btnAt, btnAt + 0.15),
    g(
      { x: CX, y: btnY, s: pop * breathe, r: -1.5 },
      shadow(rect(-bw / 2, -106, bw, 212, pal.primary, 106)) +
        textEl(s.action, 0, action.size * 0.33, display(action.size), pal.white),
    ),
  );
  const arrowIn = ease.outCubic(seg(t, btnAt + 0.4, btnAt + 0.9));
  const hop = Math.abs(Math.sin((t - btnAt) * 3.2)) * 26;
  out += fade(
    arrowIn,
    g(
      { x: CX, y: btnY - 250 + hop - (1 - arrowIn) * 60, r: 4, s: 1.25 },
      shadow(path("M -26 -80 L 26 -80 L 26 -6 L 62 -6 L 0 70 L -62 -6 L -26 -6 Z", pal.accent)),
    ),
  );
  if (s.detail) {
    const d = fit(s.detail, 860, 2, body(64), 42, f.measure);
    out += linesEl(
      d.lines,
      CX,
      btnY + 220,
      d.size * 1.2,
      body(d.size),
      pal.secondary,
      f.measure,
      rise(t, btnAt + 0.7, 0.06),
    );
  }
  return out;
}

// ---- caption ---------------------------------------------------------------

const CAP_W = W - SAFE.side * 2;
function captionLayout(scene: Scene, measure: Measure) {
  const fitted = fit(scene.caption, CAP_W - 80, 2, body(70), 48, measure);
  const lineH = fitted.size * 1.22;
  const h = fitted.lines.length * lineH + 50;
  return { x: SAFE.side, y: CAPTION_BOTTOM - h, w: CAP_W, h, fitted, lineH };
}

function caption(scene: Scene, f: Frame, pal: PaperPalette): string {
  if (!scene.caption.trim()) return "";
  const t = f.t - (f.isFirst ? 0.3 : 0.1);
  const lay = captionLayout(scene, f.measure);
  const inP = ease.outCubic(seg(t, 0, 0.4));
  const out = f.isLast ? 1 : 1 - seg(f.t, f.end - 0.32, f.end - 0.06);
  const font = body(lay.fitted.size);
  const text = linesEl(
    lay.fitted.lines,
    CX,
    lay.y + 25 + lay.lineH / 2 + lay.fitted.size * 0.33,
    lay.lineH,
    font,
    pal.white,
    f.measure,
    i => {
      const e = ease.outCubic(seg(t, 0.15 + i * 0.09, 0.45 + i * 0.09));
      return { opacity: e, dy: (1 - e) * 14 };
    },
  );
  const bar = `<g transform="rotate(${n(Math.sin(f.t * 0.9) * 0.35)} ${CX} ${n(lay.y + lay.h / 2)})">${shadow(rect(lay.x, lay.y, lay.w, lay.h, pal.ink, 5))}${text}</g>`;
  return fade(clamp(inP * out), g({ y: (1 - inP) * 44 }, bar));
}

function captionBox(scene: Scene, measure: Measure) {
  const lay = captionLayout(scene, measure);
  return {
    x: lay.x,
    y: lay.y,
    w: lay.w,
    h: lay.h,
    fits: lay.fitted.fits,
    lines: lay.fitted.lines.length,
  };
}

const headBox = (x: number, y: number, s: number): Box => ({
  x: x - 110 * s,
  y: y - 190 * s,
  w: 220 * s,
  h: 225 * s,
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

function scene(s: Scene, f: Frame, pal: PaperPalette): string {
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

/** The next scene slides up like a sheet of paper with a soft, wavy edge. */
function transition(a: string, b: string, p: number, f: Frame, pal: PaperPalette): string {
  const e = ease.inOutCubic(p);
  const y = lerp(H + 90, -90, e);
  const amp = 46 * Math.sin(Math.PI * e) + 10;
  const shift = e * 240;
  let d = `M -300 ${n(y)}`;
  for (let x = -300 + shift, i = 0; x < W + 300; x += 270, i++) {
    d += ` Q ${n(x + 135)} ${n(y + (i % 2 ? amp : -amp))} ${n(x + 270)} ${n(y)}`;
  }
  d += ` L ${W + 300} ${H + 200} L -300 ${H + 200} Z`;
  const id = f.uid("wipe");
  return `${a}<path d="${d}" fill="${pal.ink}" opacity="0.16" transform="translate(0 -16)"/><clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${b}</g>`;
}

export const paperPack: StylePack<PaperPalette> = {
  transitionSec: 0.8,
  palette,
  defs,
  scene,
  caption,
  captionBox,
  faces,
  transition,
};

import { circle, g, n, path, stroke } from "../../svg";

import type { CharacterKind, Expression } from "../../types";

/**
 * Paper people: a round head, a bowl of hair and a soft dome of a body, as if
 * cut from card. They are drawn here, from nothing, and look like no real person.
 * Everything is in units where the head is 100 across its radius, and the
 * origin is the top of the body.
 */
export interface PaperPose {
  /** Where the eyes point, each from -1 to 1. */
  lookX: number;
  lookY: number;
  expression: Expression;
  /** 0 to 1: how much a reaction is lifting the face right now. */
  lively: number;
  /** 1 open, 0 shut. */
  blink: number;
  /** Head tilt in degrees. */
  tilt: number;
  /** Head lift in units; negative is up. */
  bob: number;
  /** 0 to 1 through a breath. */
  breath: number;
}

export interface PaperSkin {
  ink: string;
  hair: string;
  skinAdult: string;
  skinChild: string;
  white: string;
  page: string;
}

const HEAD_Y = -72;

function mouth(pose: PaperPose, ink: string): string {
  const y = HEAD_Y + 44;
  const k = pose.lively;
  switch (pose.expression) {
    case "calm":
      return stroke(`M -18 ${n(y)} Q 0 ${n(y + 10 + 6 * k)} 18 ${n(y)}`, ink, 6.5);
    case "smile": {
      const w = 24 + 5 * k;
      return stroke(
        `M ${n(-w)} ${n(y - 2)} Q 0 ${n(y + 22 + 10 * k)} ${n(w)} ${n(y - 2)}`,
        ink,
        6.5,
      );
    }
    case "laugh": {
      const w = 27 + 4 * k;
      const d = 30 + 16 * k;
      const top = y - 8;
      return path(
        `M ${n(-w)} ${n(top)} H ${n(w)} C ${n(w)} ${n(top + d * 1.3)} ${n(-w)} ${n(top + d * 1.3)} ${n(-w)} ${n(top)} Z`,
        ink,
      );
    }
    case "surprised":
      return `<ellipse cx="0" cy="${n(y + 4)}" rx="${n(12 + 2 * k)}" ry="${n(15 + 5 * k)}" fill="${ink}"/>`;
  }
}

export function paperCharacter(
  kind: CharacterKind,
  pose: PaperPose,
  skin: PaperSkin,
  bodyColor: string,
): string {
  const face = kind === "adult" ? skin.skinAdult : skin.skinChild;
  const breathe = 1 + 0.014 * pose.breath;
  const body = g(
    { y: -4 * pose.breath, sx: breathe },
    path(
      "M -112 1200 L -112 118 C -112 40 -62 0 0 0 C 62 0 112 40 112 118 L 112 1200 Z",
      bodyColor,
    ),
  );

  const ex = pose.lookX * 7;
  const ey = pose.lookY * 5;
  const lid = Math.max(0.12, pose.blink);
  const eye = (side: number) =>
    `<ellipse cx="${n(side * 34 + ex)}" cy="${n(HEAD_Y + 6 + ey)}" rx="8.5" ry="${n(8.5 * lid)}" fill="${skin.ink}"/>`;
  const hair = path(
    `M -106 ${HEAD_Y} A 106 112 0 0 1 106 ${HEAD_Y} Q 106 ${HEAD_Y - 44} 0 ${HEAD_Y - 48} Q -106 ${HEAD_Y - 44} -106 ${HEAD_Y} Z`,
    skin.hair,
  );
  const head = `<g transform="translate(0 ${n(pose.bob - 4 * pose.breath)}) rotate(${n(pose.tilt)} 0 20)">${circle(0, HEAD_Y, 100, face)}${hair}${eye(-1)}${eye(1)}${mouth(pose, skin.ink)}</g>`;
  return body + head;
}

/**
 * An open book seen from the front. `open` runs 0 to 1 as it opens; `turn`
 * runs 0 to 1 as one page crosses from right to left. Origin is the middle.
 */
export function paperBook(
  open: number,
  turn: number,
  skin: PaperSkin,
  cover: string,
  hand: string,
): string {
  const o = Math.max(0.04, open);
  const outline = `stroke="${skin.ink}" stroke-width="7" stroke-linejoin="round"`;
  const page = "M 0 -38 C 40 -62 90 -60 130 -52 L 130 52 C 90 44 40 42 0 66 Z";
  const right = g({ sx: o }, path(page, skin.white, outline));
  const left = g({ sx: -o }, path(page, skin.white, outline));
  let turning = "";
  if (turn > 0.001 && turn < 0.999) {
    const sx = Math.cos(turn * Math.PI) * o;
    const lift = Math.sin(turn * Math.PI) * 16;
    turning = g({ y: -lift, sx: Math.abs(sx) < 0.03 ? 0.03 : sx }, path(page, skin.page, outline));
  }
  const coverShape = g({ sx: o }, path("M -120 46 L 120 46 L 120 82 Q 0 96 -120 82 Z", cover));
  const hands = o > 0.6 ? circle(-128 * o, 24, 19, hand) + circle(128 * o, 24, 19, hand) : "";
  return coverShape + left + right + turning + hands;
}

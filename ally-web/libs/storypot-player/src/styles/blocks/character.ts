import { circle, g, n, path, rect, stroke } from "../../svg";

import type { CharacterKind, Expression } from "../../types";

/**
 * Block people: a square head, a slab of hair and a slab of a body. They snap
 * and bounce where the paper people sway. Drawn here, from nothing, and they
 * look like no real person. The head is 180 units wide and the origin is the
 * top of the body.
 */
export interface BlockPose {
  lookX: number;
  lookY: number;
  expression: Expression;
  lively: number;
  /** 1 open, 0 shut. Block eyes snap shut; there is no half-way. */
  blink: number;
  tilt: number;
  /** Head lift in units; negative is up. */
  hop: number;
  /** 1 is at rest; above 1 is stretched tall, below is squashed. */
  stretch: number;
}

export interface BlockSkin {
  ink: string;
  white: string;
  skinAdult: string;
  skinChild: string;
}

function mouth(pose: BlockPose, ink: string): string {
  const y = -54;
  const k = pose.lively;
  switch (pose.expression) {
    case "calm":
      return rect(-18, y, 36, 8, ink);
    case "smile": {
      const r = 20 + 5 * k;
      return path(`M ${n(-r)} ${y} H ${n(r)} A ${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${y} Z`, ink);
    }
    case "laugh": {
      const r = 27 + 6 * k;
      return path(
        `M ${n(-r)} ${y - 4} H ${n(r)} A ${n(r)} ${n(r * 1.05)} 0 0 1 ${n(-r)} ${y - 4} Z`,
        ink,
      );
    }
    case "surprised":
      return rect(-14, y - 6, 28, 30 + 8 * k, ink);
  }
}

export function blockCharacter(
  kind: CharacterKind,
  pose: BlockPose,
  skin: BlockSkin,
  bodyColor: string,
): string {
  const face = kind === "adult" ? skin.skinAdult : skin.skinChild;
  const body = rect(-118, 0, 236, 1300, bodyColor);
  const ex = pose.lookX * 8;
  const ey = pose.lookY * 6;
  const eye = (side: number) =>
    pose.blink < 0.5
      ? rect(side * 36 + ex - 11, -96 + ey, 22, 6, skin.ink)
      : circle(side * 36 + ex, -94 + ey, 9.5, skin.ink);
  const hair = rect(-90, -196, 180, 80, skin.ink) + rect(-90, -118, 34, 28, skin.ink);
  const head = `<g transform="translate(0 ${n(pose.hop)}) rotate(${n(pose.tilt)} 0 -84)">${rect(-90, -176, 180, 186, face)}${hair}${eye(-1)}${eye(1)}${mouth(pose, skin.ink)}</g>`;
  return g({ sx: 2 - pose.stretch, sy: pose.stretch }, body + head);
}

/**
 * An open book made of two flat sheets and a dark spine. `open` runs 0 to 1;
 * `turn` runs 0 to 1 as a page snaps across. Origin is the middle.
 */
export function blockBook(open: number, turn: number, skin: BlockSkin): string {
  const o = Math.max(0.04, open);
  const page = "M 0 -34 L 128 -66 L 128 40 L 0 72 Z";
  const right = g({ sx: o }, path(page, skin.white));
  const left = g({ sx: -o }, path(page, skin.white));
  let turning = "";
  if (turn > 0.001 && turn < 0.999) {
    const sx = Math.cos(turn * Math.PI) * o;
    turning = g({ sx: Math.abs(sx) < 0.03 ? 0.03 : sx, y: -10 }, path(page, "#DCE6FB"));
  }
  return left + right + turning + stroke("M 0 -34 L 0 72", skin.ink, 7);
}

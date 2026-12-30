import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PIPELINE_DURATION, PIPELINE_EASE, PIPELINE_MOTION, stillness } from "../pipelineMotion";

const tokens = readFileSync(
  join(__dirname, "../../../../../../libs/design-system/src/generated/tokens.css"),
  "utf8",
);

/** `--ds-motion-fast: 140ms;` -> 0.14 (seconds, framer-motion's unit). */
const seconds = (name: string): number => {
  const match = new RegExp(`--ds-motion-${name}:\\s*([\\d.]+)ms`).exec(tokens);
  if (!match) throw new Error(`--ds-motion-${name} is not in tokens.css`);
  return Number(match[1]) / 1000;
};

/** `--ds-ease-standard: cubic-bezier(0.4, 0, 0.2, 1);` -> [0.4, 0, 0.2, 1]. */
const bezier = (name: string): number[] => {
  const match = new RegExp(`--ds-ease-${name}:\\s*cubic-bezier\\(([^)]+)\\)`).exec(tokens);
  if (!match) throw new Error(`--ds-ease-${name} is not in tokens.css`);
  return match[1].split(",").map(Number);
};

/**
 * The point of these is not that the numbers are right today: it is that they stay tied to the
 * design system. Transcribed tokens drift silently; this fails when the library retunes one.
 */
describe("pipelineMotion: tied to the design system's motion tokens", () => {
  it("uses the library's durations, in seconds", () => {
    expect(PIPELINE_DURATION.fast).toBeCloseTo(seconds("fast"));
    expect(PIPELINE_DURATION.base).toBeCloseTo(seconds("base"));
    expect(PIPELINE_DURATION.slow).toBeCloseTo(seconds("slow"));
    // Guards the unit: 220 instead of 0.22 would be a four-minute animation, not a broken build.
    expect(PIPELINE_DURATION.slow).toBeLessThan(1);
  });

  it("uses the library's curves, as four control points in order", () => {
    expect([...PIPELINE_EASE.standard]).toEqual(bezier("standard"));
    expect([...PIPELINE_EASE.liquid]).toEqual(bezier("liquid"));
  });

  it("never leaves a control point undefined, which would silently disable the easing", () => {
    Object.values(PIPELINE_EASE).forEach(points => {
      expect(points).toHaveLength(4);
      points.forEach(point => expect(Number.isFinite(point)).toBe(true));
    });
  });
});

describe("pipelineMotion: the named transitions", () => {
  // Duration tracks distance: a node recolouring is the smallest move on the tab, a bar sweeping
  // the rail the largest.
  it("scales duration with how far the thing travels", () => {
    expect(PIPELINE_MOTION.advance.duration).toBeLessThan(PIPELINE_MOTION.reorder.duration);
    expect(PIPELINE_MOTION.reorder.duration).toBeLessThan(PIPELINE_MOTION.railFill.duration);
  });

  it("leaves faster than it arrives", () => {
    expect(PIPELINE_MOTION.exit.duration).toBeLessThan(PIPELINE_MOTION.enter.duration);
  });

  it("lets arrivals decelerate into place, and keeps the standard curve for the rest", () => {
    expect(PIPELINE_MOTION.enter.ease).toEqual(PIPELINE_EASE.liquid);
    [PIPELINE_MOTION.advance, PIPELINE_MOTION.reorder, PIPELINE_MOTION.exit].forEach(transition => {
      expect(transition.ease).toEqual(PIPELINE_EASE.standard);
    });
  });

  it("makes the ambient loop the only transition that repeats", () => {
    expect(PIPELINE_MOTION.ambient.repeat).toBe(Infinity);
    [PIPELINE_MOTION.advance, PIPELINE_MOTION.reorder, PIPELINE_MOTION.enter].forEach(
      transition => {
        expect("repeat" in transition).toBe(false);
      },
    );
  });

  it("offers stillness as the reduced-motion stand-in, not a slowed-down animation", () => {
    expect(stillness.duration).toBe(0);
  });
});

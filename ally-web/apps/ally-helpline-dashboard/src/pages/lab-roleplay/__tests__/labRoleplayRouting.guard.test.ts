import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A Roleplay Lab roleplay can sit anywhere a roleplay can (Learn, a course, a case, a pathway,
 * "Next challenge"), but it plays on its own call screen. Only the shared start hook knows how
 * to send it there, so every start must go through `useStartSimulation`: a new screen that calls
 * the start endpoint itself, or opens the Simulation call screen by hand, would start a Lab
 * roleplay as a Simulation and the learner would see an error. This guard fails the build when
 * that happens.
 */
const SRC = join(__dirname, "..", "..", "..");

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === "__tests__" || name === "node_modules" ? [] : files(path);
    }
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });

const offenders = (pattern: RegExp, allowed: string[]) =>
  files(SRC)
    .map(path => relative(SRC, path))
    .filter(path => !allowed.includes(path))
    .filter(path => pattern.test(readFileSync(join(SRC, path), "utf8")));

describe("Lab roleplays are started only through the shared start hook", () => {
  it("calls the start endpoint only from useStartSimulation", () => {
    expect(offenders(/useStartSimulationMutation\s*\(/, ["hooks/useStartSimulation.ts"])).toEqual(
      [],
    );
  });

  it("opens the Simulation call screen only from useStartSimulation", () => {
    expect(offenders(/[`'"]\/simulation\/\$\{/, ["hooks/useStartSimulation.ts"])).toEqual([]);
  });
});

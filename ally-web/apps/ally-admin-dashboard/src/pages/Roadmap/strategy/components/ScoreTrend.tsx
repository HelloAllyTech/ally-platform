import React from "react";

import type { StrategyScorePoint } from "@types";

import { copy } from "../copy";
import { scoreDelta, sparklinePoints } from "../format";

const W = 120;
const H = 32;
const PAD = 5;

/**
 * The score by version as a small line (one series, so no legend: the label names it). A 2px line,
 * an 8px dot on the latest version, and a hover title on every version's larger hit target. The
 * version history below lists the same scores as text.
 */
export const ScoreTrend: React.FC<{ trend: StrategyScorePoint[] }> = ({ trend }) => {
  const points = sparklinePoints(trend, W, H);
  if (points.length < 2) return null;
  const delta = scoreDelta(trend);
  const last = points[points.length - 1];
  const summary = points.map(p => copy.document.trendPoint(p.point.version, p.point.score));
  return (
    <figure className="m-0 flex items-center gap-2">
      <svg
        width={W + PAD * 2}
        height={H + PAD * 2}
        viewBox={`${-PAD} ${-PAD} ${W + PAD * 2} ${H + PAD * 2}`}
        role="img"
        aria-label={`${copy.document.trend}: ${summary.join(", ")}`}
        className="overflow-visible text-primary-600"
      >
        <polyline
          points={points.map(p => `${p.x},${p.y}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle cx={last.x} cy={last.y} r={4} fill="currentColor" stroke="white" strokeWidth={2} />
        {points.map((p, i) => (
          <circle key={p.point.version} cx={p.x} cy={p.y} r={8} fill="transparent">
            <title>{summary[i]}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="text-xs text-typography-700">
        {copy.document.trend}
        {delta !== null && delta !== 0 && (
          <span className="ml-1 font-semibold text-typography-900">
            {delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
          </span>
        )}
      </figcaption>
    </figure>
  );
};

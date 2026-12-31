import React from "react";

import type { SuccessMeasureView } from "@api";

import { fill } from "../copy";
import { SUCCESS_MEASURE_COPY as c } from "../copy/successMeasure";
import { Group } from "../fields";

const n = (value: number) => value.toLocaleString("en-IN");

/** The big number: the rate when there is one, else the count. Booked always leads with entries. */
export const measureNumber = (view: SuccessMeasureView): string => {
  const w = view.thisWeek;
  if (!w.base && !w.count) return "—";
  if (view.measure === "booked") return n(w.count ?? 0);
  if (w.rate !== null) return `${w.rate}%`;
  return w.count === null ? "—" : n(w.count);
};

/** The line under the number: what it is out of. */
export const measureDetail = (view: SuccessMeasureView): string => {
  const w = view.thisWeek;
  const sessions = view.measure === "session_finished";
  if (!w.base && !w.count) return sessions ? c.noneSessions : c.none;
  if (view.measure === "booked") {
    return fill(w.rate === null ? c.bookedThin : c.booked, { base: n(w.base), rate: w.rate ?? 0 });
  }
  if (w.count === null) return fill(c.thinSessions, { base: n(w.base) });
  return fill(c.outOf, { count: n(w.count), base: n(w.base), unit: view.unit });
};

/** The change from last week: in points when both weeks have a rate, else last week's number. */
export const measureChange = (view: SuccessMeasureView): string | null => {
  if (view.change !== null) {
    return view.change === 0
      ? c.same
      : fill(view.change > 0 ? c.up : c.down, { n: Math.abs(view.change) });
  }
  const last = view.lastWeek;
  if (!last.base && !last.count) return null;
  const value =
    view.measure !== "booked" && last.rate !== null
      ? `${last.rate}%`
      : last.count === null
        ? null
        : n(last.count);
  return value === null ? null : fill(c.lastWeek, { value });
};

/**
 * Good Bots phase 2: the Scorecard leads with the good bot's success measure, what counts as a
 * good conversation for it: its name, this week's number, the change from last week and what
 * counts. Under 10 conversations a week it gives the count and says why there's no rate; while
 * nobody has picked one, the suggested measure is shown as suggested.
 */
export const SuccessMeasureCard: React.FC<{ view: SuccessMeasureView }> = ({ view }) => {
  const w = view.thisWeek;
  const change = measureChange(view);
  // The sessions line already says why there's no number; a week with nothing has its own line.
  const thinNote = view.thin && w.count !== null && (w.base > 0 || (w.count ?? 0) > 0);
  return (
    <Group title={c.title} testId="overview-success-measure">
      <div className="ally-score__measure">
        <p className="ally-label">
          {view.label}
          {/* FIX-14DEC 5: a real space, so it never reads "BOOKEDSUGGESTED". */}
          {view.suggested && " "}
          {view.suggested && (
            <span className="ally-badge ally-score__measure-tag">{c.suggestedTag}</span>
          )}
        </p>
        {view.available ? (
          <>
            <p className="ally-score__measure-number" data-testid="success-measure-number">
              {measureNumber(view)}
            </p>
            <p className="ds-type-body text-ds-ink-2">{measureDetail(view)}</p>
            {change && (
              <p
                className="ds-type-body-compact text-ds-muted"
                data-testid="success-measure-change"
              >
                {change}
              </p>
            )}
            {thinNote && (
              <p className="ds-type-body-compact text-ds-muted" data-testid="success-measure-thin">
                {c.thin}
              </p>
            )}
          </>
        ) : (
          <p className="ally-empty ds-type-body-compact">{c.notCounted}</p>
        )}
        <p className="ds-type-body-compact text-ds-muted">
          <span className="ally-label">{c.whatCounts}</span> {view.counts}
        </p>
        {view.suggested && view.why && (
          <p className="ds-type-body-compact text-ds-muted" data-testid="success-measure-suggested">
            {fill(c.suggested, { why: view.why })}
          </p>
        )}
      </div>
    </Group>
  );
};

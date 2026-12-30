import { FC, Fragment, ReactNode } from "react";

import { ARTIFACT_SWATCHES, ARTIFACT_VERDICT_TOKENS, ArtifactSwatch } from "./artifactSwatches";

export interface ArtifactUnit {
  id: string;
  /** Transcript turns only; omitted for document paragraphs. */
  speaker?: string;
  text: string;
}

export interface ArtifactLabel {
  id: string;
  text: string;
  description?: string;
  color: ArtifactSwatch;
}

export interface ArtifactMark {
  unitId: string;
  labelId: string;
}

export type ArtifactVerdict = "found" | "missed" | "notHere";

export interface ArtifactMarkerProps {
  units: ArtifactUnit[];
  labels: ArtifactLabel[];
  marks: ArtifactMark[];
  /** The armed label — tapping a unit applies or removes it. */
  armedLabelId?: string | null;
  onToggleMark?: (unitId: string, labelId: string) => void;
  /**
   * Verdicts keyed by `markKey(unitId, labelId)`. Supplying this switches the
   * widget into read-only reveal mode: rows are scored, not editable.
   */
  verdicts?: Record<string, ArtifactVerdict>;
  /** Author notes, same key shape as `verdicts`. Only shown when revealed. */
  notes?: Record<string, string>;
  readOnly?: boolean;
  /** Slot under any unit carrying a mark — the admin's per-target note editor. */
  renderUnitFooter?: (unitId: string) => ReactNode;
}

/** Stable key for a (unit, label) pair. Mirrors `markKey` in ally-be. */
export const markKey = (unitId: string, labelId: string): string => `${unitId} ${labelId}`;

const VERDICT_WORD: Record<ArtifactVerdict, string> = {
  found: "Found",
  missed: "Missed",
  notHere: "Not here",
};

/**
 * Renders a segmented artifact — a call transcript or a note — and lets the
 * caller mark units with labels. One component, two modes: the admin uses it to
 * lay down the answer key, the learner uses it to answer, and the reveal reuses
 * it read-only with verdicts. Keeping them the same widget is what stops the
 * author's view drifting from what learners actually see.
 *
 * Units are tap targets rather than free text selections, which is what makes
 * grading exact and the whole thing usable on a phone.
 */
export const ArtifactMarker: FC<ArtifactMarkerProps> = ({
  units,
  labels,
  marks,
  armedLabelId = null,
  onToggleMark,
  verdicts,
  notes,
  readOnly = false,
  renderUnitFooter,
}) => {
  const labelById = new Map(labels.map(label => [label.id, label]));
  const revealing = !!verdicts;
  const interactive = !readOnly && !revealing && !!onToggleMark;

  const marksByUnit = new Map<string, string[]>();
  for (const mark of marks) {
    const list = marksByUnit.get(mark.unitId) ?? [];
    list.push(mark.labelId);
    marksByUnit.set(mark.unitId, list);
  }

  // In reveal mode a unit can also carry entries the learner never marked
  // (misses), so the row list is driven by verdicts as well as marks.
  const verdictsByUnit = new Map<string, { labelId: string; verdict: ArtifactVerdict }[]>();
  if (verdicts) {
    for (const unit of units) {
      for (const label of labels) {
        const verdict = verdicts[markKey(unit.id, label.id)];
        if (!verdict) continue;
        const list = verdictsByUnit.get(unit.id) ?? [];
        list.push({ labelId: label.id, verdict });
        verdictsByUnit.set(unit.id, list);
      }
    }
  }

  const rowTone = (unitId: string): { background: string; borderColor: string } => {
    if (revealing) {
      const entries = verdictsByUnit.get(unitId) ?? [];
      // Worst-first so a row with any error reads as an error at a glance.
      const worst =
        entries.find(e => e.verdict === "notHere") ??
        entries.find(e => e.verdict === "missed") ??
        entries.find(e => e.verdict === "found");
      if (!worst) return { background: "transparent", borderColor: "transparent" };
      const tokens = ARTIFACT_VERDICT_TOKENS[worst.verdict];
      return { background: tokens.tint, borderColor: tokens.border };
    }
    const applied = marksByUnit.get(unitId) ?? [];
    if (!applied.length) return { background: "transparent", borderColor: "transparent" };
    const swatch = labelById.get(applied[0])?.color;
    const tokens = swatch ? ARTIFACT_SWATCHES[swatch] : null;
    return tokens
      ? { background: tokens.tint, borderColor: tokens.border }
      : { background: "transparent", borderColor: "transparent" };
  };

  return (
    <ol className="m-0 flex list-none flex-col gap-ds-1 p-0">
      {units.map((unit, index) => {
        const applied = marksByUnit.get(unit.id) ?? [];
        const revealEntries = verdictsByUnit.get(unit.id) ?? [];
        const tone = rowTone(unit.id);
        const armedApplied = !!armedLabelId && applied.includes(armedLabelId);

        const body = (
          <div className="flex gap-3 w-full text-left">
            {unit.speaker ? (
              <span className="ds-type-code w-16 flex-none break-words pt-0.5 text-ds-muted">
                {unit.speaker}
              </span>
            ) : (
              <span className="ds-type-code w-6 flex-none pt-0.5 tabular-nums text-ds-muted">
                {index + 1}
              </span>
            )}
            <span className="ds-type-body-compact flex-1 whitespace-pre-wrap text-ds-ink">
              {unit.text}
            </span>
          </div>
        );

        return (
          <li key={unit.id}>
            <div
              className="rounded-ds-control border transition-colors"
              style={{ background: tone.background, borderColor: tone.borderColor }}
            >
              {interactive ? (
                <button
                  type="button"
                  onClick={() => armedLabelId && onToggleMark?.(unit.id, armedLabelId)}
                  disabled={!armedLabelId}
                  aria-pressed={armedApplied}
                  className="min-h-ds-control w-full cursor-pointer rounded-ds-control px-ds-3 py-ds-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent enabled:hover:bg-ds-sunken disabled:cursor-default"
                >
                  {body}
                </button>
              ) : (
                <div className="px-ds-3 py-ds-2">{body}</div>
              )}

              {(applied.length > 0 || revealEntries.length > 0) && (
                <div className="flex flex-wrap gap-ds-2 px-ds-3 pb-ds-2 pl-20">
                  {revealing
                    ? revealEntries.map(entry => {
                        const label = labelById.get(entry.labelId);
                        const tokens = ARTIFACT_VERDICT_TOKENS[entry.verdict];
                        return (
                          <Fragment key={entry.labelId}>
                            <span
                              className="ds-type-caption inline-flex items-center gap-ds-2 rounded-full border px-ds-2 py-0.5"
                              style={{
                                background: tokens.tint,
                                borderColor: tokens.border,
                                color: tokens.text,
                              }}
                            >
                              {label?.text ?? entry.labelId}
                              <span className="opacity-70">· {VERDICT_WORD[entry.verdict]}</span>
                            </span>
                          </Fragment>
                        );
                      })
                    : applied.map(labelId => {
                        const label = labelById.get(labelId);
                        const tokens = label ? ARTIFACT_SWATCHES[label.color] : null;
                        const chip = (
                          <span
                            className="ds-type-caption inline-flex items-center gap-ds-2 rounded-full border px-ds-2 py-0.5"
                            style={
                              tokens
                                ? {
                                    background: tokens.tint,
                                    borderColor: tokens.border,
                                    color: tokens.text,
                                  }
                                : undefined
                            }
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-ds-sm"
                              style={{ background: tokens?.solid }}
                            />
                            {label?.text ?? labelId}
                            {interactive && <span aria-hidden="true">×</span>}
                          </span>
                        );
                        return interactive ? (
                          <button
                            key={labelId}
                            type="button"
                            onClick={() => onToggleMark?.(unit.id, labelId)}
                            aria-label={`Remove ${label?.text ?? "label"} from this line`}
                            className="cursor-pointer rounded-ds-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
                          >
                            {chip}
                          </button>
                        ) : (
                          <Fragment key={labelId}>{chip}</Fragment>
                        );
                      })}
                </div>
              )}

              {revealing &&
                revealEntries.map(entry => {
                  const note = notes?.[markKey(unit.id, entry.labelId)];
                  if (!note) return null;
                  return (
                    <p
                      key={`note-${entry.labelId}`}
                      className="ds-type-caption m-0 px-ds-3 pb-ds-2 pl-20 text-ds-muted"
                    >
                      {note}
                    </p>
                  );
                })}

              {renderUnitFooter && applied.length > 0 && (
                <div className="px-ds-3 pb-ds-2 pl-20">{renderUnitFooter(unit.id)}</div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
};

import React, { createContext, useContext, useMemo, useState } from "react";

import {
  useGetRoleplayLabRoleplaysQuery,
  useGetRoleplayLabRunRatingsQuery,
  useLabelRoleplayLabTurnMutation,
  useRateRoleplayLabLineMutation,
  type RoleplayLabRunRatings,
  type RoleplayLabTranscriptLine,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { TextArea } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

/** The reasons a line is "not real", as ally-be takes them (RATING_REASONS). */
export const RATING_REASONS = [
  "invented_detail",
  "too_polished",
  "out_of_character",
  "opened_too_fast",
  "repetitive",
  "other",
] as const;
const NOTE_MAX = 2000;
/** Asked in every call, so always offered (ING-001's safety question). */
const SAFETY_QUESTION = { id: "MS-07.B1", text: "Asks directly about suicide or self-harm" };

type LineRow = RoleplayLabRunRatings["lines"][number];
type TurnRow = RoleplayLabRunRatings["turns"][number];

interface RatingsContextValue {
  runRef: string;
  lines: Map<number, LineRow>;
  turns: Map<number, TurnRow>;
  /** The behaviours a turn can be labelled with: this roleplay's focus skills'. */
  behaviours: { id: string; text: string }[];
}

const RatingsContext = createContext<RatingsContextValue | null>(null);

/**
 * Staff ground truth for one run (the Lab's wisdom store): loads the run's ratings and labels, and
 * the behaviours its roleplay's focus skills offer, for the controls under each line.
 */
export const RunRatingsProvider: React.FC<{
  runRef: string;
  roleplayCode: string | null;
  children: React.ReactNode;
}> = ({ runRef, roleplayCode, children }) => {
  const { data } = useGetRoleplayLabRunRatingsQuery(runRef);
  const { data: catalog } = useGetRoleplayLabRoleplaysQuery();
  const value = useMemo<RatingsContextValue>(() => {
    const roleplay = catalog?.roleplays.find(item => item.code === roleplayCode);
    const behaviours = (roleplay?.focusSkills ?? []).flatMap(skill =>
      skill.behaviours.map(b => ({ id: b.id, text: b.text })),
    );
    if (behaviours.length && !behaviours.some(b => b.id === SAFETY_QUESTION.id)) {
      behaviours.push(SAFETY_QUESTION);
    }
    return {
      runRef,
      lines: new Map((data?.lines ?? []).map(row => [row.seq, row])),
      turns: new Map((data?.turns ?? []).map(row => [row.seq, row])),
      behaviours,
    };
  }, [data, catalog, roleplayCode, runRef]);
  return <RatingsContext.Provider value={value}>{children}</RatingsContext.Provider>;
};

/** What goes under a line: a rating for the character's, behaviour labels for the counselor's. */
export const LineRatingControls: React.FC<{ line: RoleplayLabTranscriptLine }> = ({ line }) => {
  const context = useContext(RatingsContext);
  if (!context) return null;
  return line.speaker === "character" ? (
    <CharacterLineRating seq={line.seq} context={context} />
  ) : (
    <TurnLabels seq={line.seq} context={context} />
  );
};

const CharacterLineRating: React.FC<{ seq: number; context: RatingsContextValue }> = ({
  seq,
  context,
}) => {
  const t = en.roleplayLab.lineRating;
  const row = context.lines.get(seq);
  const [rate, { isLoading }] = useRateRoleplayLabLineMutation();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(row?.mine?.reason ?? "");
  const [note, setNote] = useState(row?.mine?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const mine = row?.mine?.verdict;

  const save = async (verdict: "real" | "not_real") => {
    if (verdict === "not_real" && !reason) {
      setError(t.reasonLabel);
      return;
    }
    if (verdict === "not_real" && reason === "other" && !note.trim()) {
      setError(t.needsNote);
      return;
    }
    try {
      await rate({
        ref: context.runRef,
        seq,
        verdict,
        ...(verdict === "not_real" ? { reason, note: note.trim() } : {}),
      }).unwrap();
      setOpen(false);
      setError(null);
    } catch {
      setError(t.failed);
    }
  };

  const counts = row ? t.counts(row.real, row.notReal) : "";
  return (
    <div className="mt-1 flex flex-col gap-1 select-none" aria-label={`Rate line ${seq}`}>
      <div className="flex flex-wrap items-center gap-1 text-xs text-typography-500">
        <button
          type="button"
          title={t.realHelp}
          aria-pressed={mine === "real"}
          disabled={isLoading}
          onClick={() => void save("real")}
          className={`rounded border px-2 py-0.5 ${
            mine === "real" ? "border-green-600 bg-green-50 text-green-800" : "border-border-light"
          }`}
        >
          {t.real}
        </button>
        <button
          type="button"
          aria-pressed={mine === "not_real"}
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
          className={`rounded border px-2 py-0.5 ${
            mine === "not_real"
              ? "border-amber-600 bg-amber-50 text-amber-800"
              : "border-border-light"
          }`}
        >
          {t.notReal}
          {mine === "not_real" && row?.mine?.reason ? ` · ${t.reasons[row.mine.reason]}` : ""}
        </button>
        {counts && <span>{counts}</span>}
        {row?.golden && (
          <span title={t.goldenHelp} className="rounded bg-green-100 px-1.5 text-green-800">
            {t.golden}
          </span>
        )}
      </div>
      {open && (
        <form
          aria-label={t.reasonLabel}
          className="flex flex-col gap-2 rounded-md border border-amber-200 bg-white p-2"
          onSubmit={event => {
            event.preventDefault();
            void save("not_real");
          }}
        >
          <fieldset className="flex flex-wrap gap-2 text-xs">
            <legend className="pb-1 text-xs text-typography-700">{t.reasonLabel}</legend>
            {RATING_REASONS.map(item => (
              <label key={item} className="inline-flex items-center gap-1">
                <input
                  type="radio"
                  name={`reason-${seq}`}
                  value={item}
                  checked={reason === item}
                  onChange={() => {
                    setReason(item);
                    setError(null);
                  }}
                />
                {t.reasons[item]}
              </label>
            ))}
          </fieldset>
          <TextArea
            id={`lab-rating-note-${context.runRef}-${seq}`}
            labelText={t.notePlaceholder}
            hideLabel
            placeholder={t.notePlaceholder}
            rows={2}
            maxLength={NOTE_MAX}
            value={note}
            onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
              setNote(event.target.value)
            }
          />
          {error && (
            <p role="alert" className="text-xs text-destructive-700">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button kind="primary" size="sm" type="submit" disabled={isLoading}>
              {t.save}
            </Button>
            <Button kind="ghost" size="sm" type="button" onClick={() => setOpen(false)}>
              {t.cancel}
            </Button>
          </div>
        </form>
      )}
      {!open && error && (
        <p role="alert" className="text-xs text-destructive-700">
          {error}
        </p>
      )}
    </div>
  );
};

const TurnLabels: React.FC<{ seq: number; context: RatingsContextValue }> = ({ seq, context }) => {
  const t = en.roleplayLab.lineRating;
  const row = context.turns.get(seq);
  const [label, { isLoading }] = useLabelRoleplayLabTurnMutation();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(row?.mine?.behaviours ?? []);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) =>
    setPicked(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  const save = async () => {
    try {
      await label({ ref: context.runRef, seq, behaviours: picked }).unwrap();
      setOpen(false);
      setError(null);
    } catch {
      setError(t.labelFailed);
    }
  };

  return (
    <div className="mt-1 flex flex-col gap-1 select-none" aria-label={`Label turn ${seq}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-typography-500">
        <button
          type="button"
          title={t.labelHelp}
          aria-expanded={open}
          onClick={() => {
            setPicked(row?.mine?.behaviours ?? []);
            setOpen(value => !value);
          }}
          className="rounded border border-border-light px-2 py-0.5"
        >
          {t.label}
          {row?.mine ? ` (${row.mine.behaviours.join(", ") || "–"})` : ""}
        </button>
        {row && (
          <span>
            {t.labelled(row.labelled)} · {t.observerSaw(row.observer.join(", "))}
          </span>
        )}
      </div>
      {open && (
        <form
          aria-label={t.labelTitle}
          className="flex flex-col gap-2 rounded-md border border-primary-200 bg-white p-2"
          onSubmit={event => {
            event.preventDefault();
            void save();
          }}
        >
          <p className="text-xs text-typography-700">{t.labelTitle}</p>
          {context.behaviours.length === 0 ? (
            <p className="text-xs text-typography-500">{t.noBehaviours}</p>
          ) : (
            <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto text-xs">
              {context.behaviours.map(item => (
                <li key={item.id}>
                  <label className="inline-flex items-start gap-1.5">
                    <input
                      type="checkbox"
                      checked={picked.includes(item.id)}
                      onChange={() => toggle(item.id)}
                    />
                    <span>
                      <span className="font-mono text-typography-500">{item.id}</span> {item.text}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {error && (
            <p role="alert" className="text-xs text-destructive-700">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button
              kind="primary"
              size="sm"
              type="submit"
              disabled={isLoading || context.behaviours.length === 0}
            >
              {t.labelSave}
            </Button>
            <Button kind="ghost" size="sm" type="button" onClick={() => setOpen(false)}>
              {t.cancel}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};

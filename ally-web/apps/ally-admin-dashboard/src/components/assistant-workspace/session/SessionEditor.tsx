import React, { useEffect, useRef, useState } from "react";

import { Button, Checkbox, Dropdown, Field, Input, Textarea } from "@ally-ui-mono/design-system";
import { useCheckSessionScriptMutation, useSignOffSessionMutation } from "@api";
import type { AssistantConfigField } from "@types";

import { SESSION_COPY as S } from "./copy";
import { PracticeFields } from "./PracticeFields";
import {
  PLAN_FIELDS,
  PRACTICE_TURNS,
  addStep,
  asScript,
  blankScript,
  changeStep,
  changedFrom,
  forSaving,
  kindsFor,
  moveStep,
  problemPlace,
  removeStep,
  translationReview,
  type PlanField,
  type SessionProblem,
  type SessionScript,
  type SessionStep,
  type StepKind,
} from "./sessionScript";
import { WS } from "../copy";
import { LANGUAGE_WORDS, languageWord } from "../fieldValue";
import { Help, type SaveOutcome } from "../RegistryField";

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_m, key: string) => String(values[key] ?? ""));

/** How long typing pauses before the draft is checked. */
export const CHECK_DELAY_MS = 400;

type Status = "idle" | "saving" | "saved" | "stale" | { error: string };

/** S-163: an unsaved step edit, kept for this browser tab (sessionStorage) per assistant. */
const draftKey = (chatbotId: string) => `ally.goodBots.sessionDraft.${chatbotId}`;
type KeptDraft = { draft: SessionScript; base: string };
const keptDraft = (chatbotId: string): KeptDraft | null => {
  try {
    const raw = window.sessionStorage.getItem(draftKey(chatbotId));
    const kept = raw ? (JSON.parse(raw) as KeptDraft) : null;
    return kept?.draft && typeof kept.base === "string" ? kept : null;
  } catch {
    return null;
  }
};
const keepDraft = (chatbotId: string, kept: KeptDraft | null) => {
  try {
    if (kept) window.sessionStorage.setItem(draftKey(chatbotId), JSON.stringify(kept));
    else window.sessionStorage.removeItem(draftKey(chatbotId));
  } catch {
    // Private mode or full storage: the edit just isn't kept, as before.
  }
};

/**
 * SS1 S11: the guided session's step editor, in place of the raw JSON box. Each step's kind, text
 * and options; the server's own checks, live as you type; a preview of what a person sees; Save
 * through the same registry as every setting (versions, History, Apply on a live assistant); and
 * an owner's "Mark as reviewed", which the server clears when the steps change.
 *
 * Good Bots phase 5: a practice step (a short labelled role-play) is offered only while the server
 * says practice steps are available (`practice`, the config snapshot's `practiceSteps`). A stored
 * one shows read-only while they are off, with why, so it can be removed.
 */
export const SessionEditor: React.FC<{
  chatbotId: string;
  field: AssistantConfigField;
  disabledReason: string | null;
  save: (value: unknown, version: string) => Promise<SaveOutcome>;
  /** An owner: may mark the session reviewed. */
  isOwner: boolean;
  /** Good Bots phase 5: practice steps may be added (both of their server switches are on). */
  practice?: boolean;
  /** FX15 N10: what `{name}` reads as to a person, for the preview. */
  orgName?: string;
}> = ({ chatbotId, field, disabledReason, save, isOwner, practice = false, orgName }) => {
  // What is saved now: from the server, and from this editor's own saves before a refetch.
  const [saved, setSaved] = useState<SessionScript | null>(() => asScript(field.value));
  // S-163: an edit left unsaved (opening History, another section) comes back with the version it
  // started from, so saving it still notices a newer save by someone else.
  const [kept] = useState(() => keptDraft(chatbotId));
  const back = kept && changedFrom(kept.draft, saved) ? kept : null;
  const restored = Boolean(back);
  const [draft, setDraft] = useState<SessionScript | null>(back ? back.draft : saved);
  const [base, setBase] = useState(back ? back.base : field.version);
  const [status, setStatus] = useState<Status>("idle");
  const [problems, setProblems] = useState<SessionProblem[] | null>(null);
  const [check] = useCheckSessionScriptMutation();
  const [signOff, signOffState] = useSignOffSessionMutation();
  const [signOffError, setSignOffError] = useState(false);
  const disabled = Boolean(disabledReason);
  const dirty = draft !== null && changedFrom(draft, saved);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // S-163: the home saves as it goes and has no leave prompt, so an unsaved step edit is kept for
  // this browser tab until it is saved or undone; closing the tab asks first.
  useEffect(() => {
    keepDraft(chatbotId, dirty && draft ? { draft, base } : null);
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [chatbotId, dirty, draft, base]);

  // A newer saved value (the copilot, a teammate, Undo) replaces the draft unless it has edits.
  useEffect(() => {
    if (field.version === base) return;
    const fresh = asScript(field.value);
    setSaved(fresh);
    if (!dirtyRef.current) {
      setDraft(fresh);
      setBase(field.version);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.version]);

  // The server's checks, once typing pauses; an older answer never replaces a newer one.
  const asked = useRef(0);
  useEffect(() => {
    if (!draft || !dirty) {
      setProblems(null);
      return undefined;
    }
    const n = ++asked.current;
    const timer = setTimeout(() => {
      void check({ chatbotId, session: forSaving(draft) })
        .unwrap()
        .then(result => {
          if (n === asked.current) setProblems(result.problems);
        })
        .catch(() => undefined);
    }, CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, dirty, chatbotId, check]);

  const edit = (next: SessionScript) => {
    setDraft(next);
    if (status !== "stale") setStatus("idle");
  };

  const onSave = async () => {
    if (!draft) return;
    setStatus("saving");
    const outcome = await save(forSaving(draft), base);
    if (outcome.status === "saved") {
      const now = asScript(outcome.value);
      setBase(outcome.version);
      setSaved(now);
      setDraft(now);
      setStatus("saved");
    } else if (outcome.status === "stale") {
      // Keep the owner's edits; saving again replaces what someone else saved.
      setBase(outcome.version);
      setStatus("stale");
    } else if (outcome.status === "refused") {
      setStatus({ error: outcome.message });
    } else {
      setStatus({ error: S.failed });
    }
  };

  const onSignOff = async () => {
    setSignOffError(false);
    try {
      const result = await signOff({ chatbotId, version: base }).unwrap();
      const now = asScript(result.after);
      setBase(result.version);
      setSaved(now);
      setDraft(now);
    } catch {
      setSignOffError(true);
    }
  };

  if (!draft) {
    return (
      <SessionShell field={field} disabledReason={disabledReason}>
        <p className="ds-type-body-compact text-ds-muted">{S.none}</p>
        {!disabled && (
          <>
            <p className="ds-type-body-compact text-ds-muted ally-ws__hint">{S.startHint}</p>
            <Button variant="secondary" onClick={() => setDraft(blankScript())}>
              {S.start}
            </Button>
          </>
        )}
      </SessionShell>
    );
  }

  const problemsAt = (index: number) =>
    (problems ?? []).filter(p => problemPlace(p.path) === index);
  // The server checks again on save, so a check still running (or one that failed) doesn't block it.
  const canSave = dirty && !disabled && !problems?.length;

  return (
    <SessionShell field={field} disabledReason={disabledReason}>
      <div className="ally-ws__session">
        <div className="ally-ws__session-edit">
          <TextInput
            label={S.title}
            value={draft.title}
            disabled={disabled}
            onChange={title => edit({ ...draft, title })}
          />
          <div className="ally-ws__session-row">
            <Field label={S.language} hint={S.languageHint}>
              <Dropdown
                value={draft.language}
                disabled={disabled}
                options={languageChoices(draft.language)}
                onValueChange={language => edit({ ...draft, language })}
              />
            </Field>
          </div>
          <h4 className="ds-type-label text-ds-muted">{S.steps}</h4>
          <ol className="ally-ws__steps">
            {draft.steps.map((step, index) => (
              <StepEditor
                key={`${index}-${step.id}`}
                step={step}
                index={index}
                last={index === draft.steps.length - 1}
                disabled={disabled}
                practice={practice}
                orgName={orgName}
                problems={problemsAt(index)}
                onChange={change => edit(changeStep(draft, index, change))}
                onMove={by => edit(moveStep(draft, index, by))}
                onRemove={() => edit(removeStep(draft, index))}
              />
            ))}
          </ol>
          {!disabled && (
            <div className="ally-btn-row" role="group" aria-label={S.add}>
              {kindsFor(practice)
                .filter(kind => kind !== "safety")
                .map(kind => (
                  <Button key={kind} variant="ghost" onClick={() => edit(addStep(draft, kind))}>
                    {`+ ${S.kinds[kind]}`}
                  </Button>
                ))}
            </div>
          )}

          <div aria-live="polite">
            {dirty && problems === null && (
              <p className="ds-type-body-compact text-ds-muted">{S.checking}</p>
            )}
            {dirty && problems?.length === 0 && (
              <p className="ds-type-body-compact text-ds-muted">{S.ready}</p>
            )}
            {problems && problems.length > 0 && (
              <div className="ally-ws__conflict" data-testid="session-problems">
                <p className="ds-type-body-compact text-ds-muted">{S.problems}</p>
                <ul className="ds-type-body-compact text-ds-muted">
                  {problems.map(p => {
                    const at = problemPlace(p.path);
                    return (
                      <li key={`${p.path}-${p.message}`}>
                        {at === null ? S.whole : fill(S.step, { n: at + 1 })}: {p.message}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          {!disabled && (
            <div className="ally-btn-row">
              <Button variant="primary" disabled={!canSave} onClick={() => void onSave()}>
                {status === "saving" ? S.saving : S.save}
              </Button>
              {dirty && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDraft(saved);
                    setStatus("idle");
                  }}
                >
                  {S.discard}
                </Button>
              )}
            </div>
          )}
          <p className="ds-type-body-compact text-ds-muted ally-ws__status" aria-live="polite">
            {restored && dirty && status === "idle" ? S.restored : ""}
            {status === "saved" && !dirty ? (field.staged ? S.savedWaiting : S.saved) : ""}
            {status === "stale" ? S.stale : ""}
          </p>
          {typeof status === "object" && (
            <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
              {status.error}
            </p>
          )}

          {saved && (
            <div className="ally-ws__note" data-testid="session-review">
              <p className="ds-type-body-compact text-ds-muted">
                {saved.signedOff
                  ? fill(S.signedOff, {
                      by: saved.signedOff.by,
                      date: new Date(saved.signedOff.at).toLocaleDateString(),
                    })
                  : S.notSignedOff}
              </p>
              {isOwner && !saved.signedOff && !disabled && (
                <>
                  {dirty ? (
                    <p className="ds-type-body-compact text-ds-muted ally-ws__hint">
                      {S.signOffSaveFirst}
                    </p>
                  ) : (
                    <div className="ally-btn-row">
                      <Button
                        variant="secondary"
                        disabled={signOffState.isLoading}
                        onClick={() => void onSignOff()}
                      >
                        {S.signOff}
                      </Button>
                      <Help text={S.signOffHint} />
                    </div>
                  )}
                </>
              )}
              {signOffError && (
                <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
                  {S.failed}
                </p>
              )}
              {translationReview(saved) && (
                <div data-testid="session-translations">
                  <p className="ds-type-body-compact text-ds-muted">
                    {translationReview(saved) === "reviewed"
                      ? S.translations.reviewed
                      : S.translations.needsReader}
                  </p>
                  <p className="ds-type-body-compact text-ds-muted ally-ws__hint">
                    {S.translations.stale}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        <SessionPreview script={draft} orgName={orgName} />
      </div>
    </SessionShell>
  );
};

const SessionShell: React.FC<{
  field: AssistantConfigField;
  disabledReason: string | null;
  children: React.ReactNode;
}> = ({ field, disabledReason, children }) => (
  <div className="ally-ws__field" data-field={field.name} data-testid={`ws-field-${field.name}`}>
    <div className="ally-ws__field-head">
      <span className="ds-type-label text-ds-muted">{field.label}</span>
      {field.pending && <span className="ally-badge ally-ws__tag">{WS.form.waiting}</span>}
    </div>
    {children}
    {disabledReason && (
      <p className="ds-type-body-compact text-ds-muted ally-ws__hint">{disabledReason}</p>
    )}
  </div>
);

const TextInput: React.FC<{
  label: string;
  hint?: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}> = ({ label, hint, value, disabled, onChange }) => (
  <div className="ally-ws__session-row">
    <Field label={label} hint={hint}>
      <Input value={value} disabled={disabled} onChange={event => onChange(event.target.value)} />
    </Field>
  </div>
);

const StepEditor: React.FC<{
  step: SessionStep;
  index: number;
  last: boolean;
  disabled: boolean;
  /** Practice steps may be added and edited. */
  practice: boolean;
  /** FX15 N10: what `{name}` becomes, said under a step that uses it. */
  orgName?: string;
  problems: SessionProblem[];
  onChange: (change: Partial<SessionStep>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}> = ({ step, index, last, disabled, practice, orgName, problems, onChange, onMove, onRemove }) => {
  const n = index + 1;
  const isPractice = step.kind === "practice";
  return (
    <li
      className={`ally-ws__step${problems.length ? " is-invalid" : ""}`}
      data-testid={`session-step-${index}`}
      aria-label={fill(S.step, { n })}
    >
      <div className="ally-ws__field-head">
        <span className="ds-type-label text-ds-muted">{fill(S.step, { n })}</span>
        <Dropdown
          aria-label={fill(S.kindOf, { n })}
          value={step.kind}
          disabled={disabled}
          options={kindsFor(practice, step.kind).map(kind => ({
            value: kind,
            label: S.kinds[kind],
          }))}
          onValueChange={kind => onChange({ kind: kind as StepKind })}
        />
        <Help text={S.kindHints[step.kind]} />
      </div>
      <Field
        label={isPractice ? S.practice.setup : S.text}
        hint={isPractice ? S.practice.setupHint : undefined}
      >
        <Textarea
          rows={isPractice ? 2 : 3}
          value={step.text}
          disabled={disabled || (isPractice && !practice)}
          aria-invalid={problems.length > 0 || undefined}
          onChange={event => onChange({ text: event.target.value })}
        />
      </Field>
      {step.text.includes("{name}") && (
        <p className="ds-type-body-compact text-ds-muted ally-ws__hint">
          {fill(S.nameBecomes, { token: "{name}", org: namedForPreview("{name}", orgName) })}
        </p>
      )}
      {isPractice && (
        <PracticeFields
          step={step}
          n={n}
          off={!practice}
          disabled={disabled}
          problems={problems}
          onChange={onChange}
        />
      )}
      {step.kind === "ask" && (
        <>
          <Field label={S.choices}>
            <Textarea
              rows={2}
              value={(step.choices ?? []).join("\n")}
              disabled={disabled}
              onChange={event =>
                onChange({
                  choices: event.target.value ? event.target.value.split("\n") : undefined,
                })
              }
            />
          </Field>
        </>
      )}
      {step.kind === "rating" && (
        <Field label={S.measure}>
          <Dropdown
            value={step.measure ?? ""}
            disabled={disabled}
            options={[
              { value: "", label: S.measures.none },
              { value: "before", label: S.measures.before },
              { value: "after", label: S.measures.after },
            ]}
            onValueChange={measure =>
              onChange({ measure: (measure || undefined) as SessionStep["measure"] })
            }
          />
        </Field>
      )}
      {step.kind === "plan" && (
        <fieldset className="ally-ws__session-row">
          <legend className="ds-type-body-compact text-ds-muted">{S.fields}</legend>
          {PLAN_FIELDS.map(name => (
            <Checkbox
              key={name}
              label={S.fieldNames[name]}
              checked={step.fields?.includes(name) ?? false}
              disabled={disabled || name === "what"}
              onCheckedChange={checked => {
                const fields = new Set<PlanField>(step.fields ?? []);
                if (checked) fields.add(name);
                else fields.delete(name);
                onChange({ fields: PLAN_FIELDS.filter(f => fields.has(f)) });
              }}
            />
          ))}
        </fieldset>
      )}
      {step.kind !== "safety" && (
        <span className="ally-ws__inline">
          <Checkbox
            label={S.important}
            checked={step.important === true}
            disabled={disabled}
            onCheckedChange={checked => onChange({ important: checked || undefined })}
          />
          <Help text={S.importantHint} />
        </span>
      )}
      {problems.map(p => (
        <p key={`${p.path}-${p.message}`} className="ally-error-gap ds-type-caption text-ds-danger">
          {p.message}
        </p>
      ))}
      {!disabled && (
        <div className="ally-btn-row">
          <Button variant="ghost" disabled={index === 0} onClick={() => onMove(-1)}>
            <span aria-label={fill(S.up, { n })}>↑</span>
          </Button>
          <Button variant="ghost" disabled={last} onClick={() => onMove(1)}>
            <span aria-label={fill(S.down, { n })}>↓</span>
          </Button>
          <Button variant="ghost" onClick={onRemove}>
            {fill(S.remove, { n })}
          </Button>
        </div>
      )}
    </li>
  );
};

/**
 * FX15 N10: `{name}` as a person reads it. The server fills it when sending (`SessionService`); the
 * preview said "This is a short session from {name}". An older server sends no name: the
 * preview then says what a nameless bot says.
 */
export const namedForPreview = (text: string, orgName: string | undefined): string =>
  text.replace(/\{name\}/g, orgName?.trim() || S.unnamedOrg);

/**
 * FX15 N10: "Language of the steps" asked for a code ("en or hi"). It is a choice in words; a
 * script saved in another language keeps it, shown by its name.
 */
export const languageChoices = (current: string): { value: string; label: string }[] => {
  const ours = Object.entries(LANGUAGE_WORDS).map(([value, label]) => ({ value, label }));
  return !current || ours.some(o => o.value === current)
    ? ours
    : [{ value: current, label: languageWord(current) }, ...ours];
};

/** What a person sees: each step in order, with its buttons. Nothing is sent. */
export const SessionPreview: React.FC<{ script: SessionScript; orgName?: string }> = ({
  script,
  orgName,
}) => {
  const named = (text: string) => namedForPreview(text, orgName);
  return (
    <aside className="ally-ws__session-preview" aria-label={S.preview}>
      <p className="ds-type-label text-ds-muted">{S.preview}</p>
      <p className="ds-type-body-compact text-ds-muted ally-ws__hint">{S.previewHint}</p>
      {script.title && (
        <p className="ds-type-body-compact text-ds-muted ally-home__strong">
          {named(script.title)}
        </p>
      )}
      {script.steps.map((step, index) => (
        <div key={`${index}-${step.id}`} className="ally-ws__bubble">
          <p className="ds-type-body-compact text-ds-muted">{step.text ? named(step.text) : "…"}</p>
          {step.kind === "ask" && (step.choices ?? []).filter(Boolean).length > 0 && (
            <div className="ally-ws__bubble-buttons">
              {(step.choices ?? []).filter(Boolean).map(choice => (
                <span key={choice} className="ally-badge">
                  {named(choice)}
                </span>
              ))}
            </div>
          )}
          {step.kind === "rating" && (
            <div className="ally-ws__bubble-buttons">
              {["1", "2", "3", "4", "5"].map(n => (
                <span key={n} className="ally-badge">
                  {n}
                </span>
              ))}
            </div>
          )}
          {step.kind === "practice" && <PracticePreview step={step} />}
        </div>
      ))}
    </aside>
  );
};

/**
 * A practice step as a person meets it: labelled as a role-play, with whom and for how long, how the
 * character's lines are marked, then the feedback and its two buttons (`session-texts.ts` in ally-be
 * has the words a person actually gets, in their language).
 */
const PracticePreview: React.FC<{ step: SessionStep }> = ({ step }) => {
  const P = S.practice.preview;
  const name = step.character?.name.trim() || P.someone;
  return (
    <div className="ally-ws__practice-preview" data-testid="practice-preview">
      <span className="ally-badge">{P.label}</span>
      <p className="ds-type-body-compact text-ds-muted">
        {fill(P.summary, {
          turns: step.turns ?? PRACTICE_TURNS,
          name,
          difficulty: S.practice.difficulties[step.difficulty ?? "realistic"],
        })}
      </p>
      <p className="ds-type-body-compact text-ds-muted ally-ws__hint">{fill(P.line, { name })}</p>
      <p className="ds-type-body-compact text-ds-muted">{P.feedback}</p>
      <div className="ally-ws__bubble-buttons">
        <span className="ally-badge">{P.tryAgain}</span>
        <span className="ally-badge">{P.continue}</span>
      </div>
    </div>
  );
};

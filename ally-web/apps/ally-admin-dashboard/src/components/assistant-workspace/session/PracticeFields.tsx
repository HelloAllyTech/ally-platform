import React from "react";

import { Dropdown, Field, Input, Textarea } from "@ally-ui-mono/design-system";

import { SESSION_COPY } from "./copy";
import {
  PRACTICE_DIFFICULTIES,
  PRACTICE_LIMITS,
  PRACTICE_TURNS,
  type PracticeCharacter,
  type PracticeDifficulty,
  type SessionProblem,
  type SessionStep,
} from "./sessionScript";
import { Help } from "../RegistryField";

const P = SESSION_COPY.practice;

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_m, key: string) => String(values[key] ?? ""));

const TURN_CHOICES = Array.from(
  { length: PRACTICE_LIMITS.maxTurns - PRACTICE_LIMITS.minTurns + 1 },
  (_, i) => PRACTICE_LIMITS.minTurns + i,
);

/** The server's problems for one part of the step, e.g. `steps[2].character.name`. */
const at = (problems: SessionProblem[], part: string) =>
  problems.some(p => new RegExp(`^steps\\[\\d+\\]\\.${part.replace(/\./g, "\\.")}`).test(p.path));

/**
 * Good Bots phase 5: a practice step's own parts — who the good bot plays, how they behave, how
 * hard they make it, how many turns the person gets, and the twists a retry brings. The step's text
 * (its setup line) is edited above, with every step's. The server checks every part, and checks
 * a new or changed brief for safety when the session is saved.
 */
export const PracticeFields: React.FC<{
  step: SessionStep;
  n: number;
  /** Practice steps are switched off: the parts show, read-only, with why. */
  off: boolean;
  disabled: boolean;
  problems: SessionProblem[];
  onChange: (change: Partial<SessionStep>) => void;
}> = ({ step, n, off, disabled, problems, onChange }) => {
  const character: PracticeCharacter = step.character ?? { name: "", brief: "" };
  const locked = disabled || off;
  const setCharacter = (change: Partial<PracticeCharacter>) =>
    onChange({ character: { ...character, ...change } });

  return (
    <fieldset className="ally-ws__session-row ally-ws__practice" data-testid={`practice-${n}`}>
      <legend className="sr-only">{SESSION_COPY.kinds.practice}</legend>
      {off && <p className="ds-type-body-compact text-ds-muted ally-ws__hint">{P.off}</p>}

      <Field label={P.name} hint={fill(P.nameHint, { n: PRACTICE_LIMITS.nameChars })}>
        <Input
          aria-invalid={at(problems, "character.name") || undefined}
          value={character.name}
          disabled={locked}
          maxLength={PRACTICE_LIMITS.nameChars}
          onChange={event => setCharacter({ name: event.target.value })}
        />
      </Field>

      <Field label={P.brief} hint={fill(P.briefHint, { n: PRACTICE_LIMITS.briefChars })}>
        <Textarea
          aria-invalid={at(problems, "character.brief") || undefined}
          rows={3}
          value={character.brief}
          disabled={locked}
          maxLength={PRACTICE_LIMITS.briefChars}
          onChange={event => setCharacter({ brief: event.target.value })}
        />
      </Field>

      <div className="ally-ws__practice-pair">
        <Field label={P.difficulty}>
          <Dropdown
            value={step.difficulty ?? "realistic"}
            disabled={locked}
            options={PRACTICE_DIFFICULTIES.map(d => ({ value: d, label: P.difficulties[d] }))}
            onValueChange={difficulty => onChange({ difficulty: difficulty as PracticeDifficulty })}
          />
        </Field>
        <Field label={P.turns} labelAddon={<Help text={P.turnsHint} />}>
          <Dropdown
            value={String(step.turns ?? PRACTICE_TURNS)}
            disabled={locked}
            options={TURN_CHOICES.map(t => ({
              value: String(t),
              label: fill(P.turnsOption, { n: t }),
            }))}
            onValueChange={turns => onChange({ turns: Number(turns) })}
          />
        </Field>
      </div>

      <Field label={P.snags} hint={fill(P.snagsHint, { n: PRACTICE_LIMITS.snags })}>
        <Textarea
          aria-invalid={at(problems, "character.snags") || undefined}
          rows={2}
          value={(character.snags ?? []).join("\n")}
          disabled={locked}
          onChange={event =>
            setCharacter({ snags: event.target.value ? event.target.value.split("\n") : undefined })
          }
        />
      </Field>
    </fieldset>
  );
};

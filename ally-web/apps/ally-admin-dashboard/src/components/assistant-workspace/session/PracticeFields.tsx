import React, { useId } from "react";

import { Input, Select, Textarea } from "@components/v2";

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
  const id = useId();
  const character: PracticeCharacter = step.character ?? { name: "", brief: "" };
  const locked = disabled || off;
  const setCharacter = (change: Partial<PracticeCharacter>) =>
    onChange({ character: { ...character, ...change } });

  return (
    <fieldset className="ally-ws__session-row ally-ws__practice" data-testid={`practice-${n}`}>
      <legend className="ally-sr-only">{SESSION_COPY.kinds.practice}</legend>
      {off && <p className="ally-small ally-ws__hint">{P.off}</p>}

      <label className="ally-small" htmlFor={`${id}-name`}>
        {P.name}
      </label>
      <Input
        id={`${id}-name`}
        value={character.name}
        disabled={locked}
        maxLength={PRACTICE_LIMITS.nameChars}
        aria-invalid={at(problems, "character.name") || undefined}
        aria-describedby={`${id}-name-hint`}
        onChange={event => setCharacter({ name: event.target.value })}
      />
      <p id={`${id}-name-hint`} className="ally-small ally-ws__hint">
        {fill(P.nameHint, { n: PRACTICE_LIMITS.nameChars })}
      </p>

      <label className="ally-small" htmlFor={`${id}-brief`}>
        {P.brief}
      </label>
      <Textarea
        id={`${id}-brief`}
        className="ally-ws__area"
        rows={3}
        value={character.brief}
        disabled={locked}
        maxLength={PRACTICE_LIMITS.briefChars}
        aria-invalid={at(problems, "character.brief") || undefined}
        aria-describedby={`${id}-brief-hint`}
        onChange={event => setCharacter({ brief: event.target.value })}
      />
      <p id={`${id}-brief-hint`} className="ally-small ally-ws__hint">
        {fill(P.briefHint, { n: PRACTICE_LIMITS.briefChars })}
      </p>

      <div className="ally-ws__practice-pair">
        <Select
          label={P.difficulty}
          compact
          value={step.difficulty ?? "realistic"}
          disabled={locked}
          invalid={at(problems, "difficulty")}
          options={PRACTICE_DIFFICULTIES.map(d => ({ value: d, label: P.difficulties[d] }))}
          onChange={difficulty => onChange({ difficulty: difficulty as PracticeDifficulty })}
        />
        <div className="ally-ws__inline">
          <Select
            label={P.turns}
            compact
            value={String(step.turns ?? PRACTICE_TURNS)}
            disabled={locked}
            invalid={at(problems, "turns")}
            options={TURN_CHOICES.map(t => ({
              value: String(t),
              label: fill(P.turnsOption, { n: t }),
            }))}
            onChange={turns => onChange({ turns: Number(turns) })}
          />
          <Help text={P.turnsHint} />
        </div>
      </div>

      <label className="ally-small" htmlFor={`${id}-snags`}>
        {P.snags}
      </label>
      <Textarea
        id={`${id}-snags`}
        className="ally-ws__area"
        rows={2}
        value={(character.snags ?? []).join("\n")}
        disabled={locked}
        aria-invalid={at(problems, "character.snags") || undefined}
        aria-describedby={`${id}-snags-hint`}
        onChange={event =>
          setCharacter({ snags: event.target.value ? event.target.value.split("\n") : undefined })
        }
      />
      <p id={`${id}-snags-hint`} className="ally-small ally-ws__hint">
        {fill(P.snagsHint, { n: PRACTICE_LIMITS.snags })}
      </p>
    </fieldset>
  );
};

/**
 * Where a debrief reads a session from (2026-12-15).
 *
 * Most sessions are read from the scenario tables: the transcript from
 * `scenario_session_messages`, what the roleplay expects from its competencies
 * and behaviours. A session played somewhere that keeps its own transcript (a
 * Roleplay Lab call, whose transcript is in the Lab's run log) is **supplied**
 * instead: its source sends the debrief module what a debrief needs, once,
 * through `DebriefSessionInputService.submit`, and it is kept in
 * `debrief_session_inputs`. When a supplied input exists for a session, the
 * context loading and the transcript read it; otherwise nothing changes.
 *
 * The input is generic, not shaped by any one source: transcript turns in
 * order, the language, the skills the session practised with what good and
 * poor look like for each, and an optional risk-cue choice. The debrief
 * module never reads the source's tables, and a source never writes the
 * debrief's.
 */
import type { DebriefCompetency } from './debrief-competencies.util';
import type { TranscriptTurn } from './debrief-cards.util';
import { RISK_CUE_CHOICE_KEYS } from '../../learn/constants/scenario-risk-cue-choice.constants';

/** Where a run read its session from; `supplied` names its source in `suppliedBy`. */
export type DebriefSessionSource = 'scenario' | 'supplied';

/** One turn of a supplied transcript: who spoke, and what they said. */
export interface SuppliedTurn {
  speaker: 'learner' | 'character';
  text: string;
}

/** A skill the session practised, in the source's own words. */
export interface SuppliedSkill {
  name: string;
  /** What the skill is, in a sentence. Optional. */
  definition?: string;
  /** What doing it well looks like: behaviours a trainer can point to. */
  good: string[];
  /** What doing it poorly looks like: behaviours that can hurt. */
  poor: string[];
}

/** What a source sends for one session (`DebriefSessionInputService.submit`). */
export interface DebriefSessionInput {
  /** Who sent it, for the Console (`roleplay_lab`). Lowercase letters, digits and `_`. */
  source: string;
  /** The session's language, e.g. `en`. */
  language: string;
  turns: SuppliedTurn[];
  /** The skills the session practised; the debrief coaches on these. */
  skills: SuppliedSkill[];
  /** A risk-cue choice (`part_of_practice`), when the source's roleplay calls for one. */
  riskCueOption?: string | null;
}

/** Limits on what is kept: generous for a call, small enough for one row. */
export const SUPPLIED_LIMITS = {
  TURNS_MAX: 600,
  TURN_CHARS: 4000,
  SKILLS_MAX: 12,
  SKILL_NAME_CHARS: 120,
  SKILL_DEFINITION_CHARS: 600,
  BEHAVIOURS_MAX: 30,
  BEHAVIOUR_CHARS: 400,
  LANGUAGE_CHARS: 10,
  SOURCE_CHARS: 40,
} as const;

const SOURCE_RE = /^[a-z][a-z0-9_]*$/;

/** A supplied input that cannot be used, with a reason that holds no session text. */
export class InvalidSessionInputError extends Error {}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const behaviours = (v: unknown): string[] => {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of v) {
    const b = str(x).slice(0, SUPPLIED_LIMITS.BEHAVIOUR_CHARS);
    const k = b.toLowerCase();
    if (!b || seen.has(k)) continue;
    seen.add(k);
    out.push(b);
    if (out.length >= SUPPLIED_LIMITS.BEHAVIOURS_MAX) break;
  }
  return out;
};

/**
 * The input as it is kept: trimmed, within the limits, blank turns dropped
 * (an empty transcription is not a turn, as for scenario sessions). Throws
 * `InvalidSessionInputError` for one that cannot be used.
 */
export function normaliseSessionInput(raw: unknown): DebriefSessionInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InvalidSessionInputError('input must be an object');
  }
  const r = raw as Record<string, unknown>;
  const source = str(r.source).slice(0, SUPPLIED_LIMITS.SOURCE_CHARS);
  if (!SOURCE_RE.test(source)) {
    throw new InvalidSessionInputError('source must be a lowercase key');
  }
  const language =
    str(r.language).slice(0, SUPPLIED_LIMITS.LANGUAGE_CHARS) || 'en';
  if (!Array.isArray(r.turns)) {
    throw new InvalidSessionInputError('turns must be a list');
  }
  const turns: SuppliedTurn[] = [];
  for (const t of r.turns) {
    if (!t || typeof t !== 'object') continue;
    const speaker = (t as Record<string, unknown>).speaker;
    if (speaker !== 'learner' && speaker !== 'character') {
      throw new InvalidSessionInputError(
        'each turn is spoken by the learner or the character',
      );
    }
    const text = str((t as Record<string, unknown>).text).slice(
      0,
      SUPPLIED_LIMITS.TURN_CHARS,
    );
    if (!text) continue;
    turns.push({ speaker, text });
    if (turns.length >= SUPPLIED_LIMITS.TURNS_MAX) break;
  }
  const skills: SuppliedSkill[] = [];
  const names = new Set<string>();
  for (const s of Array.isArray(r.skills) ? r.skills : []) {
    if (!s || typeof s !== 'object') continue;
    const o = s as Record<string, unknown>;
    const name = str(o.name).slice(0, SUPPLIED_LIMITS.SKILL_NAME_CHARS);
    if (!name || names.has(name.toLowerCase())) continue;
    names.add(name.toLowerCase());
    const definition = str(o.definition).slice(
      0,
      SUPPLIED_LIMITS.SKILL_DEFINITION_CHARS,
    );
    skills.push({
      name,
      ...(definition ? { definition } : {}),
      good: behaviours(o.good),
      poor: behaviours(o.poor),
    });
    if (skills.length >= SUPPLIED_LIMITS.SKILLS_MAX) break;
  }
  const option = str(r.riskCueOption);
  if (option && !RISK_CUE_CHOICE_KEYS.includes(option)) {
    throw new InvalidSessionInputError('unknown risk-cue option');
  }
  return {
    source,
    language,
    turns,
    skills,
    ...(option ? { riskCueOption: option } : {}),
  };
}

/** The learner's turns and words, counted as for a scenario session (blank turns left out). */
export function learnerCounts(turns: readonly SuppliedTurn[]): {
  turns: number;
  words: number;
} {
  let n = 0;
  let words = 0;
  for (const t of turns) {
    if (t.speaker !== 'learner') continue;
    const text = t.text.trim();
    if (!text) continue;
    n++;
    words += text.split(/\s+/).length;
  }
  return { turns: n, words };
}

/**
 * The transcript a run, its judges and Ask Ally read, numbered from 1 exactly
 * as `DebriefQualityRepository.buildTranscript` numbers a scenario session's:
 * every non-blank turn in order. The learner is the counselor, the character
 * the client.
 */
export function suppliedTranscript(
  input: Pick<DebriefSessionInput, 'turns'>,
): TranscriptTurn[] {
  const out: TranscriptTurn[] = [];
  for (const t of input.turns ?? []) {
    const text = (t?.text ?? '').trim();
    if (!text) continue;
    out.push({
      turn_index: out.length + 1,
      role: t.speaker === 'learner' ? 'counselor' : 'client',
      text,
    });
  }
  return out;
}

/** The supplied skills as the competencies a run coaches on (name, good, poor). */
export function suppliedCompetencies(
  input: Pick<DebriefSessionInput, 'skills'>,
): DebriefCompetency[] {
  return (input.skills ?? []).map((s) => ({
    name: s.name,
    helpful: [...(s.good ?? [])],
    unhelpful: [...(s.poor ?? [])],
  }));
}

/** The fields of a session's context a supplied input decides. */
export interface SuppliedOverlay {
  source: 'supplied';
  suppliedBy: string;
  language: string;
  languageRecorded: true;
  learnerTurns: number;
  learnerWords: number;
  competencies: DebriefCompetency[];
  riskCueOption?: string | null;
}

/**
 * What a supplied input changes in a session's context: its language, the
 * learner's turns and words (from its transcript), and its skills, added after
 * any competencies the scenario names. The risk-cue choice is the input's when
 * it gives one, else the scenario's.
 */
export function suppliedOverlay(
  input: DebriefSessionInput,
  scenarioCompetencies: readonly DebriefCompetency[],
): SuppliedOverlay {
  const counts = learnerCounts(input.turns ?? []);
  const own = suppliedCompetencies(input);
  const named = new Set(own.map((c) => c.name.toLowerCase()));
  return {
    source: 'supplied',
    suppliedBy: input.source,
    language: (input.language || 'en').slice(0, SUPPLIED_LIMITS.LANGUAGE_CHARS),
    languageRecorded: true,
    learnerTurns: counts.turns,
    learnerWords: counts.words,
    competencies: [
      ...scenarioCompetencies.filter((c) => !named.has(c.name.toLowerCase())),
      ...own,
    ],
    ...(input.riskCueOption ? { riskCueOption: input.riskCueOption } : {}),
  };
}

/**
 * SQL for a session's learner turns that reads a supplied input first, then
 * the scenario messages — for reads outside `DebriefContextRepository`
 * (the learner view). `alias` is the `scenario_sessions` alias.
 */
export function learnerTurnsSql(alias: string): string {
  return `COALESCE(
    (SELECT di."learnerTurns" FROM debrief_session_inputs di
      WHERE di."scenarioSessionId" = ${alias}.id AND di.tenant_id = ${alias}.tenant_id),
    (SELECT count(*)::int FROM scenario_session_messages m
      WHERE m."scenarioSessionId" = ${alias}.id AND m."senderId" <> -1
        AND btrim(m.content) <> ''))`;
}

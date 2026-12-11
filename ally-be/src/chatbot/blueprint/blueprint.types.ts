import type {
  PurposeId,
  SafetyPackId,
} from '../../bot-draft/enum/bot-draft.enum';
import type { SessionScript } from '../sessions/session-script';
import type {
  SetupQuestion,
  StarterCase,
  TemplateAbility,
  TemplateAbout,
  TemplateDocument,
} from '../templates/templates';

/**
 * TE1 §1 (`docs/agents-v2/ENGINE-SPEC.md`): a template, an assistant made from one, an add-on and
 * an export are one document, the blueprint (`format: 2`). It is the T1 `UseCaseTemplate` grown up:
 * every v1 field keeps its meaning and has exactly one place here.
 *
 * Phase 1 step 1 declares only the blocks v1 already has. Tables gain kinds and formulas, sentences
 * gain their registry entries, and goals gain offers in the steps after it; their fields are
 * declared now so a blueprint written today still reads tomorrow.
 */

/** Where a block came from: what "Put this back to the template" and "Update available" read. */
export interface Provenance {
  from?: { template: string; version: number | null; block: string };
  /** The owner changed it after it was installed. */
  changed?: boolean;
  /** The owner added it; no template has it. */
  added_by_owner?: boolean;
}

/** §12: told to the person before the first question. */
export type Privacy = 'per_person' | 'anonymous';

/** A table the template installs. Phase 1 step 1: today's lists only. */
export interface TableDef extends Provenance {
  /** A ready-made or template list's key (`listDefinition`). */
  key: string;
  kind: 'list';
  /** Installed only when this yes/no setup question is answered yes. */
  only_if?: string;
  /** Neutral entries, when no setup answer filled the list. */
  examples?: Record<string, unknown>[];
  /** The name it's installed under, when the template's differs from the list's own. */
  name?: string;
}

/** A skill: what the assistant may do with a table, and the owner's line for it (§4.6). */
export interface SkillDef extends Provenance {
  id: string;
  table: string;
  abilities: {
    find: TemplateAbility;
    create: TemplateAbility;
    update: TemplateAbility;
  };
  /** "How should your assistant use this list?" (at most 300 characters). */
  line: string;
}

/**
 * A procedure (§4). Phase 1 step 1 carries SS1's guided session unchanged; the general step
 * format arrives in phase 2 and a session script becomes its first preset (§4.5).
 */
export interface ProcedureDef extends Provenance {
  id: 'session';
  kind: 'session_script';
  script: SessionScript;
}

/**
 * §3a Goals (`ENGINE-SPEC-ADDENDUM.md` §B): the outcome a template is there to reach. Declared in
 * phase 1; offers and their buttons arrive in phase 2. Answer-only templates have none.
 */
export interface GoalDef extends Provenance {
  id: string;
  outcome:
    | 'booking'
    | 'registration'
    | 'application'
    | 'enquiry_left'
    | 'callback'
    | 'session_finished';
  /** The table whose new row (or the procedure whose finish) means the goal is reached. */
  reached_when: { row_added: string } | { procedure_finished: string };
  /** The owner's setting (Gentle by default). Never above `max_keenness`. */
  keenness: 'off' | 'gentle' | 'active';
  /** Support and children's templates: `gentle`. Code enforces it; no setting lifts it. */
  max_keenness: 'gentle' | 'active';
  /** Offers are for support, never a sale: helpline, crisis, carers, guided sessions. */
  support_only: boolean;
}

export interface SetupDef extends SetupQuestion, Provenance {}

export interface CaseDef extends StarterCase, Provenance {}

export interface Blueprint {
  format: 2;
  id: string;
  /** The managed version it was written from; null for a built-in without one. */
  version: number | null;
  meta: {
    name: string;
    one_liner: string;
    for: string;
    icon: string;
    group: 'organisations' | 'businesses' | 'care_teams' | 'sessions';
    /** Setup's industries this template is suggested for, first. */
    suggested_for: string[];
    /** Good Bots: "About this template" (what, who, how, the science, sources, limits). */
    about?: TemplateAbout;
  };
  /**
   * Good Bots phase 4: the recipes (`assistant-copilot/recipes`) the template declares. A recipe
   * names levers; a blueprint's blocks are what those levers set (PLAN-TE1-PHASE1 §8).
   */
  recipes?: string[];
  /** Good Bots: up to three starter documents, copied as the bot's own on install. */
  knowledge?: { starter_documents: TemplateDocument[] };
  profile: {
    purpose: PurposeId;
    hand_over: boolean;
    memory: boolean;
    memory_notice?: string;
    organisation_only?: boolean;
  };
  privacy: Privacy;
  safety: { pack: SafetyPackId | null };
  instructions: { assistant: string };
  tables: TableDef[];
  skills: SkillDef[];
  procedures: ProcedureDef[];
  goals: GoalDef[];
  /** §5, phase 1 step 3. Empty until then. */
  sentences: never[];
  setup: SetupDef[];
  proof: { cases: CaseDef[] };
}

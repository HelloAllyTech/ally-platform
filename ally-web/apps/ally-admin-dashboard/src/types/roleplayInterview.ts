/**
 * Roleplay interview (Studio's Agent Builder tab, Copilot-style): the brief the agent fills from
 * the trainer's answers, the plan it proposes, and what approving the plan hands the build.
 * Mirrors ally-be `src/course-copilot/roleplay-interview`.
 */
import type { RoleplayMode } from "../api/agentBuilder";

export interface RoleplayInterviewBrief {
  learners?: { who: string; priorExperience?: string };
  learnerProfileId?: string;
  learnerProfileName?: string;
  goal?: string;
  competencyIds?: string[];
  competencyNames?: string[];
  mode?: RoleplayMode;
  difficulty?: "EASY" | "MEDIUM" | "HARD";
  client?: { description?: string; characterId?: string; characterName?: string };
  /** Server-kept: the library search, its matches and the trainer's choice of character. */
  characterChoice?: { searched: boolean; matches: number; decision?: "library" | "new" };
  /** The library character made from this roleplay's new character. */
  savedCharacter?: { id: string; name: string };
  setting?: string;
  languages?: { languageId: string; label: string; code: string }[];
  behaviours?: { helpful: string[]; unhelpful: string[] };
  triggerWarningIds?: string[];
  minScore?: number;
  lengthMinutes?: number;
  notes?: string[];
}

/** A plan state: the ladder runs Rupture (below 0), the starting state (from 0) ... Ready to end. */
export interface RoleplayInterviewPlanState {
  name: string;
  guidelines: string;
  /** Plans made before 2026-12-01 have no ranges: they are laid out by mode. */
  scoreLower?: number;
  scoreUpper?: number;
  starting?: boolean;
}

/** One state as the trainer left it on the plan card (`from`: its name before, for a rename). */
export interface RoleplayInterviewPlanStateEdit {
  name: string;
  guidelines: string;
  scoreLower: number;
  scoreUpper: number;
  from?: string;
}

export interface RoleplayInterviewMoment {
  opening: string;
  targetBehaviour: string;
  temptation: string;
  state: string;
}

export interface RoleplayInterviewPlan {
  version: number;
  title: string;
  characterSheet: {
    name: string;
    summary: string;
    hides: string;
    opensUpWhen: string;
    speaks: string;
    /** A new character's age and gender; a library character has its own. */
    age?: number;
    gender?: string;
  };
  /** Where, when and why the conversation happens, and the learner's role. Absent on older plans. */
  scenario?: string;
  /** The roleplay type from the library (Ankita's plan, step 1). Absent on older plans. */
  roleplayType?: { id: string; name: string; reason: string };
  /** Learning moments: opening, target behaviour, temptation, state. Absent on older plans. */
  learningMoments?: RoleplayInterviewMoment[];
  moments: string[];
  /** Moments that pull the learner towards an unhelpful behaviour. Absent on older plans. */
  temptations?: string[];
  states: RoleplayInterviewPlanState[];
  /** No pass mark since 2026-12-01; older plans may still carry `minScore`, which is not shown. */
  passCriteria: { helpful: string[]; unhelpful: string[]; minScore?: number };
  openingLine: string;
  supports?: {
    experienceMode?: string;
    remindersEnabled?: boolean;
    currentState?: boolean;
    supervisorNotesEnabled?: boolean;
  };
}

export type RoleplayInterviewStatus = "INTERVIEWING" | "PLAN_READY" | "APPROVED" | "ABANDONED";

export interface RoleplayInterviewSession {
  id: string;
  status: RoleplayInterviewStatus;
  brief: RoleplayInterviewBrief;
  stillNeeded: string[];
  plan: RoleplayInterviewPlan | null;
  planVersion: number;
  scenarioId: number | null;
  createdAt: string;
  updatedAt: string;
}

/** What approving the plan hands the existing generation pipeline. */
export interface RoleplayInterviewGeneration {
  actorDescription: string;
  competencyId: string;
  competencyIds: string[];
  competencyName: string;
  /** Every competency's name, in competencyIds order. Absent from a backend older than this. */
  competencyNames?: string[];
  mode: RoleplayMode;
  difficulty?: string;
  characterId?: string;
  languages?: { languageId: string; label: string; code: string }[];
  agentTestCases: string;
  minScore?: number;
  lengthMinutes?: number;
  triggerWarningIds?: string[];
  states: RoleplayInterviewPlanState[];
  /** The plan's title: set on the roleplay, not generated again. */
  title?: string;
  /** The approved opening line: the first opening dialogue in every language. */
  openingLine?: string;
  /** A new character's name, age and gender from the plan: the persona keeps them. */
  persona?: { name?: string; age?: number; gender?: string };
  moments?: string[];
  temptations?: string[];
  /** The plan's pass criteria, scored as behaviours by the build's Assessment Designer. */
  passCriteria?: { helpful: string[]; unhelpful: string[] };
  /** The plan's moments, structured. */
  learningMoments?: {
    opening: string;
    targetBehaviour?: string;
    temptation?: string;
    state?: string;
  }[];
}

/** A persisted transcript row, as GET sessions/:id returns it. */
export interface RoleplayInterviewServerMessage {
  seq: number;
  role: "user" | "assistant";
  content: string;
  questions?: import("./agentChat").AgentQuestionEvent[];
  receipt?: unknown;
  plan?: RoleplayInterviewPlan;
  error?: string;
}

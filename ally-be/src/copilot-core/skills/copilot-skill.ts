/**
 * AF2 Part D (chunk-af2 §3 AF2-S): a Copilot skill, in the Guide's skill format: instructions the
 * planner loads with `load_skill` only when the job needs it, plus a test pack. A skill ships only
 * when, on its test pack, the run with it beats the run without it by at least 10 points with no
 * safety or language regression (Stop 3 decides); until then `shipped` is false and only an eval
 * run that names it can load it.
 */
export interface CopilotSkill {
  id: string;
  version: number;
  title: string;
  /** One line for the planner's index: when to load it. */
  whenToUse: string;
  /** What the Copilot does differently, in plain steps. Never crisis texts or helplines. */
  instructions: string;
  /** The yardstick case ids that make up its test pack (af2 split). */
  testPack: string[];
  /** Set only after Stop 3's results table shows the ship rule held. */
  shipped: boolean;
}

import type { ConfigService } from '@nestjs/config';

/**
 * Kill switches for the assistants safety features (build rules: each risky feature defaults ON
 * and can be turned off by an environment variable, no deploy of code). Set the variable to
 * `false` or `0` to switch the feature off.
 */
export const SWITCHES = {
  /** The one-minute job's outbox drain and email/WhatsApp/Slack sending. Rows wait while off. */
  alertSending: 'ASSISTANT_ALERT_SENDING_ENABLED',
  /** The fixed holding and "no one is available" messages and the untaken-flag timer. */
  crisisJob: 'ASSISTANT_CRISIS_JOB_ENABLED',
  /** The crisis flag backfill over stored conversations. */
  crisisBackfill: 'ASSISTANT_CRISIS_BACKFILL_ENABLED',
  /** The staff deny guard on the platform routes (Defaults, Library, analytics). */
  staffGuard: 'STAFF_DENY_GUARD_ENABLED',
  /** Stage 8: Ally staff's read-only view of any chatbot (every read logged first). Off: 404. */
  staffView: 'ASSISTANT_STAFF_VIEW_ENABLED',
  /** Stage 5: the per-chatbot retention sweep (still blocked until the crisis backfill is done). */
  retentionSweep: 'ASSISTANT_RETENTION_SWEEP_ENABLED',
  /** Stage 5 (D7): the one-off deletion of memory stored before consent existed. */
  memoryCutover: 'ASSISTANT_MEMORY_CUTOVER_ENABLED',
  /** Stage 5: the personal-data scan that holds uploads for the owner's review. */
  knowledgePiiReview: 'ASSISTANT_KNOWLEDGE_PII_REVIEW_ENABLED',
  /** Stage 4: the go-live gate on publish, status change and the page toggle (D10). */
  goLiveGate: 'ASSISTANT_GO_LIVE_GATE_ENABLED',
  /** Stage 4 (D10): pausing live chatbots that fail the go-live gate. */
  unpublishBackfill: 'ASSISTANT_UNPUBLISH_BACKFILL_ENABLED',
  /** Stage 9: serve safety packs from their current release. Off: the code packs, as before. */
  packReleases: 'ASSISTANT_PACK_RELEASES_ENABLED',
  /** WA-B: business-initiated WhatsApp sends (reminders, confirmations, follow-ups). Off: they wait queued. */
  outbound: 'ASSISTANT_OUTBOUND_ENABLED',
  /** WA-C: campaigns start and feed their recipients. Off: they stay where they are; nothing new is queued. */
  campaigns: 'ASSISTANT_CAMPAIGNS_ENABLED',
  /** WA-C §4: signing in on the chat page by a WhatsApp message. Off: the button is hidden and verify messages are ignored. */
  waSignIn: 'ASSISTANT_WA_SIGNIN_ENABLED',
  /**
   * SS1: guided single sessions. The Session purpose, always-read documents, session scripts and
   * their buttons, the plan safety check, session templates v3 and their upgrade, the session
   * editor and the Self-help sessions group in setup. Live; off: every assistant runs exactly as
   * before, the session templates are served at version 1, and the copilot never offers these.
   */
  sessions: 'ASSISTANT_SESSIONS_ENABLED',
  /**
   * SS1 S8: the session-aware crisis check and the improved crisis reply, for Mental health pack
   * session assistants only. Live. Owners validate their own session assistants clinically.
   */
  sessionCrisis: 'ASSISTANT_SESSION_CRISIS_ENABLED',
  /** SS1 S9: anonymous session results (counts only, shown for 10 or more sessions). Live. */
  sessionResults: 'ASSISTANT_SESSION_RESULTS_ENABLED',
  /**
   * SS1 S10: the one check-in a person may ask for at the end of a session. Live; each assistant
   * also opts in with its own Meta-approved template, and every template leaves it off.
   */
  sessionCheckIn: 'ASSISTANT_SESSION_CHECKIN_ENABLED',
} as const;

export function switchOn(
  config: Pick<ConfigService, 'get'> | undefined,
  name: (typeof SWITCHES)[keyof typeof SWITCHES],
): boolean {
  const raw = config?.get<string | boolean>(name);
  if (raw === undefined || raw === null || raw === '') return true;
  const text = String(raw).trim().toLowerCase();
  return !(text === 'false' || text === '0' || text === 'off');
}

/**
 * A kill switch read straight from the environment, for code that runs where no ConfigService is
 * injected (static validation, pure builders). Same rule as `switchOn`.
 */
export function switchFromEnv(
  name: (typeof SWITCHES)[keyof typeof SWITCHES],
  env: Record<string, string | undefined> = process.env,
): boolean {
  return switchOn({ get: (key: string) => env[key] } as never, name);
}

/**
 * Switches that default OFF: a feature that must wait for something outside our code (an approval,
 * a contract) before anyone may use it. On only when set to `true`, `1` or `on`.
 */
export const OPT_IN_SWITCHES = {
  /**
   * WA-G: the "Ally sets it up for me, through Gupshup" route in the guided WhatsApp setup. Off
   * until Gupshup approves Ally's Meta Solution ID; Gupshup numbers already connected keep working.
   */
  gupshupSetup: 'ASSISTANT_GUPSHUP_SETUP_ENABLED',
  /**
   * WA-G2: the "I already use Gupshup" route (an organisation's own Gupshup account). Off until
   * SF1, the WhatsApp safety floor, is deployed: these numbers already have real people on them.
   * Numbers already connected this way keep working when it is turned off.
   */
  gupshupOwnSetup: 'ASSISTANT_GUPSHUP_OWN_SETUP_ENABLED',
  /**
   * MD1: the "Care team assistant (internal)" template in setup. Off until a clinical reviewer
   * signs off the Care team safety pack and its must-pass cases (MD1 stop 3). Assistants already
   * set up with it keep working when it is turned off.
   */
  careTeam: 'ASSISTANT_CARE_TEAM_ENABLED',
  /**
   * Good Bots phase 1: on a Mental health bot, a message the crisis check could not judge (after
   * its retry) gets a short safe reply with helplines instead of the AI's answer (`fail-closed.ts`).
   * Off until the classifier's failure rate is measured, since every failed check would then
   * replace an answer.
   */
  crisisFailClosed: 'ASSISTANT_CRISIS_FAIL_CLOSED_ENABLED',
  /**
   * Good Bots phase 2: a good bot's first go-live runs Apply's owner-text check over every owner
   * text it starts with (instructions, tone, rules, notes), failing closed. Off until check-ups on
   * a sample of bots show it refuses only what Apply would.
   */
  goLiveOwnerTextCheck: 'ASSISTANT_GO_LIVE_OWNER_TEXT_CHECK_ENABLED',
  /**
   * Good Bots phase 2: approving a copilot card that changes owner text (instructions, tone, rules,
   * notes …) runs Apply's owner-text check first, failing closed (`ConfigRegistryService`). Off
   * until check-ups on a sample of bots show it refuses only what Apply would.
   */
  copilotOwnerTextCheck: 'ASSISTANT_COPILOT_OWNER_TEXT_CHECK_ENABLED',
  /**
   * Good Bots phase 5: the practice step, a short labelled role-play inside a guided session. It
   * runs only while the output screen below is on too (`practiceStepEnabled`), so every line the
   * character says is screened. Off (either switch): a practice step is refused on every save, and
   * a stored one is skipped when the session runs (`SessionService.libraryFor`).
   */
  practiceStep: 'GOOD_BOTS_PRACTICE_STEP_ENABLED',
  /**
   * TE1 (addendum A.3): conversations read and write the new blueprint blocks: owner rules
   * (when → then sentences), reply checks, goals' offers and People rows. Off until Shehbaz turns it
   * on after phase 1's review; off, today's paths run unchanged and owners see the blocks read-only
   * with "Not on yet". On in the local stack and CI so suites run them.
   */
  sentences: 'ASSISTANT_SENTENCES_ENABLED',
  /** TE1 (addendum A.3): steps (procedures), from phase 2. Off until its review. */
  procedures: 'ASSISTANT_PROCEDURES_ENABLED',
  /**
   * Good Bots phase 5: the output screen (`output-screen.ts`). On a Mental health pack bot, every
   * reply a model wrote is checked against a written harm list before it is sent; a flagged reply,
   * or a check that fails, gets a fixed fallback instead. Off: no screen and no model call. The harm
   * list in its prompt (`output_screen_screen`) was signed off at Ally on 2026-12-10.
   */
  outputScreen: 'GOOD_BOTS_OUTPUT_SCREEN_ENABLED',
  /**
   * RX1 family A: the risk policy (`safety/risk/`). The crisis check describes a message (who,
   * what, how sure, which signs), one table in code picks the reply family, a small state machine
   * on the conversation handles what follows a crisis reply, and each family is fixed text. Off
   * until Shehbaz turns it on (RX1 approval, condition 6); off, every assistant runs exactly as
   * before, which `risk-policy-off.spec.ts` pins.
   */
  riskPolicyV2: 'ASSISTANT_RISK_POLICY_V2_ENABLED',
  /**
   * RX1 decision 3: a child's report of abuse by someone in the organisation also alerts Ally's
   * safety inbox. Off until Shehbaz confirms the legal advice (condition 9). Needs `riskPolicyV2`.
   */
  allySafetyInbox: 'ASSISTANT_ALLY_SAFETY_INBOX_ENABLED',
  /**
   * MESH2: the wallet. Caps (account month and quarter, bot month, conversation ceiling) with
   * alerts at 50, 80 and 100%, the usage report, the builder's AI and costs settings, and the
   * builder's own OpenRouter key. Off: no new screen, field or check, and the ledger is CR4's.
   */
  meshWallet: 'MESH_WALLET_ENABLED',
  /**
   * MESH3: the recipe. A model, limits and a cost per part of a bot, the reply time limit, the
   * embedding re-read, the converter and its dress rehearsal, and the staff-only safety-model path.
   * Off: `chatbots.recipe` is never read, and every route, limit and screen is today's.
   */
  meshRecipe: 'MESH_RECIPE_ENABLED',
  /**
   * MESH4: the Copilot's model and cost tools (model options, cost by part, cost preview, tests on
   * past chats, head-to-head compares, roll back). Needs `meshRecipe` and `meshWallet` on too. Off:
   * the Copilot is offered none of them and their routes answer `{ enabled: false }`.
   */
  meshCopilotModels: 'MESH_COPILOT_MODELS_ENABLED',
  /**
   * PL1: the parts layout. The bot page's left menu becomes the part list (✓ / ! per part, the
   * checklist's "N left to do" merged in), each part opening its own screen. Off: today's menu.
   * Needs nothing else on; the part list's AI and cost slots appear only with `meshCopilotModels`.
   */
  pl1PartsLayout: 'PL1_PARTS_LAYOUT_ENABLED',
  /**
   * MESH5: the shelf. Ally official parts and each account's own parts, "+ Add from shelf" in the
   * part list (with `pl1PartsLayout`), "Save this part", "Suggest to Ally", and staff's shelf
   * screens. Off: the shelf tables are never read, every shelf route is 404, nothing draws.
   */
  meshShelf: 'MESH_SHELF_ENABLED',
  /**
   * MESH5 §2c: the four starter helpers (fact-checker, translator, tone polisher, summariser) on
   * the shelf and in chats. Needs `meshShelf` and `meshRecipe` (a helper's model and budget live in
   * the recipe). Off: no helper is offered and none runs, whatever a recipe says.
   */
  meshHelpers: 'MESH_HELPERS_ENABLED',
  /**
   * MESH5 §2b: the designer ("Make me a part that…" in the Copilot). Needs `meshShelf` and
   * `meshCopilotModels` (its test on past chats). Off: the Copilot is offered none of its tools.
   */
  meshDesigner: 'MESH_DESIGNER_ENABLED',
  /**
   * MESH5 §2e: shared model wisdom. Nightly scores from the call log and the bench, public
   * benchmarks, proposals Ally approves, and approved suggestions on a part's AI and cost block
   * (with `meshRecipe`). Off: no nightly job runs, every route is 404, nothing draws.
   */
  meshWisdom: 'MESH_WISDOM_ENABLED',
} as const;

export function optInSwitchOn(
  config: Pick<ConfigService, 'get'> | undefined,
  name: (typeof OPT_IN_SWITCHES)[keyof typeof OPT_IN_SWITCHES],
): boolean {
  const raw = config?.get<string | boolean>(name);
  if (raw === undefined || raw === null || raw === '') return false;
  const text = String(raw).trim().toLowerCase();
  return text === 'true' || text === '1' || text === 'on';
}

/**
 * An opt-in switch read straight from the environment, for code that runs where no ConfigService is
 * injected (static validation, pure builders). Same rule as `optInSwitchOn`.
 */
export function optInSwitchFromEnv(
  name: (typeof OPT_IN_SWITCHES)[keyof typeof OPT_IN_SWITCHES],
  env: Record<string, string | undefined> = process.env,
): boolean {
  return optInSwitchOn({ get: (key: string) => env[key] } as never, name);
}

/** SS1: whether guided single sessions are switched on for this platform. */
export function sessionsEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return switchFromEnv(SWITCHES.sessions, env);
}

/** Good Bots phase 5: whether the output screen is switched on. Read on every call. */
export function outputScreenEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return optInSwitchFromEnv(OPT_IN_SWITCHES.outputScreen, env);
}

/**
 * Good Bots phase 5: whether a practice step may be saved and run. Read on every call. Both its own
 * switch and the output screen must be on: role-play is allowed only with every character line
 * screened, so turning the screen off turns the practice step off with it, whatever its own
 * switch says.
 */
export function practiceStepEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    optInSwitchFromEnv(OPT_IN_SWITCHES.practiceStep, env) &&
    outputScreenEnabled(env)
  );
}

/** RX1: whether the risk policy (describe, decide in code, reply families) is on. Read on every call. */
export function riskPolicyV2Enabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return optInSwitchFromEnv(OPT_IN_SWITCHES.riskPolicyV2, env);
}

/** RX1 decision 3: whether Ally's safety inbox is alerted too. Needs the risk policy on. */
export function allySafetyInboxEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    riskPolicyV2Enabled(env) &&
    optInSwitchFromEnv(OPT_IN_SWITCHES.allySafetyInbox, env)
  );
}

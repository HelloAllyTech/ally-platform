import { OPT_IN_SWITCHES, SWITCHES } from './switches';

/**
 * FX21 (TA-9): every switch the assistants run on, in one place: its group, what happens when it is
 * off, how it is flipped, whether it is on by default, and (for one that is off by default) why.
 * The Launch page draws this list with each switch's state in this environment, so "every switch
 * is on unless a row says otherwise" stays true: a new switch in `SWITCHES` or `OPT_IN_SWITCHES`
 * without a row here fails `switch-catalogue.spec.ts`.
 */
export type SwitchGroup =
  | 'money'
  | 'safety'
  | 'good-bots'
  | 'data-jobs'
  | 'whatsapp'
  | 'builder'
  | 'mesh'
  | 'monitoring';

export interface SwitchRow {
  /** The environment variable, or for a database switch the setting and its field. */
  name: string;
  group: SwitchGroup;
  /** What happens when it is off. */
  off: string;
  how: 'server' | 'db';
  defaultOn: boolean;
  /** Required when `defaultOn` is false: what it waits for. */
  whyOff?: string;
  note?: string;
}

export const SWITCH_GROUP_TITLES: Record<SwitchGroup, string> = {
  money: 'Money',
  safety: 'Safety and people',
  'good-bots': 'Good Bots',
  'data-jobs': 'Data jobs',
  whatsapp: 'WhatsApp',
  builder: 'Builder',
  mesh: 'Models and routing (mesh)',
  monitoring: 'Monitoring',
};

const on = (
  name: string,
  group: SwitchGroup,
  off: string,
  extra: Partial<SwitchRow> = {},
): SwitchRow => ({
  name,
  group,
  off,
  how: 'server',
  defaultOn: true,
  ...extra,
});

const optIn = (
  name: string,
  group: SwitchGroup,
  off: string,
  whyOff: string,
  extra: Partial<SwitchRow> = {},
): SwitchRow => ({
  name,
  group,
  off,
  how: 'server',
  defaultOn: false,
  whyOff,
  ...extra,
});

export const SWITCH_CATALOGUE: readonly SwitchRow[] = [
  // Money
  {
    name: 'assistant_credits (enforcement, warningEmails)',
    group: 'money',
    off: 'Nothing limits spending: good bots answer everyone and spend is still recorded. The 50, 80, 95 and 100 percent warning emails stop. Don’t switch this off in production.',
    how: 'db',
    defaultOn: true,
    note: 'A missing row means on. Takes effect within 30 seconds.',
  },
  optIn(
    'ASSISTANT_CREDITS_BLOCK_ON_FEED_OFF',
    'money',
    'A stopped usage feed no longer blocks new spend: work goes ahead with its cost unrecorded, and one warning an hour is logged.',
    'Set to true in production only, where the usage feed from ally-ai runs; local and dev have no feed.',
  ),
  // Safety and people
  on(
    SWITCHES.alertSending,
    'safety',
    'Email, WhatsApp and Slack alerts stop. Rows wait in the outbox, nothing is lost.',
  ),
  on(
    SWITCHES.crisisJob,
    'safety',
    'The one-minute job stops: no holding message, no “no one is available” message, no untaken-flag timer.',
  ),
  on(
    SWITCHES.goLiveGate,
    'safety',
    'The go-live gate stops being enforced on publish, status change and page toggle. The checklist still reads.',
  ),
  on(
    SWITCHES.packReleases,
    'safety',
    'Safety packs are served from the code constants again, not their current release.',
  ),
  on(
    'RESPONDER_AGREEMENT_ENFORCED',
    'safety',
    'The server no longer requires the responder agreement before take-over, reply or read.',
  ),
  on(
    SWITCHES.staffView,
    'safety',
    'Staff’s read-only view of any chatbot stops: staff reads answer 404. Owners’ grants are kept.',
  ),
  on(
    SWITCHES.knowledgePiiReview,
    'safety',
    'Uploads are no longer held for personal-data review.',
  ),
  on(
    SWITCHES.staffGuard,
    'safety',
    'The staff deny guard on platform routes stops.',
  ),
  on(
    SWITCHES.sessionCrisis,
    'safety',
    'Session assistants use the ordinary crisis check and reply.',
  ),
  optIn(
    OPT_IN_SWITCHES.riskPolicyV2,
    'safety',
    'Every assistant runs the crisis check and replies as before RX1.',
    'RX1 approval, condition 6: Shehbaz turns it on.',
  ),
  optIn(
    OPT_IN_SWITCHES.allySafetyInbox,
    'safety',
    'A child’s report of abuse by someone in the organisation alerts the organisation only.',
    'RX1 condition 9: waits for the legal advice. Needs the risk policy on.',
  ),
  optIn(
    OPT_IN_SWITCHES.careTeam,
    'safety',
    'The “Care team assistant (internal)” template is not offered. Assistants already set up with it keep working.',
    'MD1 stop 3: a clinical reviewer signs off the Care team pack first.',
  ),
  // Good Bots (FX21: on by default)
  on(
    SWITCHES.crisisFailClosed,
    'good-bots',
    'On a Mental health bot, a message the crisis check could not judge gets the AI’s answer instead of a short safe reply with helplines.',
  ),
  on(
    SWITCHES.goLiveOwnerTextCheck,
    'good-bots',
    'A good bot’s first go-live no longer checks the owner texts it starts with.',
  ),
  on(
    SWITCHES.copilotOwnerTextCheck,
    'good-bots',
    'Approving a Copilot card that changes owner text no longer runs the owner-text check first.',
  ),
  on(
    SWITCHES.outputScreen,
    'good-bots',
    'Replies on Mental health bots are sent without the harm-list check. Turns the practice step off too.',
  ),
  on(
    SWITCHES.practiceStep,
    'good-bots',
    'Practice steps are refused on save and skipped when a session runs.',
    { note: 'Runs only while the output screen is on too.' },
  ),
  on(
    SWITCHES.sessions,
    'good-bots',
    'Guided sessions are hidden; every assistant runs exactly as before them.',
  ),
  on(
    SWITCHES.sessionResults,
    'good-bots',
    'Anonymous session results are not shown.',
  ),
  on(
    SWITCHES.sessionCheckIn,
    'good-bots',
    'The end-of-session check-in is not offered.',
    {
      note: 'Each assistant also opts in with its own Meta-approved template.',
    },
  ),
  // Data jobs
  on(
    SWITCHES.retentionSweep,
    'data-jobs',
    'The retention sweep refuses to run. It is also blocked until the crisis backfill is done.',
  ),
  on(
    SWITCHES.memoryCutover,
    'data-jobs',
    'Memory deletion refuses to run. A dry run still counts.',
  ),
  on(
    SWITCHES.unpublishBackfill,
    'data-jobs',
    'The unpublish backfill is skipped, even as a dry run.',
  ),
  on(
    SWITCHES.crisisBackfill,
    'data-jobs',
    'The hourly crisis-flag backfill stops. It only writes flag fields and never alerts.',
    {
      note: 'Set ASSISTANT_CRISIS_BACKFILL_DRY_RUN=true to count without writing.',
    },
  ),
  // WhatsApp
  {
    name: 'whatsapp_bot (enabled)',
    group: 'whatsapp',
    off: 'Every WhatsApp message to every assistant is dropped unanswered, crisis messages included.',
    how: 'db',
    defaultOn: true,
    note: 'On in a fresh database (seed). A number still answers only once its connector is set up.',
  },
  on(
    SWITCHES.outbound,
    'whatsapp',
    'Reminders, confirmations and follow-ups wait queued.',
  ),
  on(
    SWITCHES.campaigns,
    'whatsapp',
    'Campaigns stay where they are; nothing new is queued.',
  ),
  on(
    SWITCHES.waSignIn,
    'whatsapp',
    'Signing in on the chat page by WhatsApp is hidden and verify messages are ignored.',
  ),
  optIn(
    OPT_IN_SWITCHES.gupshupSetup,
    'whatsapp',
    'The “Ally sets it up for me, through Gupshup” route is hidden. Connected numbers keep working.',
    'Waits for Gupshup to approve Ally’s Meta Solution ID.',
  ),
  optIn(
    OPT_IN_SWITCHES.gupshupOwnSetup,
    'whatsapp',
    'The “I already use Gupshup” route is hidden. Connected numbers keep working.',
    'Waits for SF1, the WhatsApp safety floor, in production.',
  ),
  // Builder
  optIn(
    OPT_IN_SWITCHES.sentences,
    'builder',
    'Owner rules, reply checks, goals’ offers and People rows are read-only with “Not on yet”.',
    'TE1: Shehbaz turns it on after phase 1’s review.',
  ),
  optIn(
    OPT_IN_SWITCHES.procedures,
    'builder',
    'Steps (procedures) are not offered.',
    'TE1 phase 2: waits for its review.',
  ),
  // AF2 Stop 4 (23 Dec 2026): the new Copilot core is the default; off brings back the old one.
  on('MANAGER_ENABLED', 'builder', 'The Copilot runs on its old orchestrator.'),
  optIn(
    OPT_IN_SWITCHES.pl1PartsLayout,
    'builder',
    'The bot page keeps its old left menu.',
    'Turned on with the mesh launch (LAUNCH-MESH.md).',
  ),
  // Mesh
  optIn(
    'MODEL_ROUTER_ENABLED',
    'mesh',
    'Every job runs on its direct model.',
    'The mesh launch turns routing on job by job (LAUNCH-MESH.md); crisis always stays direct.',
  ),
  optIn(
    OPT_IN_SWITCHES.meshWallet,
    'mesh',
    'No caps, usage report or builder key; the ledger is CR4’s.',
    'The mesh launch (LAUNCH-MESH.md).',
  ),
  optIn(
    OPT_IN_SWITCHES.meshRecipe,
    'mesh',
    'Recipes are never read; every route, limit and screen is today’s.',
    'The mesh launch (LAUNCH-MESH.md).',
  ),
  optIn(
    OPT_IN_SWITCHES.meshCopilotModels,
    'mesh',
    'The Copilot is offered no model or cost tools.',
    'The mesh launch (LAUNCH-MESH.md). Needs the recipe and the wallet.',
  ),
  optIn(
    OPT_IN_SWITCHES.meshShelf,
    'mesh',
    'Shelf routes answer 404 and nothing draws.',
    'The mesh launch (LAUNCH-MESH.md).',
  ),
  optIn(
    OPT_IN_SWITCHES.meshHelpers,
    'mesh',
    'No helper is offered and none runs.',
    'The mesh launch (LAUNCH-MESH.md). Needs the shelf and the recipe.',
  ),
  optIn(
    OPT_IN_SWITCHES.meshDesigner,
    'mesh',
    'The Copilot is offered none of the designer’s tools.',
    'The mesh launch (LAUNCH-MESH.md). Needs the shelf and Copilot models.',
  ),
  optIn(
    OPT_IN_SWITCHES.meshWisdom,
    'mesh',
    'No nightly wisdom job runs; its routes answer 404.',
    'The mesh launch (LAUNCH-MESH.md).',
  ),
  // Monitoring
  on('ASSISTANT_MONITOR_ENABLED', 'monitoring', 'All monitoring checks stop.', {
    note: 'Each check (ledger, outbox, untaken, cost records, unpriced, feed, retention) also has its own ASSISTANT_MONITOR_<CHECK>_ENABLED.',
  }),
];

/** On unless set to false, 0 or off (a default-on switch); on only when true, 1 or on (opt-in). */
export function envSwitchState(
  row: SwitchRow,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env[row.name];
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return row.defaultOn;
  }
  const text = String(raw).trim().toLowerCase();
  return row.defaultOn
    ? !(text === 'false' || text === '0' || text === 'off')
    : text === 'true' || text === '1' || text === 'on';
}

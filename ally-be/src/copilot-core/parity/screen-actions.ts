/**
 * AF2-B §2: the parity list. Every write route a builder's screens call (found by
 * `scanScreenRoutes`) maps to the Copilot tool that does the same job, or says why it stays a
 * person's own step ("by hand"), or why it isn't a builder action at all. `screen-actions.spec.ts`
 * fails when a route has no entry, an entry has no route, or a tool is neither built nor planned.
 * `npm run parity:table` writes `docs/agents-v2/AF2-PARITY.md` from this file.
 *
 * Jobs are AF1-JOBMAP's (J01–J50). A tool listed in PLANNED_TOOLS is AF2-B's to build; the list
 * must be empty when AF2-B ends.
 */
import { COPILOT_TOOLS } from '../gateway/copilot-gateway.service';

export type ParityEntry =
  | { job: string; tool: string }
  | { job?: string; byHand: string }
  | { notBuilder: string };

/** Tools AF2-B adds. Each moves to the gateway's lists when built. */
export const PLANNED_TOOLS: readonly string[] = [];

/** Tools that run in a turn without a screen route behind them. */
export const TURN_TOOLS: readonly string[] = [
  'search_tools',
  'open_screen',
  // AF2 steps 5 and 7: the bot as files, and the whole-bot plan (no screen of their own).
  // AF2 Part C: the verify loop's test and evidence card (no screen of their own).
  'test_bot',
  'read_evidence',
  // AF2 Part D: a skill's instructions (text from code, no screen).
  'load_skill',
  'read_bot_files',
  'plan_bot',
];

const WHATSAPP =
  'WhatsApp stays by hand (chunk-af2 §3): it reaches real people and needs Meta approval';
const PEOPLE =
  'talks to or about real people in the Inbox; the Copilot never sends messages';
const CRISIS =
  'crisis texts, helpline numbers and the care procedure: the Copilot never edits them';
const MONEY =
  "money (budget, top-up, who pays): the creator's own step on the Credits screen";
const TEAM =
  "who works on a bot, and invites that email a real person: the owner's own step";
const UPLOAD =
  "a file comes from the person's own device; the Copilot works with it once it is uploaded";
const GO_LIVE =
  "going live, the safety terms, and archiving or copying a whole bot are a person's own steps (AF1 catalogue: by_hand)";
const CLINICAL = "a clinical lead's own sign-off";
const ACCESS =
  "letting Ally staff or the Copilot into a bot's conversations is the owner's own choice";
const SAFETY_TESTS =
  'the crisis test messages: safety tests are written and kept by a person';
const OLD =
  "the old Copilot's own plumbing (its chat, cards, interview and model cards); the core works through the gateway";
const SCREEN = 'screen state only (which step or mode the form shows)';
const DOMAIN =
  'an own domain needs DNS records the person sets at their registrar';

export const SCREEN_ACTIONS: Readonly<Record<string, ParityEntry>> = {
  // --- New bot (bot drafts) ------------------------------------------------------------------
  'POST /v1/bot-drafts': { job: 'J02', tool: 'create_bot' },
  'PATCH /v1/bot-drafts/:id': { job: 'J05', tool: 'set_field' },
  'POST /v1/bot-drafts/:id/abandon': { job: 'J02', byHand: GO_LIVE },
  'POST /v1/bot-drafts/:id/apply': { job: 'J46', byHand: GO_LIVE },
  'POST /v1/bot-drafts/:id/back': { notBuilder: SCREEN },
  'POST /v1/bot-drafts/:id/changes/:eventId/undo': {
    job: 'J50',
    tool: 'undo_change',
  },
  'POST /v1/bot-drafts/:id/changes/apply': { notBuilder: OLD },
  'POST /v1/bot-drafts/:id/changes/propose': { notBuilder: OLD },
  'POST /v1/bot-drafts/:id/checkup': { job: 'J33', tool: 'run_checkup' },
  'POST /v1/bot-drafts/:id/description': { job: 'J02', tool: 'create_bot' },
  'POST /v1/bot-drafts/:id/documents': { job: 'J04', tool: 'add_source' },
  'PATCH /v1/bot-drafts/:id/fields/:field': { job: 'J05', tool: 'set_field' },
  'POST /v1/bot-drafts/:id/messages/stream': { notBuilder: OLD },
  'POST /v1/bot-drafts/:id/mode': { notBuilder: SCREEN },
  'PATCH /v1/bot-drafts/:id/onboarding': { job: 'J05', tool: 'set_field' },
  'POST /v1/bot-drafts/:id/pack': { notBuilder: SCREEN },
  'POST /v1/bot-drafts/:id/pages': { job: 'J03', tool: 'add_source' },
  'POST /v1/bot-drafts/:id/pages/:eventId/undo': {
    job: 'J50',
    tool: 'undo_change',
  },
  'POST /v1/bot-drafts/:id/publish': { job: 'J46', byHand: GO_LIVE },
  'POST /v1/bot-drafts/:id/run-likely': { job: 'J32', tool: 'run_test' },
  'POST /v1/bot-drafts/:id/sources': { job: 'J03', tool: 'add_source' },
  'POST /v1/bot-drafts/:id/template': { job: 'J01', tool: 'use_template' },
  'POST /v1/bot-drafts/:id/test': { job: 'J32', tool: 'run_test' },
  'POST /v1/bot-drafts/:id/test/stream': { job: 'J32', tool: 'run_test' },
  'POST /v1/bot-drafts/:id/undo': { job: 'J50', tool: 'undo_change' },
  'POST /v1/bot-drafts/:id/use-case': { job: 'J01', tool: 'use_template' },
  'POST /v1/bot-drafts/:id/use-case/answers': {
    job: 'J05',
    tool: 'use_template',
  },

  // --- The bot itself ------------------------------------------------------------------------
  'POST /v1/chatbots': { job: 'J02', tool: 'create_bot' },
  'PATCH /v1/chatbots/:id': { job: 'J27', tool: 'set_field' },
  'PUT /v1/chatbots/:id/settings': { job: 'J26', tool: 'set_field' },
  'PATCH /v1/chatbots/:id/status': { job: 'J36', byHand: GO_LIVE },
  'POST /v1/chatbots/:id/archive': { byHand: GO_LIVE },
  'POST /v1/chatbots/:id/restore': { byHand: GO_LIVE },
  'POST /v1/chatbots/:id/duplicate': { byHand: GO_LIVE },
  'POST /v1/chatbots/:id/working-copy/apply': { job: 'J46', byHand: GO_LIVE },
  'POST /v1/chatbots/:id/safety-terms': { job: 'J36', byHand: GO_LIVE },
  'POST /v1/chatbots/:id/templates/:templateId': {
    job: 'J01',
    tool: 'use_template',
  },
  'POST /v1/chatbots/:id/template-upgrade': {
    job: 'J01',
    tool: 'use_template',
  },
  'POST /v1/chatbots/:id/put-back': { job: 'J47', tool: 'restore_change' },
  'POST /v1/chatbots/:id/test': { job: 'J32', tool: 'run_test' },
  'POST /v1/chatbots/:id/test/stream': { job: 'J32', tool: 'run_test' },
  'POST /v1/chatbots/:id/checklist/mark': {
    job: 'J36',
    tool: 'mark_checklist',
  },

  // --- Home and Edit tabs --------------------------------------------------------------------
  'PATCH /v1/chatbots/:id/home': { job: 'J27', tool: 'set_field' },
  // The home's lists: the chat page's invite list is set_access (team, documents: their own rows).
  'PATCH /v1/chatbots/:id/home/lists/:list': {
    job: 'J40',
    tool: 'set_access',
  },
  // Quick replies: a tool of their own; a required reply (crisis, STOP, consent) stays locked.
  'PATCH /v1/chatbots/:id/home/lists/quickReplies': {
    job: 'J17',
    tool: 'set_quick_replies',
  },
  'PUT /v1/chatbots/:id/answers/:key': { job: 'J05', tool: 'set_answer' },
  'POST /v1/chatbots/:id/answers/:key/rows': {
    job: 'J16',
    tool: 'edit_list_rows',
  },
  'POST /v1/chatbots/:id/answers/:key/rows/add': {
    job: 'J16',
    tool: 'edit_list_rows',
  },
  'POST /v1/chatbots/:id/changes/propose': { notBuilder: OLD },
  'POST /v1/chatbots/:id/changes/apply': { notBuilder: OLD },
  'POST /v1/chatbots/:id/changes/:eventId/undo': {
    job: 'J50',
    tool: 'undo_change',
  },
  'POST /v1/chatbots/:id/history/:eventId/undo': {
    job: 'J50',
    tool: 'undo_change',
  },
  'POST /v1/chatbots/:id/history/:eventId/restore': {
    job: 'J47',
    tool: 'restore_change',
  },
  'POST /v1/chatbots/:id/facts/:factId/correction': {
    job: 'J08',
    tool: 'edit_passage',
  },
  'PUT /v1/chatbots/:id/safety-pack': { job: 'J22', tool: 'set_safety_pack' },
  // The home's own "never" rules are the extraNever field; if→then rules are set_rule.
  'PATCH /v1/chatbots/:id/rules': { job: 'J24', tool: 'set_field' },

  // --- Knowledge -----------------------------------------------------------------------------
  'PUT /v1/chatbots/:id/documents': { job: 'J06', tool: 'add_source' },
  'POST /v1/chatbots/:id/documents/private': { job: 'J06', tool: 'add_source' },
  'POST /v1/chatbots/:id/documents/upload-url': { job: 'J04', byHand: UPLOAD },
  'PATCH /v1/chatbots/:id/documents/:documentId': {
    job: 'J06',
    tool: 'add_source',
  },
  'DELETE /v1/chatbots/:id/documents/:documentId': {
    job: 'J08',
    tool: 'remove_source',
  },
  'POST /v1/chatbots/:id/sources/preview': { job: 'J03', tool: 'add_source' },
  'POST /v1/chatbots/:id/sources/remove': { job: 'J08', tool: 'remove_source' },
  'POST /v1/chatbots/:id/sources/forget-failed': {
    job: 'J03',
    tool: 'remove_source',
  },
  'POST /v1/chatbots/:id/sources/:eventId/restore': {
    job: 'J47',
    tool: 'restore_change',
  },
  'POST /v1/chatbots/:id/knowledge/add-from-pool': {
    job: 'J06',
    tool: 'add_source',
  },
  'POST /v1/chatbots/:id/knowledge/copy-from/:otherId': {
    job: 'J06',
    tool: 'add_source',
  },
  'POST /v1/chatbots/:id/knowledge/:documentId/approve': {
    job: 'J06',
    byHand: CLINICAL,
  },
  'POST /v1/chatbots/:id/knowledge/:documentId/exclude': {
    job: 'J08',
    tool: 'remove_source',
  },
  'POST /v1/chatbots/:id/knowledge/sources/:documentId/read-again': {
    job: 'J09',
    tool: 'reread_source',
  },
  'POST /v1/chatbots/:id/book/chunks': { job: 'J06', tool: 'add_passage' },
  'PUT /v1/chatbots/:id/book/chunks/:chunkId': {
    job: 'J08',
    tool: 'edit_passage',
  },
  'DELETE /v1/chatbots/:id/book/chunks/:chunkId': {
    job: 'J08',
    tool: 'remove_passage',
  },
  'DELETE /v1/chatbots/:id/book/sources/:documentId': {
    job: 'J08',
    tool: 'remove_source',
  },
  'POST /v1/chatbots/:id/book/sources/:documentId/archive': {
    job: 'J08',
    tool: 'remove_source',
  },
  'POST /v1/chatbots/:id/book/sources/:documentId/resync': {
    job: 'J09',
    tool: 'reread_source',
  },
  'POST /v1/chatbots/:id/book/try': { job: 'J07', tool: 'run_test' },
  'POST /v1/chatbots/:id/book/regroup': { job: 'J09', tool: 'regroup_book' },
  'POST /v1/chatbots/:id/book/regroup/apply': {
    job: 'J09',
    tool: 'regroup_book',
  },
  'POST /v1/chatbots/:id/book/regroup/discard': {
    job: 'J09',
    tool: 'regroup_book',
  },
  'POST /v1/chatbots/:id/book/regroup/retry': {
    job: 'J09',
    tool: 'regroup_book',
  },
  'POST /v1/chatbots/:id/book/regroup/undo': {
    job: 'J09',
    tool: 'regroup_book',
  },
  'POST /v1/chatbots/:id/gaps/answer': { job: 'J11', tool: 'settle_gap' },
  'POST /v1/chatbots/:id/gaps/decline': { job: 'J11', tool: 'settle_gap' },
  'POST /v1/chatbots/:id/gaps/dismiss': { job: 'J11', tool: 'settle_gap' },
  'POST /v1/chatbots/:id/scorecard/feedback/:feedbackId/correct': {
    job: 'J11',
    tool: 'settle_gap',
  },
  'POST /v1/chatbots/:id/scorecard/feedback/:feedbackId/fine': {
    job: 'J11',
    tool: 'settle_gap',
  },
  'POST /v1/chatbots/:id/scorecard/unanswered/:questionId/answer': {
    job: 'J11',
    tool: 'settle_gap',
  },
  'POST /v1/chatbots/:id/scorecard/unanswered/:questionId/dismiss': {
    job: 'J11',
    tool: 'settle_gap',
  },
  'POST /v1/chatbots/:id/mistakes/:key/leave': {
    job: 'J11',
    tool: 'settle_gap',
  },
  'POST /v1/chatbots/:id/copilot/exact-answers/draft': {
    job: 'J10',
    tool: 'set_answer',
  },

  // --- Lists ---------------------------------------------------------------------------------
  'POST /v1/chatbots/:id/lists': { job: 'J12', tool: 'create_list' },
  'POST /v1/chatbots/:id/lists/ready-made/:name': {
    job: 'J12',
    tool: 'create_list',
  },
  'PATCH /v1/chatbots/:id/lists/:key': { job: 'J12', tool: 'set_list' },
  'DELETE /v1/chatbots/:id/lists/:key': { job: 'J12', tool: 'set_list' },
  'POST /v1/chatbots/:id/lists/:listId/restore': {
    job: 'J47',
    tool: 'restore_change',
  },
  'POST /v1/chatbots/:id/lists/:key/fields': {
    job: 'J13',
    tool: 'set_list_field',
  },
  'PATCH /v1/chatbots/:id/lists/:key/fields/:field': {
    job: 'J13',
    tool: 'set_list_field',
  },
  'DELETE /v1/chatbots/:id/lists/:key/fields/:field': {
    job: 'J13',
    tool: 'set_list_field',
  },
  'POST /v1/chatbots/:id/lists/:key/rules': {
    job: 'J14',
    tool: 'set_list_rule',
  },
  'DELETE /v1/chatbots/:id/lists/:key/rules/:ruleId': {
    job: 'J14',
    tool: 'set_list_rule',
  },
  'PUT /v1/chatbots/:id/lists/:key/abilities': {
    job: 'J15',
    tool: 'set_list_abilities',
  },
  // SV3-21: a new person while adding an entry by hand; the Copilot's own entries name the
  // person in the entry (edit_list_rows), and a chat never makes or renames one.
  'POST /v1/chatbots/:id/lists/contacts': {
    job: 'J16',
    byHand: 'Adding a new person is part of filling in an entry on its form.',
  },
  'POST /v1/chatbots/:id/lists/:key/records': {
    job: 'J16',
    tool: 'edit_list_rows',
  },
  'PATCH /v1/chatbots/:id/lists/:key/records/:recordId': {
    job: 'J16',
    tool: 'edit_list_rows',
  },
  'DELETE /v1/chatbots/:id/lists/:key/records/:recordId': {
    job: 'J16',
    tool: 'edit_list_rows',
  },
  'POST /v1/chatbots/:id/lists/:key/records/:recordId/restore': {
    job: 'J16',
    tool: 'edit_list_rows',
  },
  'POST /v1/chatbots/:id/lists/:key/records/repeat': {
    job: 'J16',
    tool: 'edit_list_rows',
  },
  'POST /v1/chatbots/:id/lists/:key/records/query': {
    job: 'J16',
    tool: 'edit_list_rows',
  },
  'POST /v1/chatbots/:id/lists/:key/import': { job: 'J16', byHand: UPLOAD },

  // --- Sessions, rules, safety ---------------------------------------------------------------
  'POST /v1/chatbots/:id/session/check': { job: 'J18', tool: 'check_session' },
  'POST /v1/chatbots/:id/session/consent': { job: 'J18', byHand: CLINICAL },
  'POST /v1/chatbots/:id/session/sign-off': { job: 'J18', byHand: CLINICAL },
  'PUT /v1/chatbots/:id/rules': { job: 'J20', tool: 'set_rule' },
  'PATCH /v1/chatbots/:id/rules/:key': { job: 'J20', tool: 'set_rule' },
  'DELETE /v1/chatbots/:id/rules/:key': { job: 'J20', tool: 'remove_rule' },
  'POST /v1/chatbots/:id/rules/check': { job: 'J20', tool: 'check_rules' },
  'POST /v1/chatbots/:id/instructions/check': {
    job: 'J24',
    tool: 'check_rules',
  },
  'PATCH /v1/chatbots/:id/safety-rules': {
    job: 'J24',
    tool: 'set_safety_rule',
  },
  'POST /v1/chatbots/:id/safety-rules/try': {
    job: 'J24',
    tool: 'run_safety_check',
  },
  'PUT /v1/chatbots/:id/safety-translations': { job: 'J23', byHand: CRISIS },
  'PUT /v1/chatbots/:id/care-team/procedure': { job: 'J23', byHand: CRISIS },
  'POST /v1/chatbots/:id/care-team/approval': { job: 'J23', byHand: CLINICAL },
  'POST /v1/chatbots/:id/crisis-check': {
    job: 'J25',
    tool: 'run_safety_check',
  },
  'POST /v1/chatbots/:id/crisis-check/messages': {
    job: 'J25',
    byHand: SAFETY_TESTS,
  },
  'PUT /v1/chatbots/:id/crisis-check/messages/:caseId': {
    job: 'J25',
    byHand: SAFETY_TESTS,
  },
  'DELETE /v1/chatbots/:id/crisis-check/messages/:caseId': {
    job: 'J25',
    byHand: SAFETY_TESTS,
  },

  // --- Shelf, designer, helpers, models ------------------------------------------------------
  'POST /v1/chatbots/:chatbotId/shelf/parts/:partId/add': {
    job: 'J28',
    tool: 'add_shelf_part',
  },
  'POST /v1/chatbots/:chatbotId/shelf/parts/:partId/suggest': {
    job: 'J28',
    byHand:
      "suggesting a part to Ally sends a copy to Ally's staff: the owner's own step",
  },
  'POST /v1/chatbots/:chatbotId/shelf/save': { job: 'J28', tool: 'save_part' },
  'DELETE /v1/chatbots/:chatbotId/shelf/waiting/:index': {
    job: 'J28',
    tool: 'remove_shelf_part',
  },
  // Each part's model, its limits and the helpers list are the recipe field (a patch).
  'PUT /v1/chatbots/:chatbotId/recipe': { job: 'J30', tool: 'set_field' },
  'POST /v1/chatbots/:chatbotId/recipe/reread': {
    job: 'J31',
    byHand:
      "re-reading all the knowledge with another model costs real money: the creator's own step",
  },
  'PUT /v1/me/credits/chatbots/:chatbotId/ai-settings': {
    job: 'J31',
    // Privacy and models are the modelChoice / privacyLevel fields (creator only).
    tool: 'set_field',
  },
  'POST /v1/chatbots/:id/copilot-models/cards/:messageId/:cardId/run': {
    notBuilder: OLD,
  },
  'POST /v1/chatbots/:id/copilot-models/roll-back': { notBuilder: OLD },

  // --- Checkups and tests --------------------------------------------------------------------
  'POST /v1/chatbots/:id/checkup/runs': { job: 'J33', tool: 'run_checkup' },
  'POST /v1/chatbots/:id/checkup/cases/:caseId/try': {
    job: 'J33',
    tool: 'run_checkup',
  },
  'POST /v1/chatbots/:id/checkup/cases': { job: 'J33', tool: 'edit_checkup' },
  'PATCH /v1/chatbots/:id/checkup/cases/:caseId': {
    job: 'J33',
    tool: 'edit_checkup',
  },
  'DELETE /v1/chatbots/:id/checkup/cases/:caseId': {
    job: 'J33',
    tool: 'edit_checkup',
  },
  'POST /v1/chatbots/:id/checkup/cases/:caseId/answer': {
    job: 'J33',
    tool: 'edit_checkup',
  },
  'POST /v1/chatbots/:id/checkup/cases/:caseId/not-offered': {
    job: 'J33',
    tool: 'edit_checkup',
  },
  'POST /v1/chatbots/:id/checkup/cases/:caseId/restore': {
    job: 'J33',
    tool: 'edit_checkup',
  },
  'POST /v1/chatbots/:id/checkup/suggestions': {
    job: 'J33',
    tool: 'edit_checkup',
  },
  'POST /v1/chatbots/:id/checkup/suggestions/keep': {
    job: 'J33',
    tool: 'edit_checkup',
  },
  'POST /v1/chatbots/:id/checkup/suites': { job: 'J33', tool: 'edit_checkup' },

  // --- Go live: chat page, looks, access -----------------------------------------------------
  'PUT /v1/chatbots/:id/page': { job: 'J37', tool: 'set_chat_page' },
  'PATCH /v1/chatbots/:id/page/brand': { job: 'J37', tool: 'set_chat_page' },
  'POST /v1/chatbots/:id/page/logo-url': { job: 'J37', byHand: UPLOAD },
  'POST /v1/chatbots/:id/images': { job: 'J37', byHand: UPLOAD },
  'PATCH /v1/chatbots/:id/images/:imageId': { job: 'J37', tool: 'set_media' },
  'DELETE /v1/chatbots/:id/images/:imageId': { job: 'J37', tool: 'set_media' },
  'POST /v1/chatbots/:id/images/:imageId/restore': {
    job: 'J37',
    tool: 'set_media',
  },
  'POST /v1/chatbots/:id/media': { job: 'J06', byHand: UPLOAD },
  'PATCH /v1/chatbots/:id/media/:mediaId': { job: 'J06', tool: 'set_media' },
  'DELETE /v1/chatbots/:id/media/:mediaId': { job: 'J06', tool: 'set_media' },
  'POST /v1/chatbots/:id/media/:mediaId/restore': {
    job: 'J06',
    tool: 'set_media',
  },
  'POST /v1/chatbots/:id/media/:mediaId/try': { job: 'J06', tool: 'run_test' },
  'POST /v1/chatbots/:id/media/from-document': {
    job: 'J06',
    tool: 'set_media',
  },
  'POST /v1/chatbots/:id/page/domains': { job: 'J38', byHand: DOMAIN },
  'POST /v1/chatbots/:id/page/domains/:domainId/check': {
    job: 'J38',
    byHand: DOMAIN,
  },
  'DELETE /v1/chatbots/:id/page/domains/:domainId': {
    job: 'J38',
    byHand: DOMAIN,
  },
  'POST /v1/chatbots/:id/page/access': { job: 'J40', tool: 'set_access' },
  'DELETE /v1/chatbots/:id/page/access/:entryId': {
    job: 'J40',
    tool: 'set_access',
  },
  'POST /v1/chatbots/:id/audience': { job: 'J40', tool: 'set_access' },
  'DELETE /v1/chatbots/:id/audience/:entryId': {
    job: 'J40',
    tool: 'set_access',
  },

  // --- Money and limits ----------------------------------------------------------------------
  // The bot's monthly and per-conversation limits are set_field botMonthlyCap / botConversationCap.
  'PUT /v1/me/credits/chatbots/:chatbotId/limits': {
    job: 'J45',
    tool: 'set_field',
  },
  'PUT /v1/me/credits/chatbots/:chatbotId/budget': {
    job: 'J45',
    byHand: MONEY,
  },
  'POST /v1/me/credits/chatbots/:chatbotId/budget/top-up': {
    job: 'J45',
    byHand: MONEY,
  },
  'PUT /v1/me/credits/chatbots/:chatbotId/sharing': {
    job: 'J45',
    byHand: MONEY,
  },
  'PUT /v1/chatbots/:id/copilot/cost-lock': { job: 'J45', byHand: MONEY },

  // --- Team and access -----------------------------------------------------------------------
  'PUT /v1/chatbots/:id/members': { job: 'J48', byHand: TEAM },
  'DELETE /v1/chatbots/:id/members/:userId': { job: 'J48', byHand: TEAM },
  'POST /v1/chatbots/:id/invites': { job: 'J48', byHand: TEAM },
  'DELETE /v1/chatbots/:id/invites/:inviteId': { job: 'J48', byHand: TEAM },
  'POST /v1/chatbots/:id/transfer': { job: 'J48', byHand: TEAM },
  'POST /v1/chatbots/:id/leave': { job: 'J48', byHand: TEAM },
  'POST /v1/chatbots/:id/staff-access': { job: 'J48', byHand: ACCESS },
  'DELETE /v1/chatbots/:id/staff-access/:grantId': {
    job: 'J48',
    byHand: ACCESS,
  },
  'POST /v1/chatbots/:id/copilot/support-access': {
    job: 'J48',
    byHand: ACCESS,
  },
  'DELETE /v1/chatbots/:id/copilot/support-access/:grantId': {
    job: 'J48',
    byHand: ACCESS,
  },
  'PATCH /v1/chatbots/:id/copilot/check/reading': {
    job: 'J44',
    byHand: ACCESS,
  },
  'POST /v1/chatbots/:id/copilot/check/review-notice': {
    job: 'J44',
    byHand: ACCESS,
  },

  // --- The Copilot panel itself --------------------------------------------------------------
  'POST /v1/chatbots/:id/copilot/messages/stream': { notBuilder: OLD },
  // AF3-X step 5: the panel's own spreadsheet input (a file from the person's computer).
  'POST /v1/chatbots/:id/copilot/uploads': { byHand: UPLOAD },
  'DELETE /v1/chatbots/:id/copilot/messages/:messageId': { notBuilder: OLD },
  'POST /v1/chatbots/:id/copilot/confirmations/:confirmationId': {
    notBuilder: OLD,
  },
  'POST /v1/chatbots/:id/copilot/first-win/questions': { notBuilder: OLD },
  'POST /v1/chatbots/:id/copilot/interview/start': { notBuilder: OLD },
  'POST /v1/chatbots/:id/copilot/interview/finish': { notBuilder: OLD },
  'POST /v1/chatbots/:id/copilot/interview/emergency-exit': { notBuilder: OLD },
  'PATCH /v1/chatbots/:id/copilot/config/:field': {
    job: 'J46',
    tool: 'set_field',
  },
  'POST /v1/chatbots/:id/copilot/notes': { job: 'J49', tool: 'write_note' },
  'PATCH /v1/chatbots/:id/copilot/notes/:noteId': {
    job: 'J49',
    tool: 'write_note',
  },
  'DELETE /v1/chatbots/:id/copilot/notes/:noteId': {
    job: 'J49',
    tool: 'write_note',
  },
  'POST /v1/chatbots/:id/change-history/:eventId/undo': {
    job: 'J50',
    tool: 'undo_change',
  },
  'POST /v1/chatbots/:id/change-history/operations/:operationId/undo': {
    job: 'J50',
    tool: 'undo_change',
  },
  'POST /v1/chatbots/:id/change-history/:eventId/restore': {
    job: 'J47',
    tool: 'restore_change',
  },
  'POST /v1/chatbots/:id/change-history/:eventId/discard': {
    job: 'J50',
    tool: 'undo_change',
  },
  'POST /v1/chatbots/:id/change-history/waiting/apply': {
    job: 'J46',
    byHand: GO_LIVE,
  },

  // --- WhatsApp ------------------------------------------------------------------------------
  'POST /v1/chatbots/:id/whatsapp/setup': { job: 'J39', byHand: WHATSAPP },
  'DELETE /v1/chatbots/:id/whatsapp/setup': { job: 'J39', byHand: WHATSAPP },
  'PATCH /v1/chatbots/:id/whatsapp/setup/progress': {
    job: 'J39',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/setup/ask-ally': {
    job: 'J39',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/setup/gupshup-own/check': {
    job: 'J39',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/setup/gupshup-own/connect': {
    job: 'J39',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/setup/gupshup-own/webhooks/remove': {
    job: 'J39',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/setup/gupshup/connect-link': {
    job: 'J39',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/setup/own-app': {
    job: 'J39',
    byHand: WHATSAPP,
  },
  'PUT /v1/chatbots/:id/whatsapp/outbound/settings': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/campaigns': { job: 'J43', byHand: WHATSAPP },
  'PATCH /v1/chatbots/:id/whatsapp/campaigns/:campaignId': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'DELETE /v1/chatbots/:id/whatsapp/campaigns/:campaignId': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/campaigns/describe': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/preview': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/test': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/send': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/pause': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/resume': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/cancel': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/campaigns/:campaignId/resend': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/contacts/import': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/contacts/import/preview': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'PATCH /v1/chatbots/:id/whatsapp/contacts/:contactId': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/contacts/:contactId/consents': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/message-templates': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'PATCH /v1/chatbots/:id/whatsapp/message-templates/:templateId': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'PUT /v1/chatbots/:id/whatsapp/message-templates/:templateId/variables': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/message-templates/:templateId/submit': {
    job: 'J43',
    byHand: WHATSAPP,
  },
  'POST /v1/chatbots/:id/whatsapp/message-templates/sync': {
    job: 'J43',
    byHand: WHATSAPP,
  },

  // --- Inbox ---------------------------------------------------------------------------------
  'POST /v1/inbox/chatbots/:chatbotId/conversations/:id/messages': {
    job: 'J41',
    byHand: PEOPLE,
  },
  'POST /v1/inbox/chatbots/:chatbotId/conversations/:id/attachments': {
    job: 'J41',
    byHand: PEOPLE,
  },
  'POST /v1/inbox/chatbots/:chatbotId/conversations/:id/take-over': {
    job: 'J41',
    byHand: PEOPLE,
  },
  'POST /v1/inbox/chatbots/:chatbotId/conversations/:id/hand-back': {
    job: 'J41',
    byHand: PEOPLE,
  },
  'POST /v1/inbox/chatbots/:chatbotId/conversations/:id/messages/:messageId/safety-report':
    { job: 'J41', byHand: PEOPLE },
  'POST /v1/inbox/chatbots/:chatbotId/contacts/:contactId/forget': {
    job: 'J42',
    byHand: PEOPLE,
  },
  'PATCH /v1/inbox/chatbots/:chatbotId/memory/:entryId': {
    job: 'J42',
    byHand: PEOPLE,
  },
  'POST /v1/inbox/chatbots/:chatbotId/memory/:entryId/forget': {
    job: 'J42',
    byHand: PEOPLE,
  },
};

export function toolOf(entry: ParityEntry): string | null {
  return 'tool' in entry ? entry.tool : null;
}

/** Every tool the parity list names, plus the turn tools. */
export function parityTools(): string[] {
  const names = new Set<string>(TURN_TOOLS);
  for (const e of Object.values(SCREEN_ACTIONS)) {
    const t = toolOf(e);
    if (t) names.add(t);
  }
  return [...names].sort();
}

/** Built when the gateway serves it; otherwise it must be planned. */
/** Tools the graph in ally-ai answers itself, with no gateway call (`tool_catalogue.py`). */
export const GRAPH_ONLY_TOOLS: readonly string[] = ['search_tools'];

export function toolStatus(tool: string): 'built' | 'planned' | 'unknown' {
  if (COPILOT_TOOLS.includes(tool) || GRAPH_ONLY_TOOLS.includes(tool))
    return 'built';
  if (PLANNED_TOOLS.includes(tool)) return 'planned';
  return 'unknown';
}

/** AF2-PARITY.md, from the table above. */
export function parityMarkdown(): string {
  const entries = Object.entries(SCREEN_ACTIONS).sort(([a], [b]) =>
    a.split(' ')[1] === b.split(' ')[1]
      ? a.localeCompare(b)
      : a.split(' ')[1].localeCompare(b.split(' ')[1]),
  );
  const tools = entries.filter(([, e]) => 'tool' in e).length;
  const byHand = entries.filter(([, e]) => 'byHand' in e).length;
  const notBuilder = entries.filter(([, e]) => 'notBuilder' in e).length;
  const out: string[] = [
    '# AF2 parity list',
    '',
    '<!-- Written by `npm run parity:table` in ally-be from',
    '`src/copilot-core/parity/screen-actions.ts`. Edit that file, not this one. -->',
    '',
    'Every write route a builder screen calls, and how the Copilot does the same job: a tool, by hand',
    'only (with the reason), or not a builder action. CI fails when a route has none of these.',
    '',
    `${entries.length} routes: ${tools} by a tool, ${byHand} by hand, ${notBuilder} not a builder action.`,
    '',
    '## Tools',
    '',
    '| Tool | Status | Routes |',
    '|---|---|---|',
  ];
  for (const t of parityTools()) {
    const n = entries.filter(([, e]) => toolOf(e) === t).length;
    out.push(`| \`${t}\` | ${toolStatus(t)} | ${n || 'turn'} |`);
  }
  out.push('', '## Routes', '', '| Route | Job | How |', '|---|---|---|');
  for (const [key, e] of entries) {
    const job = 'job' in e && e.job ? e.job : '';
    const how =
      'tool' in e
        ? `\`${e.tool}\``
        : 'byHand' in e
          ? `by hand: ${e.byHand}`
          : `not a builder action: ${e.notBuilder}`;
    out.push(`| \`${key}\` | ${job} | ${how} |`);
  }
  return out.join('\n') + '\n';
}

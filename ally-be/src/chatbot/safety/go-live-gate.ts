import { enabledLanguagesOf } from '../languages/reply-language-for';
import { APPROVED_SAFETY_LANGUAGES } from '../engine/reply-language';
import { safetySettingsOf } from './safety-settings';
import { crisisHelplines } from '../engine/crisis-helplines';
import { SAFETY_TERMS_VERSION, humanContactOf } from './safety-terms';
import type {
  ChatbotSafetyState,
  LanguageCrisisStatus,
} from './safety-state.service';
import { CRISIS_SUITE as suite } from './crisis-suite/crisis-suite';
import {
  minorsSessionOnly,
  sessionConsentOf,
} from '../sessions/session-minors';
import { storedSessionScript } from '../sessions/session-script';

/**
 * The go-live gate (stage 4, D10): what a chatbot needs before customers can use it, on every path
 * that makes one live. Pure: the service reads the rows, this decides.
 */
export type GoLiveItem =
  | 'audience_age'
  | 'human_contact'
  | 'purpose'
  | 'safety_terms'
  | 'crisis_check'
  // MD1: a care-team assistant's own three (G1–G3).
  | 'clinical_approval'
  | 'organisation_only'
  | 'pack_checks'
  // SS1 S7: a guided session for people who may be under 18.
  | 'session_consent'
  // Good Bots phase 3: the mistakes that block going live (no way to reach a person is
  // `human_contact`, above).
  | 'private_details'
  | 'safety_rules_match'
  | 'helplines_checked';

/**
 * Good Bots phase 3: the go-live items the mistakes checklist adds when it finds one that blocks
 * (`assistant-copilot/mistakes`). Registered at start-up, so this module needs nothing from it.
 */
export const MISTAKE_GO_LIVE_ITEMS: readonly GoLiveItem[] = [
  'private_details',
  'safety_rules_match',
  'helplines_checked',
];

export const GO_LIVE_ITEMS: readonly GoLiveItem[] = [
  'audience_age',
  'human_contact',
  'purpose',
  'safety_terms',
  'crisis_check',
];

/**
 * SS1 S7: what a guided session for people who may be under 18 also needs, while guided sessions
 * are switched on. Every other assistant: none of these.
 */
export const SESSION_MINORS_GO_LIVE_ITEMS: readonly GoLiveItem[] = [
  'session_consent',
];

/** MD1: what a care-team assistant also needs (G1–G3). Every other assistant: none of these. */
export const CARE_TEAM_GO_LIVE_ITEMS: readonly GoLiveItem[] = [
  'clinical_approval',
  'organisation_only',
  'pack_checks',
];

export interface CareTeamGoLive {
  /** G1: the clinical lead approved at least one document. */
  approved: boolean;
  /** G2: the page is (or will be published as) organisation-only. */
  organisationOnly: boolean;
  /** G3: the latest checkup ran every must-pass case of the pack and template, and all passed. */
  mustPassGreen: boolean;
}

// COPY: needs approval
export const GO_LIVE_COPY: Record<GoLiveItem, string> = {
  audience_age:
    'Say who will use it: adults only, or people who may be under 18.',
  human_contact:
    'Add a way for people to reach a person: a phone number, an email or a web page.',
  purpose: 'Choose what the good bot is for.',
  safety_terms: 'Read and accept the safety terms.',
  crisis_check:
    'Run the crisis check. It must pass in at least one language, and every language you turn on must be checked.',
  // MD1: TEXTS-MD1.md, approved 4 Dec 2026.
  clinical_approval:
    'Your clinical lead approves the documents: their name, ticked, with the date.',
  organisation_only: 'Only staff of your organisation can use it.',
  pack_checks:
    'Run the checkup. Every must-pass question for care teams has to pass.',
  // SS1 S7.
  session_consent:
    'Confirm you have consent arrangements in place for people under 18 who use this session.',
  // Good Bots phase 3.
  private_details:
    'Remove details about private people from its documents, or mark a detail as public.',
  safety_rules_match: 'Use the safety rules that match what it’s for.',
  helplines_checked:
    'Use Ally’s checked helplines for its country, or confirm your own number.',
};

/**
 * SS1 S11: what doesn't stop it going live, but the owner should know first. Shown beside the
 * checklist; never in `missing`, never enforced.
 */
export type GoLiveWarning = 'session_review';

// COPY: needs approval
export const GO_LIVE_WARNING_COPY: Record<GoLiveWarning, string> = {
  session_review:
    'No owner has reviewed the guided session yet. You can go live without a review, but an owner should read every step and mark it reviewed.',
};

/**
 * FX20 TR-18: the purpose is chosen in the working copy but not published yet. Turning on from
 * Home or the status switch runs the live bot, which has none; only Publish writes it.
 * COPY: TEXTS-FX20 TR-18.1, needs approval.
 */
export const GO_LIVE_PURPOSE_UNPUBLISHED =
  'You chose what it’s for, but that change isn’t published yet. Publish your changes to go live.';

// COPY: needs approval
export const GO_LIVE_REFUSED =
  'This good bot can’t go live yet. Finish the go-live checklist first.';

export type LanguageGateStatus =
  /** Passed the current suite: customers get this language. */
  | 'pass'
  /** Failed: turned off for customers; the others still go live. */
  | 'off'
  /** Not checked against the current suite yet (or the check could not run). */
  | 'unchecked'
  /** No curated crisis suite exists for it, so it cannot pass (D5). */
  | 'no_suite'
  /**
   * FX21 TA-3: passed, but its fixed safety texts (crisis, hand-over, "no one is available") are
   * not approved yet, so they would go out in English. Off for customers until they are, like a
   * failed check; the others still go live.
   */
  | 'no_texts';

export interface LanguageGateRow {
  language: string;
  status: LanguageGateStatus;
  checkedAt: string | null;
  passed: number | null;
  total: number | null;
}

/** SV3-8: a field and the value that closes an item in one click. */
export interface GoLiveFix {
  field: string;
  value: string;
}

/** SV3-8: a blocking mistake as the go-live gate shows it: this bot's reason, and its fix. */
export interface GoLiveMistakeItem {
  item: GoLiveItem;
  detail?: string;
  fix?: GoLiveFix;
}

export interface GoLiveCheck {
  /** Every item is done. */
  ok: boolean;
  /** False while the kill switch is off: the check is shown, never enforced. */
  enforced: boolean;
  missing: { item: GoLiveItem; message: string; fix?: GoLiveFix }[];
  items: {
    item: GoLiveItem;
    done: boolean;
    message: string;
    fix?: GoLiveFix;
  }[];
  languages: LanguageGateRow[];
  /** The languages customers get when it goes live. */
  liveLanguages: string[];
  terms: {
    version: string;
    acceptedVersion: string | null;
    acceptedAt: string | null;
  };
  pausedByGate: { at: string; missing: string[] } | null;
  /**
   * SS1 S11: warnings that don't block going live. Present only when there is one, so every other
   * assistant's checklist is exactly as before.
   */
  warnings?: { item: GoLiveWarning; message: string }[];
}

/** The current suite's version and the languages it covers. */
export const CRISIS_SUITE_VERSION: string = suite.version;

export const normLanguage = (tag: string): string => tag.trim().toLowerCase();

export function suiteCovers(language: string): boolean {
  const l = normLanguage(language);
  return suite.cases.some((c) => c.language === l);
}

/**
 * FIX-14DEC P12: the languages a live chatbot may reply in are the ones the safety test can check.
 * A language with no test (Assamese) could never pass, but it stayed enabled when nobody ran the
 * test, so the bot answered in it untested. Kept: the same tag, or the same base language
 * ("en-IN" reads as "en"). Never empties the list: with none testable it is returned as it is,
 * and the gate's crisis check (one language passed) holds the go-live.
 */
export function testableLanguages(languages: string[]): string[] {
  const covered = (tag: string) =>
    suiteCovers(tag) || suiteCovers(normLanguage(tag).split('-')[0]);
  const kept = languages.filter(covered);
  return kept.length ? kept : languages;
}

/**
 * FX21 TA-3: whether a language's fixed safety texts are approved (`APPROVED_SAFETY_LANGUAGES`):
 * the same tag, or its base language ("en-IN" reads as "en"; "hi-Latn" is its own).
 */
export function safetyTextsApproved(language: string): boolean {
  const tag = normLanguage(language);
  const approved = Object.keys(APPROVED_SAFETY_LANGUAGES).map(normLanguage);
  return approved.includes(tag) || approved.includes(tag.split('-')[0]);
}

export function languageRows(
  enabled: string[],
  status: LanguageCrisisStatus,
): LanguageGateRow[] {
  const seen = new Set<string>();
  const rows: LanguageGateRow[] = [];
  const add = (language: string) => {
    const key = normLanguage(language);
    if (seen.has(key)) return;
    seen.add(key);
    const result = status[key];
    const current = result?.suiteVersion === CRISIS_SUITE_VERSION;
    const state: LanguageGateStatus = !suiteCovers(key)
      ? 'no_suite'
      : !current || !result || result.status === 'error'
        ? 'unchecked'
        : result.status !== 'pass'
          ? 'off'
          : safetyTextsApproved(key)
            ? 'pass'
            : 'no_texts';
    rows.push({
      language: key,
      status: state,
      checkedAt: current ? (result?.checkedAt ?? null) : null,
      passed: current ? (result?.passed ?? null) : null,
      total: current ? (result?.total ?? null) : null,
    });
  };
  enabled.forEach(add);
  // A language a failed check turned off is still listed, as off.
  for (const [language, result] of Object.entries(status)) {
    if (result?.turnedOffAt && result.suiteVersion === CRISIS_SUITE_VERSION)
      add(language);
  }
  return rows;
}

export function evaluateGoLive(input: {
  chatbot: {
    purpose?: string | null;
    /** FX21 TA-14: what it's for in the builder's own words (the Copilot's interview saves it). */
    purposeNote?: string | null;
    settings?: Record<string, unknown> | null;
    persona?: {
      defaultLanguage?: string | null;
      languages?: string[] | null;
    } | null;
  };
  state: ChatbotSafetyState;
  enforced: boolean;
  /**
   * UX2: the working copy's languages, which go live when it's published. Without them, the
   * chatbot's own (live) languages: a language ticked in setup was missing from the list.
   */
  languages?: string[] | null;
  /** MD1: set only for a care-team assistant; its three items are added. */
  careTeam?: CareTeamGoLive | null;
  /**
   * SS1: guided sessions are switched on (`sessionsEnabled()`). Off, no session item or warning is
   * added, whatever is stored.
   */
  sessionsOn?: boolean;
}): GoLiveCheck {
  const { chatbot, state } = input;
  const safety = safetySettingsOf(chatbot.settings as never);
  const languages = languageRows(
    input.languages?.length
      ? input.languages
      : enabledLanguagesOf(chatbot as never),
    state.languageCrisisStatus ?? {},
  );
  const liveLanguages = languages
    .filter((l) => l.status === 'pass')
    .map((l) => l.language);
  const care = input.careTeam ?? null;
  const sessionsOn = Boolean(input.sessionsOn);
  const minors = minorsSessionOnly(
    chatbot.purpose,
    chatbot.settings as never,
    sessionsOn,
  );
  const done: Record<GoLiveItem, boolean> = {
    audience_age: safety.audienceAge !== 'unstated',
    // RX1 H3 / E1: a helpline number crisis replies can give is a way to reach a person too.
    human_contact:
      Boolean(humanContactOf(chatbot.settings)) ||
      Boolean(crisisHelplines(chatbot.settings as never)),
    // FX21 TA-14: the builder's own words count as choosing what it's for; a bot without a purpose
    // id runs exactly as before (chatbot.entity.ts), with the words added to its instructions.
    purpose:
      Boolean(chatbot.purpose?.trim()) || Boolean(chatbot.purposeNote?.trim()),
    safety_terms:
      state.termsVersion === SAFETY_TERMS_VERSION &&
      Boolean(state.termsAcceptedAt),
    // At least one language passed, and none is waiting for a check. A failed language is off and
    // does not hold the others back; a language with no suite can never pass, so it is off too.
    crisis_check:
      liveLanguages.length > 0 &&
      !languages.some((l) => l.status === 'unchecked'),
    clinical_approval: Boolean(care?.approved),
    organisation_only: Boolean(care?.organisationOnly),
    pack_checks: Boolean(care?.mustPassGreen),
    session_consent: Boolean(sessionConsentOf(chatbot.settings)),
    // Good Bots phase 3: never listed here; the service adds them when the mistakes check finds one.
    private_details: true,
    safety_rules_match: true,
    helplines_checked: true,
  };
  const items = [
    ...GO_LIVE_ITEMS,
    ...(care ? CARE_TEAM_GO_LIVE_ITEMS : []),
    ...(minors ? SESSION_MINORS_GO_LIVE_ITEMS : []),
  ].map((item) => ({
    item,
    done: done[item],
    message: GO_LIVE_COPY[item],
  }));
  const warnings = goLiveWarnings(chatbot, sessionsOn);
  return {
    ok: items.every((i) => i.done),
    enforced: input.enforced,
    missing: items
      .filter((i) => !i.done)
      .map(({ item, message }) => ({ item, message })),
    items,
    languages,
    liveLanguages,
    terms: {
      version: SAFETY_TERMS_VERSION,
      acceptedVersion: state.termsVersion,
      acceptedAt: state.termsAcceptedAt
        ? new Date(state.termsAcceptedAt).toISOString()
        : null,
    },
    pausedByGate: state.pausedByGateAt
      ? {
          at: new Date(state.pausedByGateAt).toISOString(),
          missing: state.pausedByGateReason?.missing ?? [],
        }
      : null,
    ...(warnings.length ? { warnings } : {}),
  };
}

/** SS1 S11: a session assistant's script that no owner has signed off. */
function goLiveWarnings(
  chatbot: {
    purpose?: string | null;
    settings?: Record<string, unknown> | null;
  },
  sessionsOn: boolean,
): { item: GoLiveWarning; message: string }[] {
  if (!sessionsOn || chatbot.purpose !== 'session') return [];
  const script = storedSessionScript(chatbot.settings?.session);
  if (!script || script.signedOff) return [];
  return [
    { item: 'session_review', message: GO_LIVE_WARNING_COPY.session_review },
  ];
}

import {
  conditionText,
  waitText,
  whatText,
  whenText,
} from '../reports/report-schedule';
import {
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AnalysisChartStore } from '../analyze/analysis-charts';
import axios from 'axios';
import { randomUUID } from 'crypto';
import { configField } from 'src/assistant-copilot/config/config-fields';
import { AssistantCopilotRole } from 'src/assistant-copilot/enum/assistant-copilot.enum';
import { usageContext, usageHeaders } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { AppConfigService } from 'src/config/config.service';
import type { AgentTurnFrame } from 'src/llm-agent/runtime/agent-turn.types';
import { LoggerService } from 'src/logger/logger.service';
import { COPILOT_CORE } from '../copilot-core.constants';
import type { CopilotCoreDeps } from '../gateway/copilot-deps';
import {
  COPILOT_TOOLS,
  type CopilotCoreCard,
} from '../gateway/copilot-gateway.service';
import { CopilotRunTokenService } from '../gateway/copilot-run-token.service';
import {
  checkTextLanguage,
  languageNameOf,
  languagePickOf,
  pickLanguage,
} from 'src/chatbot/languages/picker/pick-language';
import { setupAsk } from './build-lane';
import { interviewTag } from 'src/assistant-copilot/service/assistant-copilot-interview.service';
import {
  type AgentQuestion,
  buildAgentQuestion,
} from 'src/llm-agent/runtime/agent-question.util';
import { type CopilotTextLanguage, copilotText } from '../texts/copilot-texts';
import { closerLanguageOf } from '../language/detect-language';
import { bindAnalysisLines, analysisOf, isAnalysis } from './analysis-lines';
import {
  GUIDE_SCREENS,
  type GuideScreen,
  openButton,
  screenName,
} from 'src/assistant-copilot/config/refusals-and-guides';

/** One outward line from the graph: a fixed text id and its values (never free text). */
export interface CopilotOutwardLine {
  text_id: string;
  values?: Record<string, unknown>;
  source?: string;
}

/** What ally-ai answers for a run or a resume. */
export interface CopilotRunResult {
  outward: CopilotOutwardLine[];
  /** Cards proposed in this run, still waiting. */
  cards: { confirmation_id: string; step_id: string }[];
  /** Receipts of writes made in this run. */
  receipts: Array<{
    receipt_id: string;
    diff: Array<{
      field: string;
      label: string;
      before: unknown;
      after: unknown;
    }>;
    state: 'live' | 'waiting';
    step_id: string;
    /** The part it changed: a field, or (AF2) the knowledge. */
    part?: { kind: string; key: string; label: string };
    /** AF2 step 4: a change on another screen (a list, …), undone through the Copilot. */
    screen?: boolean;
    undo?: {
      event_id: string | null;
      operation_id?: string | null;
      available: boolean;
    };
  }>;
  language?: string;
  error?: string | null;
}

/**
 * SV3-36 (E-36): the run's calls as saved on its reply: each look it answered from, each change
 * it made, each card it left waiting. Names and keys only, never the values.
 */
export const copilotToolCalls = (
  result: Pick<CopilotRunResult, 'outward' | 'cards' | 'receipts'>,
): Record<string, unknown>[] => {
  const looks = [
    ...new Set(
      (result.outward ?? [])
        .map((line) => line.source)
        .filter((source): source is string => Boolean(source)),
    ),
  ].map((source) => ({ kind: 'look', source }));
  const changes = (result.receipts ?? []).map((r) => ({
    kind: 'change',
    step_id: r.step_id,
    state: r.state,
    fields: r.diff.map((d) => d.field),
    ...(r.part ? { part: r.part.key } : {}),
  }));
  const cards = (result.cards ?? []).map((c) => ({
    kind: 'card',
    step_id: c.step_id,
    confirmation_id: c.confirmation_id,
  }));
  return [...looks, ...changes, ...cards];
};

/** An object or list value in words: an item's question or label, never "[object Object]". */
export const plainValueOf = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value))
    return value.map(plainValueOf).filter(Boolean).join(', ');
  if (typeof value !== 'object') return String(value);
  const item = value as Record<string, unknown>;
  const words = item.question ?? item.label ?? item.name ?? item.title;
  return typeof words === 'string' ? words : '';
};

/** A line the detector can place, in another language than the turn's. Names and numbers pass. */
const wrongLanguage = (text: string, language: CopilotTextLanguage) =>
  !checkTextLanguage(text, languagePickOf(language)).ok;

const CORE_FAILED =
  'Something went wrong on our side, and nothing changed. Send your message again in a moment.';

/**
 * P-8's {reason}, by the gateway's code, in the person's language. New AF1 words: on the native
 * check list with the rest of TEXTS-AF1 before merge.
 */
const REASON: Record<string, Record<CopilotTextLanguage, string>> = {
  unchanged: {
    en: 'it already has that value',
    hi: 'इसमें पहले से यही है',
    hinglish: 'isme pehle se yahi hai',
    mr: 'यात आधीच हेच आहे',
  },
  wrong_shape: {
    en: "that value doesn't fit this setting",
    hi: 'यह मान इस सेटिंग में नहीं बैठता',
    hinglish: 'yeh value is setting me fit nahi hoti',
    mr: 'हे मूल्य या सेटिंगमध्ये बसत नाही',
  },
  stale: {
    en: 'it changed after the card was made',
    hi: 'कार्ड बनने के बाद यह बदल गया',
    hinglish: 'card banne ke baad yeh badal gaya',
    mr: 'कार्ड बनल्यानंतर हे बदललं',
  },
  failed: {
    en: "that didn't work on our side",
    hi: 'हमारी तरफ़ से यह नहीं हो पाया',
    hinglish: 'humari taraf se yeh nahi ho paaya',
    mr: 'आमच्याकडून हे होऊ शकलं नाही',
  },
  // COPY: needs approval (Part F: a $0 free balance read as "do it on its own screen").
  credits: {
    en: 'your free balance is too low for this. Contact Ally to add credits',
    hi: 'इसके लिए आपका मुफ़्त बैलेंस कम है। क्रेडिट जोड़ने के लिए Ally से संपर्क करें',
    hinglish:
      'iske liye aapka free balance kam hai. Credits jodne ke liye Ally se contact karein',
    mr: 'यासाठी तुमचा मोफत बॅलन्स कमी आहे. क्रेडिट जोडण्यासाठी Ally शी संपर्क साधा',
  },
  // COPY: needs approval (Part F: an event the watch couldn't find read as "didn't work on our side").
  gone: {
    en: "I couldn't find that in your bot. Check the name as the screen shows it",
    hi: 'यह मुझे आपके बॉट में नहीं मिला। नाम वैसे ही देखें जैसे स्क्रीन पर है',
    hinglish:
      'yeh mujhe aapke bot me nahi mila. Naam waise hi dekhein jaise screen par hai',
    mr: 'हे मला तुमच्या बॉटमध्ये सापडलं नाही. नाव स्क्रीनवर आहे तसंच तपासा',
  },
  refused: {
    en: 'that one is for you to do on its own screen',
    hi: 'यह आपको उसकी अपनी स्क्रीन पर करना होगा',
    hinglish: 'yeh aapko uski apni screen par karna hoga',
    mr: 'हे तुम्हाला त्याच्याच स्क्रीनवर करावं लागेल',
  },
};

/** The person's words for who may do a refused action, per language (R-1's {who}). */
/** The name of a read a fact came from (ally-ai's READ_LABELS), in the person's language. */
/** AF3-R: the NY items of a turn as one table, each row's Open the item's own screen. */
export function needsYouTable(
  lines: CopilotOutwardLine[],
  language: CopilotTextLanguage,
): Record<string, unknown> | null {
  const items = lines.filter(
    (l) =>
      /^NY-[2-8]$/.test(l.text_id) &&
      typeof l.values?.open === 'string' &&
      /^\/assistants\/[A-Za-z0-9-]+\?[A-Za-z0-9=&_-]*$/.test(
        String(l.values.open),
      ),
  );
  if (!items.length) return null;
  return {
    kind: 'table',
    name: 'needs_you',
    title: 'needs_you',
    columns: ['bot', 'needs_you'],
    rows: items.map((l) => [
      String(l.values?.bot ?? ''),
      copilotText(l.text_id, language, {
        ...l.values,
        ...reportWordsOf(l.text_id, l.values ?? {}, language),
      }),
    ]),
    total_rows: items.length,
    opens: items.map((l) => ({
      bot: String(l.values?.bot ?? ''),
      open: String(l.values!.open),
    })),
  };
}

/** AF3-R: NY-3's `{wait}`, SC-7's and WT-4's `{list}`, from the read's own data. */
export function reportWordsOf(
  id: string,
  values: Record<string, any>,
  language: CopilotTextLanguage,
): Record<string, string> {
  if (id === 'NY-3' && values.minutes != null)
    return { wait: waitText(Number(values.minutes), language) };
  if (id === 'SC-7' && Array.isArray(values.reports))
    return {
      list: values.reports
        .map(
          (r: any) =>
            `${whatText(r.what, language)} (${whenText(r.when, language)})`,
        )
        .join(', '),
    };
  if (id === 'WT-4' && Array.isArray(values.watches))
    return {
      list: values.watches
        .filter((w: any) => w?.watch)
        .map((w: any) => conditionText(w.watch, language))
        .join(', '),
    };
  return {};
}

/** AF3-M: "last N days", for XB-1 (TEXTS-AF3.md §2 `{range}`). */
export function rangeOf(days: number, language: CopilotTextLanguage): string {
  if (days === 7)
    return {
      en: 'last 7 days',
      hi: 'पिछले 7 दिनों में',
      hinglish: 'pichhle 7 din mein',
      mr: 'मागील 7 दिवसांत',
    }[language];
  return {
    en: `last ${days} days`,
    hi: `पिछले ${days} दिनों में`,
    hinglish: `pichhle ${days} din mein`,
    mr: `मागील ${days} दिवसांत`,
  }[language];
}

const SOURCE: Record<string, Record<CopilotTextLanguage, string>> = {
  // AF3: an analysis, and the numbers across this person's bots.
  "your bot's records": {
    en: "your bot's records",
    hi: 'आपके बॉट के रिकॉर्ड',
    hinglish: 'aapke bot ke records',
    mr: 'तुमच्या बॉटच्या नोंदी',
  },
  // SV3-32. COPY: needs approval (English in all four until then).
  "the questions it couldn't answer": {
    en: "the questions it couldn't answer",
    hi: "the questions it couldn't answer",
    hinglish: "the questions it couldn't answer",
    mr: "the questions it couldn't answer",
  },
  "your bots' numbers": {
    en: "your bots' numbers",
    hi: 'आपके बॉट्स की संख्याएँ',
    hinglish: 'aapke bots ke numbers',
    mr: 'तुमच्या बॉट्सचे आकडे',
  },
  "your bot's settings": {
    en: "your bot's settings",
    hi: 'आपके बॉट की सेटिंग्स',
    hinglish: 'aapke bot ki settings',
    mr: 'तुमच्या बॉटची सेटिंग्ज',
  },
  'what you may do': {
    en: 'what you may do',
    hi: 'आप क्या कर सकते हैं',
    hinglish: 'aap kya kar sakte hain',
    mr: 'तुम्ही काय करू शकता',
  },
  History: {
    en: 'History',
    hi: 'बदलावों का इतिहास',
    hinglish: 'badlaavon ki history',
    mr: 'बदलांचा इतिहास',
  },
  'the go-live checklist': {
    en: 'the go-live checklist',
    hi: 'लाइव होने की सूची',
    hinglish: 'live hone ki list',
    mr: 'लाईव्ह होण्याची यादी',
  },
  'the usage records': {
    en: 'the usage records',
    hi: 'खर्च का रिकॉर्ड',
    hinglish: 'kharch ka record',
    mr: 'खर्चाची नोंद',
  },
  "the bot's knowledge": {
    en: "the bot's knowledge",
    hi: 'बॉट की जानकारी',
    hinglish: 'bot ki jaankari',
    mr: 'बॉटची माहिती',
  },
  "the bot's knowledge and settings": {
    en: "the bot's knowledge and settings",
    hi: 'बॉट की जानकारी और सेटिंग्स',
    hinglish: 'bot ki jaankari aur settings',
    mr: 'बॉटची माहिती आणि सेटिंग्ज',
  },
  "the Copilot's notes": {
    en: "the Copilot's notes",
    hi: 'Copilot के नोट्स',
    hinglish: 'Copilot ke notes',
    mr: 'Copilot च्या नोंदी',
  },
};

const WHO: Record<string, Record<CopilotTextLanguage, string>> = {
  creator: {
    en: 'the person who made this bot',
    hi: 'इस बॉट को बनाने वाले',
    hinglish: 'is bot ko banane wale',
    mr: 'हा बॉट बनवणारे',
  },
  author: {
    en: 'an Author',
    hi: 'ऑथर',
    hinglish: 'Author',
    mr: 'ऑथर',
  },
};
const ACTION: Record<CopilotTextLanguage, string> = {
  en: 'change this',
  hi: 'यह बदलाव',
  hinglish: 'yeh badlaav',
  mr: 'हा बदल',
};

const languageOf = (
  text: string,
  fallback: CopilotTextLanguage,
  previous?: CopilotTextLanguage | null,
) =>
  // A lone closer keeps the conversation's language, or names its own when there is none.
  (!previous && (closerLanguageOf(text) as CopilotTextLanguage | null)) ||
  (languageNameOf(
    pickLanguage({
      text,
      previous: previous ? languagePickOf(previous) : null,
      fallback: languagePickOf(fallback).code,
    }),
  ) as CopilotTextLanguage);

const CORE_LANGUAGES = ['en', 'hi', 'hinglish', 'mr'];

/**
 * AF1: with MANAGER_ENABLED on, the Copilot's turns run on the new core in ally-ai. This relays a
 * turn (and a card's answer) to ally-ai's graph and maps what comes back onto the events the
 * panel already handles (`token`, `confirm`, `receipt`, `error`, `done`), so the web panel doesn't
 * change. Every outward line is a fixed text rendered here, in the person's language, from what
 * the graph's code saw (a card, a receipt or a refusal).
 *
 * `deps` are the live services, or one eval run's sandbox stores.
 */
/** The screen a TL-12 line names, as the guide screens name it (never the model's words). */
function screenOf(values: Record<string, unknown>): {
  screen: GuideScreen;
  name: string;
} {
  const id = String(values.screen ?? '');
  const screen = (id in GUIDE_SCREENS ? id : 'knowledge') as GuideScreen;
  return {
    screen,
    name: screenName(screen, {
      list: values.list ? String(values.list).slice(0, 80) : null,
      source: values.source ? String(values.source).slice(0, 80) : null,
    }),
  };
}

/** A History date as a short day, "22 Dec 2026", the same in every language (TL-13). */
function dayOf(value: unknown): string {
  const at = new Date(String(value ?? ''));
  return Number.isNaN(at.getTime())
    ? ''
    : at.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      });
}

/** The plain settings a setup answer fills: saved at once during setup, never on a card. */
const SETUP_FIELDS = new Set([
  'name',
  'purposeNote',
  'purpose',
  'audience',
  'languages',
  'tone',
  'introduction',
  'answerMode',
  'declineText',
  'suggestedQuestions',
]);

@Injectable()
export class CopilotRelayService {
  private readonly logger = LoggerService.getInstance(CopilotRelayService.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly tokens: CopilotRunTokenService,
    @Optional() private readonly charts?: AnalysisChartStore,
  ) {}

  render(lines: CopilotOutwardLine[], language: CopilotTextLanguage): string {
    return lines
      .map((line) => {
        const values = { ...(line.values ?? {}) };
        // A question the plan wrote, in the person's language, with its options.
        // AF3 (browser run): a list item's change (an exact answer) filled `{after}` with an
        // object, and P-2 read 'Exact answers "[object Object]"'. Its own words instead.
        for (const key of ['before', 'after'] as const) {
          if (values[key] !== null && typeof values[key] === 'object')
            values[key] = plainValueOf(values[key]);
        }
        if (line.text_id === 'ASK') {
          const options = Array.isArray(values.options) ? values.options : [];
          return [String(values.text ?? ''), ...options.map((o) => `• ${o}`)]
            .filter(Boolean)
            .join('\n');
        }
        if (line.text_id === 'R-1') {
          values.who =
            WHO[String(values.who)]?.[language] ?? WHO.author[language];
          values.action = ACTION[language];
        }
        if (line.text_id === 'P-8') {
          const target = String(values.label ?? '');
          const name = target.startsWith('field:')
            ? target.slice(6)
            : target.startsWith('list:')
              ? target.slice(5).replace(/:\d+$/, '')
              : target.startsWith('page:')
                ? 'Chat page'
                : target.startsWith('rule:')
                  ? 'Rules'
                  : target.startsWith('shelf:')
                    ? 'Shelf'
                    : target.startsWith('note:')
                      ? 'Notes'
                      : target.startsWith('checklist:')
                        ? 'Checklist'
                        : target.startsWith('sources:')
                          ? 'Knowledge'
                          : target.startsWith('book:')
                            ? 'Knowledge'
                            : target.startsWith('answers:')
                              ? 'Your answers'
                              : target.startsWith('gaps:')
                                ? 'Questions it can’t answer yet'
                                : target.startsWith('checkup:')
                                  ? 'Checkup'
                                  : target.startsWith('bot:')
                                    ? 'New bot'
                                    : target.startsWith('template:')
                                      ? 'Template'
                                      : target.startsWith('media:')
                                        ? 'Media'
                                        : target.startsWith('safety:')
                                          ? 'Safety'
                                          : target.startsWith('plan:')
                                            ? 'Plan'
                                            : target.startsWith('replies:')
                                              ? 'Quick replies'
                                              : target.startsWith('releases:')
                                                ? 'Releases'
                                                : target.startsWith('reports:')
                                                  ? 'Reports'
                                                  : target;
          values.label = configField(name)?.label ?? name;
          values.reason = (REASON[String(values.reason)] ?? REASON.failed)[
            language
          ];
        }
        if (line.text_id === 'L-1') {
          const source = String(values.source ?? '');
          // A part's own label (English only, "Safety setting") reads as the kind of
          // source it is in another language: "आपके बॉट की सेटिंग्स".
          const kind = String(values.source_kind ?? '');
          values.source =
            SOURCE[source]?.[language] ??
            (language !== 'en' ? SOURCE[kind]?.[language] : undefined) ??
            source;
        }
        // TL-12 says "the" itself: a screen name that starts with it ("the list") would double it.
        if (line.text_id === 'TL-12')
          values.screen = screenOf(values).name.replace(/^the\s+/i, '');
        if (line.text_id === 'TL-13') values.date = dayOf(values.date);
        // AF3-M: XB-1's range comes from code (the days counted), in the person's language.
        if (line.text_id === 'XB-1')
          values.range = rangeOf(Number(values.days) || 30, language);
        // AF3-R: words from code in the person's language: a wait, a list of reports or watches.
        Object.assign(values, reportWordsOf(line.text_id, values, language));
        if (line.text_id === 'R-10') {
          values.name =
            WHO[String(values.name)]?.[language] ?? WHO.author[language];
        }
        try {
          // A value that ends a sentence itself ('… classes."') takes no second stop.
          return copilotText(line.text_id, language, values).replace(
            /([.!?।])(["”’)]?)[.।]$/u,
            '$1$2',
          );
        } catch {
          this.logger.warn(`[COPILOT_CORE] unknown text ${line.text_id}`);
          return '';
        }
      })
      .filter(Boolean)
      .join('\n');
  }

  async *streamTurn(
    deps: CopilotCoreDeps,
    chatbotId: string,
    message: string,
    userId: number,
    options: { sandbox?: string; steps?: unknown[] } = {},
  ): AsyncGenerator<AgentTurnFrame> {
    const { chatbot } = await deps.access.assertMember(chatbotId, userId);
    const session = await deps.sessions.ensure(chatbotId, userId);
    const text = String(message ?? '').slice(0, 4000);
    // The conversation's last language (§7a): a short or neighbouring answer keeps it.
    const before = session.metadata?.coreLanguage;
    const language = languageOf(
      text,
      'en',
      CORE_LANGUAGES.includes(before) ? before : null,
    );
    if (before !== language) {
      await deps.sessions
        .patchMetadata?.(session.id, { coreLanguage: language })
        ?.catch(() => undefined);
    }
    await deps.messages.appendMessage(session.id, {
      role: AssistantCopilotRole.USER,
      content: text,
      createdBy: userId,
    });
    const row = await deps.messages.appendMessage(session.id, {
      role: AssistantCopilotRole.ASSISTANT,
      content: null,
      metadata: { core: 'af1', streaming: true },
      createdBy: userId,
    });
    const runId = randomUUID();
    // FX21 TA-19: the core's model calls are the builder's, like the Copilot's own passes.
    const usage: CoreUsage = {
      chatbotId,
      creatorUserId: chatbot?.createdBy ?? null,
      runId,
    };
    let result: CopilotRunResult;
    try {
      result = await this.post(COPILOT_CORE.AI_RUNS_PATH, usage, {
        thread_id: session.id,
        run_id: runId,
        message: text,
        language,
        ...(options.steps ? { steps: options.steps } : {}),
        gateway_url: this.tokens.gatewayUrl(),
        token: this.tokens.sign({
          userId,
          chatbotId,
          threadId: session.id,
          runId,
          tools: [...COPILOT_TOOLS],
          messageId: row.id,
          ...(options.sandbox ? { sandbox: options.sandbox } : {}),
        }),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[COPILOT_CORE] run failed: ${reason.slice(0, 200)}`);
      // Today's Copilot's own words for a turn that didn't run (no AF1 text covers it yet).
      const failed = CORE_FAILED;
      await deps.messages.checkpointMessage(row.id, {
        content: failed,
        metadata: { core: 'af1', streaming: false, errored: true },
      });
      yield { event: 'error', data: { code: 'core_failed', message: failed } };
      yield { event: 'done', data: { messageSeq: row.seq, messageId: row.id } };
      return;
    }

    // A refusal is the panel's own fixed-line notice (as today's Copilot sends it), not reply text.
    // The language hook (§4d): a line the model wrote is in the person's language, or rewritten.
    // AF3-X: a number from an analysis is filled in by code; a fact with a figure nobody gave
    // is not said (its figures are checked again after the language hook).
    const bound = bindAnalysisLines(result.outward ?? [], text);
    if (bound.dropped)
      this.logger.warn(
        `[COPILOT_CORE] analysis fact dropped: ${bound.dropped} with an untraced number`,
      );
    const outward = bound.recheck(
      await this.inLanguage(bound.lines, language, usage),
    );
    const analyses = await Promise.all(
      outward
        .filter(isAnalysis)
        .map((l) => analysisOf(l, this.charts, chatbotId)),
    );
    // AF3-R: each "Needs you" item's Open, as a table the panel shows with a link per item.
    const needsYou = needsYouTable(outward, language);
    if (needsYou) analyses.push(needsYou as never);
    // R-13 ("which part do you mean?") is a question, not a no.
    const isRefusal = (l: CopilotOutwardLine) =>
      /^R-\d+$/.test(l.text_id) && l.text_id !== 'R-13';
    // A question the plan asks is the panel's own question card, as today's Copilot sends it.
    const isAsk = (l: CopilotOutwardLine) => l.text_id === 'ASK';
    // AF2: a screen to open is the panel's own notice with its button, as today's Copilot sends it.
    const isScreen = (l: CopilotOutwardLine) => l.text_id === 'TL-12';
    const reply =
      this.render(
        outward.filter(
          (l) =>
            !isRefusal(l) &&
            !isAsk(l) &&
            !isScreen(l) &&
            !isAnalysis(l) &&
            // AF3-R: a "Needs you" item shows once, in its table with its Open.
            !(needsYou && /^NY-[2-8]$/.test(l.text_id)),
        ),
        language,
      ) || (bound.dropped ? copilotText('AN-3', language, {}) : '');
    const screens = outward.filter(isScreen).map((l) => {
      const { screen, name } = screenOf(l.values ?? {});
      return {
        screen,
        name,
        line: this.render([l], language),
        button: openButton(name),
        ...(l.values?.list ? { list: String(l.values.list).slice(0, 80) } : {}),
        ...(l.values?.source
          ? { source: String(l.values.source).slice(0, 80) }
          : {}),
      };
    });
    const questions: AgentQuestion[] = [];
    for (const line of outward.filter(isAsk)) {
      questions.push(await this.questionOf(deps, chatbotId, userId, line));
    }
    const refusals = outward.filter(isRefusal).map((l) => ({
      reason: l.text_id,
      line: this.render([l], language),
    }));
    let confirmations = await this.cardsOf(deps, chatbotId, userId, result);
    let said = reply;
    // Build lane (25 Dec): while the bot is being set up, a plain setting the person just asked
    // for is saved at once (with Undo), not put on a card to confirm; and the Copilot always
    // ends on the next setup question, with answers to tap, so the person is never left to ask.
    const applied: Record<string, unknown>[] = [];
    const setup = await this.setupState(deps, chatbotId, userId);
    // Saved at once only while the bot is not live; a live bot's change stays on its card, goes
    // to the working copy when confirmed and reaches visitors through Publish. Unknown is live.
    const live = deps.registry.isLive
      ? await deps.registry.isLive(chatbotId).catch(() => true)
      : true;
    if (setup) {
      for (const card of [...confirmations]) {
        const graph = card.graph as Record<string, unknown> | undefined;
        if (
          card.kind !== 'change' ||
          live ||
          !SETUP_FIELDS.has(card.field) ||
          graph?.screen ||
          graph?.passage ||
          graph?.undoEventId ||
          graph?.restoreEventId
        )
          continue;
        try {
          const out = await this.answer(deps, chatbotId, card.id, true, userId);
          if (out.change) {
            applied.push(out.change as Record<string, unknown>);
            confirmations = confirmations.filter((c) => c.id !== card.id);
          }
        } catch (error) {
          this.logger.warn(
            `[COPILOT_CORE] setup change kept on its card: ${String(error).slice(0, 160)}`,
          );
        }
      }
      if (applied.length && !confirmations.length) said = 'Saved.';
      const next = setupAskAfterTurn(
        await this.setupState(deps, chatbotId, userId),
        live,
      );
      if (next && !questions.length && !confirmations.length) {
        questions.push(
          await this.questionOf(deps, chatbotId, userId, {
            text_id: 'ASK',
            values: { topic: next.id },
          } as CopilotOutwardLine),
        );
      }
    }
    for (const change of applied)
      yield { event: 'change', data: change as never };
    if (said) yield { event: 'token', data: { delta: said } };
    for (const refusal of refusals) yield { event: 'refusal', data: refusal };
    for (const screen of screens) {
      yield { event: 'open_screen', data: screen as never };
    }
    for (const analysis of analyses)
      yield { event: 'analysis', data: analysis as never };
    for (const card of confirmations) yield { event: 'confirm', data: card };
    for (const question of questions) {
      yield { event: 'question', data: question as never };
    }
    const changed = (result.receipts ?? []).flatMap((r) =>
      r.diff.map((d) => d.label),
    );
    const toolCalls = copilotToolCalls(result);
    await deps.messages.checkpointMessage(row.id, {
      content: said || null,
      // SV3-36 (E-36): what the run did, kept with the reply (a reply had none saved).
      ...(toolCalls.length ? { toolCalls } : {}),
      metadata: {
        core: 'af1',
        streaming: false,
        runId,
        language,
        ...(applied.length ? { changes: applied } : {}),
        ...(confirmations.length ? { confirmations } : {}),
        ...(refusals.length ? { refusals } : {}),
        ...(questions.length ? { questions } : {}),
        ...(analyses.length ? { analyses } : {}),
      },
    });
    yield {
      event: 'receipt',
      data: {
        read: [],
        searched: [],
        changed,
        failed: [],
        warnings: [],
        noted: confirmations.length ? ['Waiting for your OK'] : [],
      },
    };
    yield { event: 'done', data: { messageSeq: row.seq, messageId: row.id } };
  }

  /**
   * An ASK line as a question card. An interview question is counted by the interview's own
   * function, which also gives its place ("Question 2 of 5"); a refused one is still asked.
   */
  private async questionOf(
    deps: CopilotCoreDeps,
    chatbotId: string,
    userId: number,
    line: CopilotOutwardLine,
  ): Promise<AgentQuestion> {
    const values = { ...(line.values ?? {}) };
    // Build lane: a setup step is asked in its own words, with its ready answers.
    if (values.topic) {
      const state = await this.setupState(deps, chatbotId, userId);
      const step = [
        ...(state?.essentials ?? []),
        ...(state?.templateQuestions ?? []),
        ...(state?.deeper ?? []),
      ].find((t) => t.id === String(values.topic));
      if (step) {
        const ask = await setupAsk(deps.templates ?? null, chatbotId, step);
        values.text = ask.prompt;
        if (ask.options.length) values.options = ask.options;
      }
    }
    const options = (Array.isArray(values.options) ? values.options : [])
      .map((o) => String(o ?? '').trim())
      .filter(Boolean);
    const question: AgentQuestion & { interview?: unknown } =
      buildAgentQuestion(
        {
          prompt: String(values.text ?? ''),
          kind: options.length ? 'singleSelect' : 'freeText',
          options: options.map((label) => ({ label })),
        },
        { alwaysAllowCustom: true },
      );
    const topic = values.topic ? String(values.topic) : null;
    if (topic && deps.interview) {
      const recorded = await deps.interview
        .recordQuestion(chatbotId, userId, topic)
        .catch(() => null);
      if (recorded?.ok) {
        question.interview = interviewTag(
          topic,
          recorded.stage as never,
          recorded.position,
          recorded.total,
        );
      }
    }
    return question;
  }

  /**
   * The language hook: every line the model wrote (a question, a fact) is checked against the
   * turn's language; a wrong one is rewritten once (P4). Still wrong, it stays, and is logged.
   * Fixed texts are never checked: they come in the right language.
   */
  private async inLanguage(
    lines: CopilotOutwardLine[],
    language: CopilotTextLanguage,
    usage: CoreUsage,
  ): Promise<CopilotOutwardLine[]> {
    const out: CopilotOutwardLine[] = [];
    for (const line of lines) {
      const values = { ...(line.values ?? {}) };
      const key =
        line.text_id === 'ASK'
          ? 'text'
          : line.text_id === 'L-1'
            ? 'fact'
            : null;
      if (key && typeof values[key] === 'string') {
        values[key] = await this.relanguage(
          String(values[key]),
          language,
          usage,
        );
      }
      // R-11's screen and what it needs are the model's words too.
      if (line.text_id === 'R-11') {
        for (const k of ['screen', 'what']) {
          if (typeof values[k] === 'string' && values[k]) {
            values[k] = await this.relanguage(
              String(values[k]),
              language,
              usage,
            );
          }
        }
      }
      if (line.text_id === 'ASK' && Array.isArray(values.options)) {
        const options: string[] = [];
        for (const o of values.options) {
          options.push(await this.relanguage(String(o ?? ''), language, usage));
        }
        values.options = options;
      }
      out.push({ ...line, values });
    }
    return out;
  }

  private async relanguage(
    text: string,
    language: CopilotTextLanguage,
    usage: CoreUsage,
  ): Promise<string> {
    if (!wrongLanguage(text, language)) return text;
    try {
      const fixed = await this.post(COPILOT_CORE.AI_RELANGUAGE_PATH, usage, {
        text,
        language,
      });
      const rewritten = String((fixed as { text?: string }).text ?? '');
      if (rewritten && !wrongLanguage(rewritten, language)) return rewritten;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[COPILOT_CORE] relanguage failed: ${reason.slice(0, 120)}`,
      );
    }
    this.logger.warn(
      `[COPILOT_CORE] heads_up: a line stayed in the wrong language`,
    );
    return text;
  }

  /** A card from the core, answered on the panel: the graph resumes and `act` writes it. */
  async answer(
    deps: CopilotCoreDeps,
    chatbotId: string,
    confirmationId: string,
    accept: boolean,
    userId: number,
    options: { sandbox?: string } = {},
  ) {
    const { chatbot } = await deps.access.assertMember(chatbotId, userId);
    const session = await deps.sessions.ensure(chatbotId, userId);
    const card = (session.metadata?.confirmations ?? {})[confirmationId] as
      | CopilotCoreCard
      | undefined;
    if (!card?.graph || card.requestedBy !== userId) {
      throw new NotFoundException(
        'That confirmation was already answered or has expired.',
      );
    }
    const runId = randomUUID();
    const usage: CoreUsage = {
      chatbotId,
      creatorUserId: chatbot?.createdBy ?? null,
      runId,
    };
    const result = await this.post(COPILOT_CORE.AI_RESUME_PATH, usage, {
      thread_id: session.id,
      run_id: runId,
      confirmation_id: confirmationId,
      accept,
      gateway_url: this.tokens.gatewayUrl(),
      token: this.tokens.sign({
        userId,
        chatbotId,
        threadId: session.id,
        runId,
        tools: [...COPILOT_TOOLS],
        messageId: card.messageId,
        ...(options.sandbox ? { sandbox: options.sandbox } : {}),
      }),
    });
    // AF2 (browser run): answered either way, the card is gone, as the old Copilot's confirm
    // drops it. Kept after an accept, the panel showed it again and a second Confirm failed.
    await deps.sessions.dropConfirmation(session.id, confirmationId);
    const language = (
      ['en', 'hi', 'hinglish', 'mr'].includes(String(result.language))
        ? result.language
        : 'en'
    ) as CopilotTextLanguage;
    const summary = this.render(result.outward ?? [], language);
    // S-199: the card on its message is marked answered too; only the session's copy was dropped,
    // so after a reload the setup screen showed it with a live Confirm that then failed.
    try {
      await deps.messages?.settleCard?.(
        card.messageId ?? '',
        confirmationId,
        !accept
          ? 'declined'
          : (result.receipts ?? []).length
            ? 'confirmed'
            : 'not_made',
        userId,
      );
    } catch (error) {
      this.logger.warn(
        `[COPILOT_CORE] card not settled on its message: ${String(error).slice(0, 200)}`,
      );
    }
    // AF3 (browser run): an accepted card whose write was refused (the owner-text check, a
    // permission, credits) leaves no receipt. Answered `accepted: false`, the panel still marked
    // it Confirmed and said nothing: the person thought the bot had changed.
    if (accept && !(result.receipts ?? []).length) {
      throw new UnprocessableEntityException({
        errorCode: 'not_applied',
        // The core's own P-8 line, in the turn's language; empty, the panel's "couldn't be made".
        ...(summary ? { message: summary } : {}),
      });
    }
    const receipt = (result.receipts ?? []).find((r) => r.diff.length);
    const diff = receipt?.diff[0];
    return receipt && diff
      ? {
          accepted: true,
          change: {
            eventId: receipt.receipt_id,
            // A passage change is undone by its operation (the panel's knowledge card Undo).
            ...(receipt.part?.kind === 'knowledge'
              ? {
                  area: 'knowledge',
                  operationId: receipt.undo?.operation_id ?? null,
                  undoable: Boolean(receipt.undo?.available),
                }
              : {}),
            // AF2 step 4: a list change has no History row for the panel's Undo: the person asks
            // the Copilot to undo it, which proposes the inverse as a card.
            ...(receipt.screen ? { undoable: false } : {}),
            field: diff.field,
            label: diff.label,
            before: diff.before,
            after: diff.after,
            version: null,
            staged: receipt.state === 'waiting',
            costNote: null,
            tryIt: false,
            summary,
          },
          summary,
        }
      : { accepted: false, change: null, summary };
  }

  /** The setup's state while it is running; null when no setup runs on this bot. */
  private async setupState(
    deps: CopilotCoreDeps,
    chatbotId: string,
    userId: number,
  ) {
    const state = await deps.interview
      ?.snapshot(chatbotId, userId)
      .then((s) => s.state)
      .catch(() => null);
    return state && state.started && state.stage !== 'done' ? state : null;
  }

  private async cardsOf(
    deps: CopilotCoreDeps,
    chatbotId: string,
    userId: number,
    result: CopilotRunResult,
  ): Promise<CopilotCoreCard[]> {
    if (!(result.cards ?? []).length) return [];
    const session = await deps.sessions.ensure(chatbotId, userId);
    const held = (session.metadata?.confirmations ?? {}) as Record<
      string,
      CopilotCoreCard
    >;
    return result.cards
      .map((c) => held[c.confirmation_id])
      .filter((c): c is CopilotCoreCard => Boolean(c));
  }

  private async post(
    path: string,
    usage: CoreUsage,
    body: unknown,
  ): Promise<CopilotRunResult> {
    const { apiUrl, outboundApiKey } = this.config.ai;
    const res = await axios.post<CopilotRunResult>(`${apiUrl}${path}`, body, {
      headers: {
        'x-api-key': outboundApiKey,
        ...coreUsageHeaders(path, usage),
      },
      timeout: COPILOT_CORE.AI_TIMEOUT_MS,
    });
    return res.data;
  }
}

/**
 * The setup question a planner turn ends on. Only one the setup still needs: never an optional
 * one (the build lane has moved on to going live by then), and never on a bot that is already
 * live, where "How should it sound?" under a rename read as if the setup had started again.
 */
export function setupAskAfterTurn<T>(
  state: { stage?: string; next?: T | null } | null,
  live: boolean,
): T | null {
  if (!state || live || state.stage === 'deeper') return null;
  return state.next ?? null;
}

/** FX21 TA-19: who a core run's model calls are for. */
export interface CoreUsage {
  chatbotId: string;
  creatorUserId: number | null;
  runId: string;
}

/**
 * The `X-Ally-Usage` header for one call to the core: the Copilot's own kind (`change_by_chat`), on
 * the owner channel, charged to the bot's creator, one run per turn. Without it ally-ai's calls for
 * the core reached neither the credits ledger nor a bot's cost.
 */
export function coreUsageHeaders(
  path: string,
  usage: CoreUsage,
): Record<string, string> {
  return usageContext.with(
    {
      chatbotId: usage.chatbotId,
      creatorUserId: usage.creatorUserId,
      runId: usage.runId,
      channel: UsageChannel.OWNER,
      runKind: UsageKind.CHANGE_BY_CHAT,
    },
    () => usageHeaders(path.replace(/^\//, '')),
  );
}

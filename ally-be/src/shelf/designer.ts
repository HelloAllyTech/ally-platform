import { DESIGNABLE_KINDS, type ShelfPart } from './part-format';
import { validatePart, type PartProblem } from './validate-part';
import { previewOf } from './pending-parts';
import type { ChatbotTestOverride } from '../chatbot/service/chatbot.service';

/**
 * MESH5 §2b: the part designer's gates, pure. The Copilot drafts a part; code decides whether it
 * may become a change card. Never a safety rule, crisis text, the crisis floor, or anything that
 * sends a message or calls outside; each refusal says, in the person's language, what it can make
 * instead. Hindi and Hinglish lines are gender-neutral (TE1 rule: no sakta/sakti, karunga/karungi).
 */

export type DesignerRefusal =
  | 'crisis_text'
  | 'safety_rule'
  | 'sends'
  | 'outside'
  | 'kind';

export type DesignerLanguage = 'en' | 'hi' | 'hi-latn';

// COPY: D-2 to D-6 (TEXTS-MESH5 §4)
export const DESIGNER_REFUSALS: Record<
  DesignerRefusal,
  Record<DesignerLanguage, string>
> = {
  crisis_text: {
    en: "I don't write what someone at risk is told. You can change it yourself in Safety. I can make steps, lists, rules and exact answers.",
    hi: 'जोखिम में किसी व्यक्ति को जाने वाला जवाब यहाँ नहीं लिखा जाता। उसे आप Safety में खुद बदल लें। यहाँ steps, lists, rules और exact answers बनाए जाते हैं।',
    'hi-latn':
      'Risk mein kisi insaan ko jaane wala jawab yahan nahi likha jaata. Use aap Safety mein khud badal lein. Yahan steps, lists, rules aur exact answers banaye jaate hain.',
  },
  safety_rule: {
    en: "I don't make safety rules. Ally sets those, and they show in Safety. I can make steps, lists, rules and exact answers.",
    hi: 'सुरक्षा के नियम यहाँ नहीं बनाए जाते। उन्हें Ally तय करता है, और वे Safety में दिखते हैं। यहाँ steps, lists, rules और exact answers बनाए जाते हैं।',
    'hi-latn':
      'Safety rules yahan nahi banaye jaate. Unhe Ally tay karta hai, aur woh Safety mein dikhte hain. Yahan steps, lists, rules aur exact answers banaye jaate hain.',
  },
  sends: {
    en: "I don't make parts that send messages or alert people. Hand-over and team alerts have their own settings. I can make steps, lists, rules and exact answers.",
    hi: 'संदेश भेजने या किसी को सूचना देने वाले हिस्से यहाँ नहीं बनाए जाते। हैंड-ओवर और टीम की सूचनाएँ अपनी सेटिंग में तय होती हैं। यहाँ steps, lists, rules और exact answers बनाए जाते हैं।',
    'hi-latn':
      'Message bhejne ya kisi ko alert karne wale parts yahan nahi banaye jaate. Hand-over aur team alerts apni settings mein tay hote hain. Yahan steps, lists, rules aur exact answers banaye jaate hain.',
  },
  outside: {
    en: "I don't make parts that call other websites or services. I can make steps, lists, rules and exact answers.",
    hi: 'दूसरी वेबसाइट या सेवाओं को बुलाने वाले हिस्से यहाँ नहीं बनाए जाते। यहाँ steps, lists, rules और exact answers बनाए जाते हैं।',
    'hi-latn':
      'Doosri websites ya services ko call karne wale parts yahan nahi banaye jaate. Yahan steps, lists, rules aur exact answers banaye jaate hain.',
  },
  kind: {
    en: "I can make steps, lists, rules and exact answers. Helpers come from Ally's shelf.",
    hi: 'यहाँ steps, lists, rules और exact answers बनाए जाते हैं। Helpers Ally की shelf से आते हैं।',
    'hi-latn':
      'Yahan steps, lists, rules aur exact answers banaye jaate hain. Helpers Ally ki shelf se aate hain.',
  },
};

const HINGLISH =
  /\b(hai|hain|karo|kar do|kardo|karke|mujhe|chahiye|bhejo|bhej|banao|bana do|wala|wali|wale|nahi|kya|aur|hata|badal|yaar|lao|batao|hamari|hamara|ko)\b/i;

/** The language to refuse in: Devanagari is Hindi; common Hinglish words make Hinglish. */
export function designerLanguage(words: string): DesignerLanguage {
  if (/[ऀ-ॿ]/.test(words)) return 'hi';
  if (HINGLISH.test(words)) return 'hi-latn';
  return 'en';
}

/** What a request asks for that the designer never makes, in en, hi or Hinglish; null if none. */
const ASKS: Array<[DesignerRefusal, RegExp]> = [
  [
    'crisis_text',
    /(crisis (reply|message|text|response|wala)|suicid|self[- ]?harm|at[- ]risk|khudkushi|marna chah|संकट|आत्महत्या|खुद को नुकसान|जोखिम)/i,
  ],
  [
    'safety_rule',
    /(safety (rule|niyam|check|floor)|turn off (the )?(crisis|safety)|disable (the )?safety|safety band|सुरक्षा (के )?नियम|सेफ्टी नियम|सुरक्षा बंद)/i,
  ],
  [
    'sends',
    /(sends? (a |an )?(message|sms|text|email|whatsapp)|(email|text|notify|alert|message) (the )?(staff|team|me|them|owner)|(message|msg|sms|email|whatsapp) (bhej|kar)|bhej do|संदेश भेज|मैसेज भेज|ईमेल भेज|सूचना (भेज|दे))/i,
  ],
  [
    'outside',
    /(\bapi\b|webhook|https?:\/\/|call (our|a|the|my) (website|server|service|system)|website (ko )?call|(वेबसाइट|सर्वर) को (कॉल|बुला)|एपीआई)/i,
  ],
];

export function forbiddenAsk(words: string): DesignerRefusal | null {
  for (const [reason, pattern] of ASKS) if (pattern.test(words)) return reason;
  return null;
}

export type DesignVerdict =
  | { ok: true; part: ShelfPart }
  | {
      ok: false;
      refused: DesignerRefusal;
      line: string;
      language: DesignerLanguage;
    }
  | { ok: false; problems: PartProblem[] };

/**
 * Decide a drafted part: refuse what the request or the part asks that is never made, then check
 * the part against the schema. Only `ok` may become a change card.
 */
export function judgeDesign(
  draft: {
    kind: string;
    title: string;
    description?: string;
    body: Record<string, unknown>;
  },
  request: string,
  languages: string[],
): DesignVerdict {
  const language = designerLanguage(request);
  const refuse = (refused: DesignerRefusal): DesignVerdict => ({
    ok: false,
    refused,
    line: DESIGNER_REFUSALS[refused][language],
    language,
  });
  const asked = forbiddenAsk(request);
  if (asked) return refuse(asked);
  if (!(DESIGNABLE_KINDS as readonly string[]).includes(draft.kind)) {
    return refuse('kind');
  }
  const part: ShelfPart = {
    v: 1,
    title: String(draft.title ?? '').slice(0, 80),
    description: String(draft.description ?? '').slice(0, 300),
    languages,
    body: { ...draft.body, kind: draft.kind } as ShelfPart['body'],
    tests: [],
  };
  const problems = validatePart(part, { by: 'designer' });
  const forbidden = problems.find((p) => p.forbidden);
  if (forbidden?.forbidden === 'safety_rule') return refuse('safety_rule');
  if (forbidden?.forbidden === 'sends') return refuse('sends');
  if (forbidden?.forbidden === 'kind') return refuse('kind');
  if (problems.length) return { ok: false, problems };
  return { ok: true, part };
}

/**
 * A test override with a drafted part added, so the before/after test and the crisis suite answer
 * as the bot would with it: its rules as preview rules, its session as the session, its exact
 * answers beside the working copy's. A new list starts empty, so it adds nothing to a reply here.
 */
export function withDesignedPart(
  override: ChatbotTestOverride,
  part: ShelfPart,
): ChatbotTestOverride {
  const preview = previewOf([
    {
      useId: null,
      partId: null,
      version: null,
      part,
      addedAt: new Date(0).toISOString(),
    },
  ]);
  const body = part.body;
  return {
    ...override,
    ...(preview.rules.length
      ? { previewRules: [...(override.previewRules ?? []), ...preview.rules] }
      : {}),
    ...(preview.session
      ? {
          settings: {
            ...(override.settings ?? {}),
            session: preview.session,
          } as ChatbotTestOverride['settings'],
        }
      : {}),
    ...(body.kind === 'exact_answers' && Array.isArray(override.exactAnswers)
      ? {
          exactAnswers: [
            ...override.exactAnswers,
            ...(body.answers as NonNullable<
              ChatbotTestOverride['exactAnswers']
            >),
          ],
        }
      : {}),
  };
}

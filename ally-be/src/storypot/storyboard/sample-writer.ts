import { privateDetailsReason } from '../util/private-details';
import { oneSpaced, splitSentences } from './script';

/**
 * Sample mode's stand-in for the script writer: plain rules, no model called. It asks the
 * few things a template cannot do without, then puts the organisation's own answers and the
 * opening sentences of its own ingredients in order. It adds no fact of its own: every
 * sentence is the organisation's words, an ingredient's words, or a fixed closing line with
 * no claim in it. Screens that show its work say "Sample mode".
 */
export type WriteKind = 'idea' | 'invitation' | 'thank_you' | 'explainer';

export interface WriterFact {
  /** The ingredient this came from. */
  ingredientId: string;
  /** The ingredient's own words. */
  text: string;
  /** Where the organisation says it came from, if it said. */
  source?: string;
}

export interface WrittenScript {
  questions: string[];
  title: string;
  /** `fact`: the position in the facts given, when the sentence relies on one. */
  sentences: { text: string; fact?: number }[];
}

const QUESTIONS: Record<WriteKind, Record<'en' | 'hi', string[]>> = {
  idea: { en: [], hi: [] },
  invitation: {
    en: [
      'What are you inviting people to?',
      'Which day and time is it?',
      'Where is it?',
    ],
    hi: [
      'आप लोगों को किस चीज़ के लिए बुला रहे हैं?',
      'यह किस दिन और किस समय है?',
      'यह कहाँ है?',
    ],
  },
  thank_you: {
    en: ['Who are you thanking?', 'What did they do or give?'],
    hi: ['आप किसे धन्यवाद दे रहे हैं?', 'उन्होंने क्या किया या दिया?'],
  },
  explainer: {
    en: ['What is the one thing you want people to understand?'],
    hi: ['आप लोगों को कौन सी एक बात समझाना चाहते हैं?'],
  },
};

const CLOSING: Record<WriteKind, Record<'en' | 'hi', string>> = {
  idea: { en: 'Come and find out more.', hi: 'आइए, और जानिए।' },
  invitation: {
    en: 'We hope to see you there.',
    hi: 'हमें आपका इंतज़ार रहेगा।',
  },
  thank_you: { en: 'Thank you, from all of us.', hi: 'हम सबकी ओर से धन्यवाद।' },
  explainer: { en: 'Come and find out more.', hi: 'आइए, और जानिए।' },
};

/** The person's words as one sentence: first letter raised, a full stop if they left it off. */
const asSentence = (text: string, hindi: boolean): string => {
  const clean = oneSpaced(text);
  if (!clean) return '';
  const raised = clean.charAt(0).toUpperCase() + clean.slice(1);
  return /[.!?\u0964]$/.test(raised) ? raised : `${raised}${hindi ? '।' : '.'}`;
};

export function sampleWrite(input: {
  kind: WriteKind;
  brief: string;
  answers: { question: string; answer: string }[];
  facts: WriterFact[];
  language: 'en' | 'hi';
}): WrittenScript {
  const hindi = input.language === 'hi';
  const asked = QUESTIONS[input.kind][input.language];
  const answerTo = (question: string): string =>
    oneSpaced(
      input.answers.find((a) => oneSpaced(a.question) === question)?.answer ??
        '',
    );
  // For a template, a sentence typed up front answers its first question.
  const given = asked.map(
    (question, i) =>
      answerTo(question) || (i === 0 ? oneSpaced(input.brief) : ''),
  );
  const missing = asked.filter((_, i) => !given[i]);
  if (missing.length) return { questions: missing, title: '', sentences: [] };

  const own =
    input.kind === 'idea' ? [oneSpaced(input.brief)] : given.filter(Boolean);
  const sentences: WrittenScript['sentences'] = own
    .map((text) => ({ text: asSentence(text, hindi) }))
    .filter((s) => s.text);

  // The opening sentence of up to three ingredients, word for word, each linked to its source.
  const seen = new Set(sentences.map((s) => s.text.toLowerCase()));
  for (const [i, fact] of input.facts.entries()) {
    if (sentences.length - own.length >= 3) break;
    const first = splitSentences(fact.text)[0] ?? '';
    // A whole, plain sentence only: not a menu, a heading or a list read off a web page.
    if (first.length < 12 || first.length > 160) continue;
    if (first.split(' ').length < 4 || /[|/<>]|\s-\s/.test(first)) continue;
    if (privateDetailsReason(first)) continue;
    // Only sentences in the video's own language: a Hindi voice must not read English.
    if (/[\u0900-\u097F]/.test(first) !== hindi) continue;
    if (seen.has(first.toLowerCase())) continue;
    seen.add(first.toLowerCase());
    sentences.push({ text: first, fact: i });
  }
  sentences.push({ text: CLOSING[input.kind][input.language] });

  return {
    questions: [],
    title: sentences[0].text
      .split(/\s+/)
      .slice(0, 6)
      .join(' ')
      .replace(/[.,!?\u0964]+$/, ''),
    sentences,
  };
}

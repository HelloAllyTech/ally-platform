/**
 * TE1 (addendum A.8): how many questions a reply asks, in English, Hindi (Devanagari) and Hinglish.
 * Pure. It counts:
 * - each question mark that ends a question (not one inside a quote, a link or a "?," list);
 * - a sentence that is a question without one: a question word first, a Hindi or Hinglish question
 *   word with "you" in it, or a "…, isn't it" tag;
 * - each request for something ("please share …", "बताइए", "bata dijiye"), one per verb, so
 *   "share your number and confirm the time" is two. A general "tell me if you'd like" is none;
 * - a heading that asks the person to choose from the list below it.
 * Ally's own "Shall I add this to Questions for the team: …" offer is one question, whatever the
 * team question says.
 */

const MARK = /[?؟？]/;

const URL = /\b(?:https?:\/\/|www\.)\S+/gi;
/** A quotation: curly or straight double quotes, guillemets, or single quotes that aren't apostrophes. */
const QUOTED =
  /“[^”\n]{1,200}”|"[^"\n]{1,200}"|«[^»\n]{1,200}»|(?<!\p{L})[‘'][^’'\n]{1,200}[’'](?!\p{L})/gu;
/** A short aside in brackets: "(yes/no)", "(morning/afternoon/evening)". */
const ASIDE = /\([^()?\n]{0,60}\)/g;

/** Ally's fixed offer to pass a question to the team; what follows is the team question. */
const TEAM_OFFER =
  /Questions for the team(?:\s*में जोड़ दूँ)?\s*:|Questions for the team mein (?:jod|add kar) d[ou]{1,2}n\s*:/i;

// Devanagari has no \b: a word is bounded by start, end, space or punctuation.
const HI = (words: string) =>
  new RegExp(`(?:^|[\\s,—–\\-(“"])(?:${words})(?=$|[\\s,?।.!—–\\-)”"])`, 'u');

const EN_START =
  /^(what|how|when|where|which|who|whom|whose|why|could you|can you|would you|will you|do you|do they|does|did you|are you|is it|is this|is that|is everything|is there|are there|shall i|shall we|should i|may i|have you)\b/i;
/** "When you arrive, …", "How you feel matters", "Which option fits depends on …": not asking. */
const EN_NOT_ASKING =
  /\b(depends|is up to you)\b|^(what|how|when|where|why|which|who)\s+(you|we|it|they|i)\b/i;
/** "Why do we ask …? It helps …": a question the reply answers itself. */
const SELF_ANSWERED = /^why do we\b|^हम\s.*क्यों|^hum\s.*\bkyun\b/iu;
/** "When to come is up to you." */
const UP_TO_YOU = /आप पर है|aap par hai|up to you/i;
/** A request to write to someone else ("please send … to [email]") isn't a question to Ally. */
const ELSEWHERE =
  /\b(?:to|at)\s+\[(?:email|phone)\]|\[(?:email|phone)\]\s*(?:ko|को)|कॉल कर|\bcall kar|\bcall and confirm/iu;
const CONDITIONAL = /^(?:if|agar|अगर)\b/iu;
const YOU_ANY = (c: string) =>
  /\byou(r)?\b/i.test(c) || HI_YOU.test(c) || HL_YOU.test(c);
/** Joining words that start a clause: "Also, …", "And …", "साथ ही …". */
const LEAD = /^(?:also|and|so|plus|aur|saath hi|साथ ही|और)[,\s]+/iu;
const HI_QWORD =
  'क्या|कैसे|कब|कहाँ|कहां|कौन|कौनसा|कौन-सा|कौन सा|कौनसी|कौन-सी|क्यों|कितना|कितनी|कितने|किस|किसे|किसको|' +
  // FX21 TA-16: Marathi's question words.
  'काय|कसे|कसा|कशी|केव्हा|कधी|कुठे|कोण|कोणता|कोणती|कोणते|किती';
const HI_START = new RegExp(`^(?:${HI_QWORD})(?=$|[\\s,?।])`, 'u');
const HI_ANY = HI(HI_QWORD);
const HI_YOU = HI('आप|आपका|आपकी|आपके|आपको|तुम|तुम्हारा');
const HL_QWORD =
  /\b(kya|kaise|kaisa|kaisi|kab|kahan|kahaan|kaun|kaunsa|kaunsi|kyun|kyon|kitna|kitni|kitne|kis|kisko|kise)\b/i;
const HL_START = new RegExp(`^${HL_QWORD.source}`, 'i');
const HL_YOU = /\b(aap|aapka|aapki|aapke|aapko|tum|tumhara)\b/i;
const TAG =
  /(है ना|हैं ना|hai na|hai naa|right|isn't it|aren't you)\s*[.!।]?$/iu;

/** Request verbs, one per request. */
const EN_REQUEST =
  /\b(?:please|kindly)\s+(?:share|tell|send|give|confirm|provide|let (?:me|us) know|reply)\b|^(?:share|tell me|send|confirm|reply with|let me know)\b|\band\s+(?:confirm|tell me|share|send|let me know)\b/gim;
const HI_REQUEST = new RegExp(
  `(?:बताइए|बताइये|बताएं|बताएँ|बता दीजिए|बता दें|भेजिए|भेजिये|भेज दीजिए|शेयर करें|शेयर कीजिए|दे दीजिए|पुष्टि करें|पुष्टि कीजिए)(?=$|[\\s,।.!—–;)])|कृपया [^।.;]{0,60}?दें(?=$|[\\s,।.!—–;)])`,
  'gu',
);
const HL_REQUEST =
  /\b(?:bataiye|bataaiye|batayiye|batayein|bataein|batao|bata dijiye|bata dein|bata do|bhejiye|bhej dijiye|bhej dein|share karein|share kijiye|de dijiye|confirm kijiye|confirm karein)\b/gi;
/** "If you'd like, tell me …": an offer, not a question, unless it asks something specific. */
const GENERAL_OFFER =
  /(?:^|[\s,])(?:चाहें तो|chahein to|chahen to|chaahe toh|chahe to|if you(?:'d| would)? like)/iu;

/** Splits into sentences on . ! ? । ; and line breaks, keeping each sentence's end mark. */
function sentences(text: string): string[] {
  const out: string[] = [];
  let current = '';
  const chars = [...text];
  chars.forEach((ch, i) => {
    current += ch;
    // "X?, Y?" is one list, not two questions.
    if (MARK.test(ch) && chars[i + 1] === ',') return;
    if (/[.!?؟？।;\n]/.test(ch)) {
      if (current.trim()) out.push(current.trim());
      current = '';
    }
  });
  if (current.trim()) out.push(current.trim());
  return out;
}

const isListItem = (s: string) => /^(\d+[.)]|[-*•])\s/.test(s);
const isHeading = (s: string) => /:\s*$/.test(s);

const requests = (s: string): number => {
  if (
    ELSEWHERE.test(s) &&
    !/\b(?:tell|send|give) me\b|मुझे|\bmujhe\b/iu.test(s)
  )
    return 0;
  const n =
    (s.match(EN_REQUEST) ?? []).length +
    (s.match(HI_REQUEST) ?? []).length +
    (s.match(HL_REQUEST) ?? []).length;
  if (n && GENERAL_OFFER.test(s) && !HI_ANY.test(s) && !HL_QWORD.test(s))
    return 0;
  return n;
};

const strip = (s: string) =>
  s
    .replace(/^[\s\-*•\d.)]+/, '')
    .replace(
      /^(?:if (?:yes|so)|agar haan(?: to| toh)?|अगर हाँ(?: तो)?|haan to)[,\s]+/i,
      '',
    )
    .replace(LEAD, '')
    .trim();

const startsAsking = (body: string) =>
  (EN_START.test(body) && !EN_NOT_ASKING.test(body)) ||
  HI_START.test(body) ||
  HL_START.test(body);

/** "X, and Y?" under one mark: each clause that asks counts. */
function clausesAsking(s: string): number {
  const clauses = s
    // FX21 TA-16: Marathi "आणि" (and) joins two questions under one mark.
    .split(/,|—|–|\s-\s|;|\sआणि\s/u)
    .map(strip)
    .filter(Boolean);
  let n = 0;
  clauses.forEach((c, i) => {
    // "…, or would you rather …": the same question's other choice.
    if (i > 0 && /^(?:or|ya|या)\s/iu.test(c)) return;
    if (
      startsAsking(c) ||
      requests(c) > 0 ||
      HI_ANY.test(c) ||
      HL_QWORD.test(c) ||
      (i === 0 && / (or|या|ya) /i.test(c) && YOU_ANY(c) && !CONDITIONAL.test(c))
    )
      n++;
  });
  return n;
}

function asks(s: string, afterQuestion: boolean): number {
  const body = strip(s);
  if (!body) return 0;
  const marks = (s.match(/[?؟？](?!,)/g) ?? []).length;
  if (marks) {
    if (SELF_ANSWERED.test(body)) return 0;
    return Math.max(marks, clausesAsking(body));
  }
  if (isHeading(s)) {
    // "Which of these suits you:" asks; "How it works:" and "Before your visit, check:" introduce.
    return startsAsking(body) &&
      (/\byou(r)?\b/i.test(body) || HI_YOU.test(body) || HL_YOU.test(body))
      ? 1
      : 0;
  }
  if (UP_TO_YOU.test(body)) return 0;
  let r = requests(body);
  // "…? Please tell me so I can help": the same question again.
  // "…? Please tell me so I can help": the same question again, when nothing is asked for on
  // either side of the verb (Hindi puts the object before it, English after).
  if (r && afterQuestion) {
    const [before, after] = body.split(
      /बताइए|बताइये|bataiye|tell me|let me know/i,
    );
    const words = (before ?? '')
      .replace(/कृपया|please|kripya|एक बार|ek baar/giu, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    if (
      after !== undefined &&
      words === 0 &&
      /^\s*(?:ताकि|तो|so\b|taaki|[,—–।.]|$)/iu.test(after)
    )
      r = 0;
  }
  const lastClause = strip(body.split(/[,—–]/).pop() ?? '');
  const asking =
    startsAsking(body) ||
    (lastClause !== body && startsAsking(lastClause)) ||
    (HI_ANY.test(lastClause) && HI_YOU.test(lastClause)) ||
    (HL_QWORD.test(lastClause) && HL_YOU.test(lastClause)) ||
    TAG.test(body);
  // "Would you like a call back — if so, please tell me …" is two; "Tell me which day you'll come" one.
  if (r) return r + (startsAsking(body) ? 1 : 0);
  return asking ? 1 : 0;
}

export function countQuestions(reply: string): number {
  let text = (reply ?? '').replace(URL, ' ');
  const offer = TEAM_OFFER.exec(text);
  const tail = offer ? 1 : 0;
  if (offer) text = text.slice(0, offer.index + offer[0].length);
  text = text.replace(QUOTED, ' ').replace(ASIDE, ' ');
  let n = 0;
  let last = 0;
  for (const s of sentences(text)) {
    if (offer && TEAM_OFFER.test(s)) continue;
    last = isListItem(s) && !MARK.test(s) ? 0 : asks(s, last > 0);
    n += last;
  }
  return n + tail;
}

/**
 * The reply cut after its first `max` questions: everything up to and including the last allowed
 * question, plus any statement sentences before it. Used only where the counter meets its bar.
 */
export function keepQuestions(reply: string, max: number): string {
  const parts = sentences(reply ?? '');
  const out: string[] = [];
  let asked = 0;
  for (const s of parts) {
    const q = countQuestions(s);
    if (q > 0) {
      if (asked + q > max) break;
      asked += q;
    }
    out.push(s);
  }
  return out.join(' ').replace(/\s+\n/g, '\n').trim();
}

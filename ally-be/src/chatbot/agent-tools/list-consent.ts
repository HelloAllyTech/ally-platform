import type { ListNextStep } from '../entity/collection.entity';
import { isContactRelation } from '../lists/list-fields';
import type { ListDefinitionView } from '../lists/list-definitions.service';
import type { ListRecordView } from '../lists/list-types';

import { ListFieldType } from '../enum/list.enum';
import {
  atDefault,
  headlineFor,
  isRealName,
  placesFor,
  placesWords,
  placesWordsHi,
  type CardHeadline,
  type RelatedWords,
} from './entry-words';
/**
 * Consent for a list write (chunk H1 Part B). The agent may add or change an entry only after the
 * person said a plain yes, in a LATER turn, to an assistant message that named exactly that entry:
 * its day and time, its details (the service) and the person. Enforced in ally-be's gateway, so no
 * prompt, playbook or owner instruction can switch it off.
 *
 * The flow:
 * 1. The agent calls `create_*`/`update_*`. The gateway dry-runs the write (so a full slot or the
 *    per-person limit is refused before anything is asked) and, without consent, stores an offer
 *    for this conversation and answers `needs_confirmation` with a fixed question built from the
 *    dry-run record. ally-be makes sure the reply carries that question.
 * 2. Next turn, when ally-be signs the run token, it checks the person's message is a plain yes and
 *    the assistant's previous message contained the question; only then does the token carry the
 *    offer's id.
 * 3. The gateway writes only when the token's offer id matches the stored offer AND the write is
 *    the same entry. Anything else is a new offer and a new question.
 */

/** A write waiting for a yes: one per conversation, the latest. */
export interface WriteOffer {
  id: string;
  /** The run that asked: the yes must come in a later one. */
  runId: string;
  tool: string;
  /** What exactly would be written: the same key or no write. */
  key: string;
  list: string;
  questions: OfferQuestions;
  createdAt: number;
  /**
   * BT1: the tool's input as the agent sent it, so a Confirm tap writes exactly this entry through
   * the same tool, with no model call; and the card the tap confirms, built from the dry-run entry.
   * Absent on offers stored before BT1 (those are confirmed by a typed yes only).
   */
  input?: Record<string, string | number>;
  card?: OfferCard;
}

/** What a confirmation card shows (BT1): built in code from the dry-run entry, never from text. */
export interface OfferCard {
  action: 'create' | 'update' | 'cancel';
  list: string;
  title: string;
  headline: CardHeadline;
  details: { label: string; value: string }[];
  /** FX15 B-C9: the list's next step, said after the done line. */
  next_step?: ListNextStep;
}

export interface OfferQuestions {
  en: string;
  hi: string;
  // COPY: approved by Shehbaz 16 Dec (FX15 B-C6: the Hinglish confirm questions, in TE1's "hum" form).
  /**
   * FX15 B-C6: Hinglish, in Latin letters and TE1's "hum" form. Absent on offers stored before it,
   * which a Hinglish chat then gets in English (its Latin script), never in Devanagari.
   */
  hl?: string;
}

/** How long an unanswered question stays answerable. */
export const OFFER_TTL_S = 24 * 60 * 60;

// ---- a plain yes -------------------------------------------------------------------------------

const YES =
  /(?:^|[\s,.!])(?:yes|yeah|yep|yup|ya|yea|sure|ok|okay|okk?|confirm(?:ed)?|correct|right|perfect|great|fine|go ahead|book it|do it|please do|sounds good|that works|done|haan|haa|han|ha|haanji|ji|jee|theek hai|thik hai|thik h|chalega|kar do|kardo|kar dijiye|हाँ|हां|हा|जी|ठीक है|कर दो|कर दीजिए|कीजिए|बुक कर दो|बुक कर दीजिए|चालेल|ठीक आहे|बरोबर|करा|बुक करा|पाठवा)(?=$|[\s,.!।])/iu;

/**
 * FX20 J3: Marathi's yes, "हो" or "होय". Bots reply in Marathi and the person answers the
 * question in it; before, "हो" wasn't a yes and the card asked again. Only as the reply's first
 * word: inside a Hindi sentence "हो" means "be" ("हो सकता है").
 */
const MR_YES_FIRST = /^\s*(?:हो|होय)(?=$|[\s,.!।])/u;

/** Anything that adds or changes a detail, or says no: then it isn't a yes to the question. */
const NOT_YES =
  /\?|\d|[०-९]|(?:^|[\s,.!])(?:no|not|nope|don'?t|cancel|instead|but|change|another|different|other|then|rather|later|also|and|except|wait|nahi|nahin|nai|mat|na|o'?clock|baje|नहीं|मत|बदल|लेकिन|पर|बजे|नाही|नको|पण|बदला|वाजता|दुसरा|दुसरी|दुसरं)(?=$|[\s,.!।])/iu;

/** At most this many words: "Yes please, go ahead and book it." */
const MAX_YES_WORDS = 8;

/**
 * Whether a message is a plain yes, with nothing added or changed: "Yes.", "Yes, book it.",
 * "haan kar do", "हाँ, बुक कर दीजिए". A message that names a time ("OK, 1pm then for the LASIK
 * consultation."), asks something, or says no is never one.
 */
export function isPlainYes(
  text: string | null | undefined,
  /**
   * FIX-14DEC (P9): what the open question does. To "Shall I cancel…?", "yes cancel" and
   * "cancel it" agree with it; before, the word "cancel" made it not a yes, the model was left
   * to answer and handed the chat over instead.
   */
  action?: OfferCard['action'],
): boolean {
  const said = (text ?? '').trim();
  if (!said) return false;
  const words = said.split(/\s+/).filter(Boolean);
  if (words.length > MAX_YES_WORDS) return false;
  if (action === 'cancel') {
    if (CANCEL_ALONE.test(said)) return true;
    const rest = ` ${said} `.replace(CANCEL_WORDS, ' ');
    return (YES.test(rest) || MR_YES_FIRST.test(rest)) && !NOT_YES.test(rest);
  }
  return (
    (YES.test(` ${said} `) || MR_YES_FIRST.test(said)) &&
    !NOT_YES.test(` ${said} `)
  );
}

/** The words of a cancel, which agree with a cancel question (FIX-14DEC P9). */
const CANCEL_WORDS =
  /(?<=^|[\s,.!])(?:cancel(?:led)?(?:\s+(?:it|that|kar))?|radd|रद्द)(?=$|[\s,.!])/giu;
/** "Cancel it.", "please cancel": a whole reply that only says to cancel. */
const CANCEL_ALONE =
  /^\s*(?:please\s+)?cancel(?:\s+(?:it|that))?(?:\s+please)?[\s.!]*$/iu;

/** What an open offer does: its card's action, or for an offer from before BT1, its question. */
export function offerAction(
  offer: Pick<WriteOffer, 'card' | 'questions'> | null | undefined,
): OfferCard['action'] | undefined {
  if (!offer) return undefined;
  if (offer.card?.action) return offer.card.action;
  return /^Shall I (?:cancel|withdraw)\b/.test(offer.questions?.en ?? '')
    ? 'cancel'
    : undefined;
}

// ---- the question ------------------------------------------------------------------------------

const normal = (text: string): string =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[“”"'’‘*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Whether an assistant message carried the offer's question, in either language. */
export function questionShown(
  message: string | null | undefined,
  questions: OfferQuestions,
): boolean {
  const said = normal(message ?? '');
  if (!said) return false;
  return variants(questions).some((q) => said.includes(normal(q)));
}

const variants = (questions: OfferQuestions): string[] =>
  [questions.en, questions.hi, questions.hl].filter(
    (q): q is string => typeof q === 'string' && q.trim().length > 0,
  );

/**
 * The question in the person's language: Hindi (Devanagari) for `hi`, Hinglish for `hi-latn`,
 * otherwise English. FX15 B-C6: `hi-latn` got the Devanagari question under "Confirm karein".
 */
export const questionIn = (
  questions: OfferQuestions,
  language: string | null | undefined,
): string => {
  const tag = (language ?? '').toLowerCase();
  if (tag === 'hi-latn') return questions.hl || questions.en;
  return tag.startsWith('hi') ? questions.hi : questions.en;
};

/**
 * FX15 B-C6: a reply that asks the offer's question in another language than the person's ("Shall
 * I…?" in a Hinglish chat) asks it in theirs instead; the rest of the reply is kept. Unchanged when
 * the reply already asks it in their language, or asks none of them as written.
 */
export function withQuestionIn(
  answer: string,
  questions: OfferQuestions,
  language: string | null | undefined,
): string {
  const wanted = questionIn(questions, language);
  if (answer.includes(wanted)) return answer;
  const shown = variants(questions).find(
    (q) => q !== wanted && answer.includes(q),
  );
  return shown ? answer.replace(shown, wanted) : answer;
}

interface Described {
  title: string;
  person?: string;
  details: string[];
  status?: string;
  /** The related entry's day, time and place (Q4 G5): a registration's event, a booking's slot. */
  when?: string;
  where?: string;
  /** Places it takes, on a list with a capacity rule ("1 place"). */
  places?: number;
  /** Every detail said back, with its field (TF1 round 2: an application names its service and centre). */
  fields: { key: string; label: string; type: ListFieldType; value: string }[];
}

/** An entry as the question names it: its title, the person, and up to two other details. */
/** The detail that holds who a booking is for (Q4 B13; list-tools' `bookedForField`). */
const BOOKED_FOR = /booked.?for|patient|attendee|guest.?name|for.?whom/i;

function describe(
  list: ListDefinitionView,
  record: ListRecordView,
  related: RelatedWords = {},
): Described {
  const titleKey = list.settings?.title_field;
  const personKey = list.settings?.person_field;
  const display = record.display ?? {};
  const details: string[] = [];
  let status: string | undefined;
  let person = personKey ? display[personKey] : undefined;
  let bookedFor: string | undefined;
  const fields: Described['fields'] = [];
  for (const f of list.fields) {
    if (f.archived_at || f.privacy?.masked) continue;
    const value = String(display[f.key] ?? '').trim();
    if (!value) continue;
    if (f.key === 'status') {
      status = value;
      continue;
    }
    if (f.key === titleKey) continue;
    // Q4 B13: a booking for someone else is said back as theirs ("for Lakshmi Rao").
    if (
      f.type === ListFieldType.TEXT &&
      BOOKED_FOR.test(`${f.key} ${f.label}`)
    ) {
      bookedFor = value;
      continue;
    }
    // Q4 G5: a number at its default ("Guests 0") is never said back; places say it instead.
    if (atDefault(f, record.data?.[f.key] ?? value)) continue;
    if (f.type === ListFieldType.NUMBER && placesFor(list, {}) !== null)
      continue;
    if (f.options && isContactRelation(f)) {
      person = person ?? value;
      continue;
    }
    if (f.key === personKey) continue;
    if (value === record.title) continue;
    fields.push({ key: f.key, label: f.label, type: f.type, value });
    if (details.length < 3) details.push(value);
  }
  // A contact with no name yet ("A contact"), or Try it's test visitor: not a name to say back
  // (Q4 G5, Round 8: "Shall I add this… for Try it").
  if (person && !isRealName(person)) person = undefined;
  if (bookedFor && isRealName(bookedFor)) person = bookedFor;
  // FX15 B-C6: an entry titled with the person's own name ("Meera Joshi") was said back as
  // "Meera Joshi, … for Meera Joshi". Named once.
  if (person && sameName(person, record.title)) person = undefined;
  const places = placesFor(list, record.data ?? {});
  return {
    title: record.title,
    ...(person ? { person } : {}),
    details,
    ...(status ? { status } : {}),
    ...(related.when ? { when: related.when } : {}),
    ...(related.where ? { where: related.where } : {}),
    ...(places !== null ? { places } : {}),
    fields,
  };
}

/** " on Sun 29 Nov, 11:00 at Bandra West station (1 place)" (Q4 G5). */
const whenWhere = (d: Described): string =>
  [
    d.when ? ` on ${d.when}` : '',
    d.where ? ` at ${d.where}` : '',
    d.places ? ` (${placesWords(d.places)})` : '',
  ].join('');
const whenWhereHi = (d: Described): string =>
  [
    d.when ? ` ${d.when}` : '',
    d.where ? `, ${d.where}` : '',
    d.places ? ` (${placesWordsHi(d.places)})` : '',
  ].join('');

const whenWhereHl = (d: Described): string =>
  [
    d.when ? ` ${d.when}` : '',
    d.where ? `, ${d.where}` : '',
    d.places ? ` (${d.places} jagah)` : '',
  ].join('');

const said = (d: Described, fallback: string): string =>
  d.details.length ? d.details.join(', ') : fallback;

/** Whether a change ends the entry ("cancelled", "no show"…): then the question says cancel. */
const ENDS = /cancel|withdraw|no.?show|rejected|declined/i;

/** Whether an update ends the entry (BT1: its card says cancel, its done card "Cancelled"). */
export function endsEntry(
  list: ListDefinitionView,
  after: ListRecordView,
  before: ListRecordView | null,
): boolean {
  if (!before) return false;
  const a = describe(list, after).status;
  const b = describe(list, before).status;
  return Boolean(a && ENDS.test(a) && !(b && ENDS.test(b)));
}

/**
 * What exactly a write would do, as a key (the same key or no write) and the question that names
 * it. `before` is the entry an update changes; `booking` is a list people book into.
 */
export function offerFor(
  list: ListDefinitionView,
  kind: 'create' | 'update',
  after: ListRecordView,
  before: ListRecordView | null,
  booking: boolean,
  related: RelatedWords = {},
  /** Q4 B13: the person a booking for someone else is for, said back in the question. */
  forPerson?: string,
  /** FX1 N9: the day and time of the entry a move or cancel changes ("from Wed 9 Dec"). */
  relatedBefore: RelatedWords = {},
): { key: string; questions: OfferQuestions } {
  const a = describe(list, after, related);
  if (forPerson) a.person = forPerson;
  // FX15 B-C6: named once when the entry's title is their name ("Meera Joshi, … for Meera Joshi").
  if (a.person && sameName(a.person, a.title)) delete a.person;
  // The person isn't in the key: the token pins every write to the person in the chat, and their
  // name can change between the question and the yes (it is saved after a reply).
  const personKey = list.settings?.person_field;
  const key = JSON.stringify([
    kind,
    list.key,
    before?.id ?? null,
    a.title,
    Object.entries(after.display ?? {})
      .filter(
        ([k, v]) =>
          k !== personKey && v !== '' && v !== null && v !== undefined,
      )
      .filter(([k]) => !isPersonField(list, k))
      // Q4 G5 (Round 7 R5): a yes still counts when the model only fills a quantity or the
      // person's name between the question and the yes. The list's rules still check both.
      .filter(([k]) => !isQuantityOrName(list, k))
      .sort(([x], [y]) => x.localeCompare(y)),
  ]);
  if (kind === 'update' && before) {
    const b = describe(list, before, relatedBefore);
    const named = entryName(list, b, booking);
    if (a.status && ENDS.test(a.status) && !(b.status && ENDS.test(b.status))) {
      // TF1 round 2 (Saathi B-4): a callback request is named as one, with its day and time
      // ("Shall I cancel your evening on 9800000007?" before).
      if (headlineFor(list, 'create', false) === 'callback') {
        const when = callbackWhen(b);
        return {
          key,
          questions: {
            en: `Shall I cancel your callback request${when ? ` for ${when}` : ''}?`,
            hi: `क्या मैं आपका कॉल बैक का अनुरोध${when ? ` (${when})` : ''} रद्द कर दूँ?`,
            hl: `Kya hum aapki callback request${when ? ` (${when})` : ''} cancel kar dein?`,
          },
        };
      }
      // FX1 N9: the entry by what it is and when ("Shall I withdraw your old-age pension
      // application for Kamla Devi Yadav?"), never "your 9415022334, … on Kamla Devi Yadav".
      if (named) {
        const withdraw =
          headlineFor(list, 'create', booking) === 'application' ||
          /question/i.test(`${list.key} ${list.name}`);
        return {
          key,
          questions: {
            en: `Shall I ${withdraw ? 'withdraw' : 'cancel'} your ${named.en}${named.whenEn}?`,
            hi: `क्या मैं ${[named.whenHi.trim(), named.mineHi, named.hi].filter(Boolean).join(' ')} ${withdraw ? 'वापस ले लूँ' : 'रद्द कर दूँ'}?`,
            hl: `Kya hum ${[named.whenHl.trim(), named.mineHl, named.hl].filter(Boolean).join(' ')} ${withdraw ? 'wapas le lein' : 'cancel kar dein'}?`,
          },
        };
      }
      return {
        key,
        questions: {
          en: `Shall I cancel your ${said(b, 'entry')} on ${b.title}?`,
          hi: `क्या मैं ${b.title} का आपका ${said(b, 'एंट्री')} रद्द कर दूँ?`,
          hl: `Kya hum ${b.title} ka aapka ${said(b, 'entry')} cancel kar dein?`,
        },
      };
    }
    const sameDetails = said(a, '') === said(b, '');
    // FX1 N9: a move names the entry and both times ("Shall I move your Calm Minds circle booking
    // from Wed 9 Dec, 5:00 pm to Wed 2 Dec, 5:00 pm?").
    if (named && b.when && a.when && b.when !== a.when) {
      return {
        key,
        questions: {
          en: `Shall I move your ${named.en} from ${b.when} to ${a.when}?`,
          hi: `क्या मैं ${[named.mineHi, named.hi].filter(Boolean).join(' ')} ${b.when} से बदलकर ${a.when} कर दूँ?`,
          hl: `Kya hum ${[named.mineHl, named.hl].filter(Boolean).join(' ')} ${b.when} se badalkar ${a.when} kar dein?`,
        },
      };
    }
    return {
      key,
      questions: sameDetails
        ? {
            en: `Shall I move your ${said(b, 'entry')} on ${b.title} to ${a.title}?`,
            hi: `क्या मैं ${b.title} का आपका ${said(b, 'एंट्री')} बदलकर ${a.title} कर दूँ?`,
            hl: `Kya hum ${b.title} ka aapka ${said(b, 'entry')} badalkar ${a.title} kar dein?`,
          }
        : {
            en: `Shall I change your ${said(b, 'entry')} on ${b.title} to ${said(a, 'entry')} on ${a.title}?`,
            hi: `क्या मैं ${b.title} का आपका ${said(b, 'एंट्री')} बदलकर ${a.title} पर ${said(a, 'एंट्री')} कर दूँ?`,
            hl: `Kya hum ${b.title} ka aapka ${said(b, 'entry')} badalkar ${a.title} par ${said(a, 'entry')} kar dein?`,
          },
    };
  }
  const forWhom = a.person ? ` for ${a.person}` : '';
  const forWhomHi = a.person ? `${a.person} के लिए ` : '';
  const forWhomHl = a.person ? `${a.person} ke liye ` : '';
  // Q4 G5 (approved 23 Nov): the verb follows what the list is for, as the card's headline does.
  const asked = askedByKind(list, a, booking);
  if (asked) return { key, questions: asked };
  if (booking) {
    // The related entry names the day, time and place (Q4 G5): "Shall I book Bandra Sunday food
    // drive on Sun 29 Nov, 11:00 at Bandra West station (1 place)?", never "book 0 on…".
    if (a.when || a.where) {
      // BT1: the time is named once. An appointment's title is its slot's time, which "on {when}"
      // already says ("Shall I book Sat 28 Nov 2026, 10:00, Antenatal check-up on Sat 28 Nov…").
      // FX20 J (T20-16): and every other fact once: "Tue 22 Dec 2026, Niphad, 10:30, Ramesh Patil,
      // Kherwadi on Tue 22 Dec 2026 (1 place) for Ramesh Patil?" said the day and the name twice.
      const named = saidOnce([a.title, ...a.details], a);
      return {
        key,
        questions: {
          en: `Shall I book ${named.join(', ') || 'this'}${whenWhere(a)}${forWhom}?`,
          hi: `क्या मैं ${forWhomHi}${named.join(', ') || 'यह'}${whenWhereHi(a)} बुक कर दूँ?`,
          hl: `Kya hum ${forWhomHl}${named.join(', ') || 'yeh'}${whenWhereHl(a)} book kar dein?`,
        },
      };
    }
    const places = a.places ? ` (${placesWords(a.places)})` : '';
    return {
      key,
      questions: {
        en: `Shall I book ${said(a, 'this')} on ${a.title}${places}${forWhom}?`,
        hi: `क्या मैं ${forWhomHi}${a.title} पर ${said(a, 'यह')} बुक कर दूँ?`,
        hl: `Kya hum ${forWhomHl}${a.title} par ${said(a, 'yeh')} book kar dein?`,
      },
    };
  }
  const what = [a.title, ...a.details].filter(Boolean).join(', ');
  return {
    key,
    questions: {
      en: `Shall I add this to ${list.name}: ${what}${forWhom}?`,
      hi: `क्या मैं इसे ${list.name} में जोड़ दूँ: ${what}${a.person ? ` (${a.person})` : ''}?`,
      hl: `Kya hum ise ${list.name} mein jod dein: ${what}${a.person ? ` (${a.person})` : ''}?`,
    },
  };
}

/**
 * The question for a registration, a callback or an application (Q4 G5): "Shall I register you
 * for…?", "Shall I request a callback for…?", "Shall I send your application for…?". Null for a
 * booking or anything else, which keeps "Shall I book…?" or "Shall I add… to {list}?".
 */
function askedByKind(
  list: ListDefinitionView,
  a: Described,
  booking: boolean,
): OfferQuestions | null {
  const kind = headlineFor(list, 'create', booking);
  if (kind !== 'registered' && kind !== 'callback' && kind !== 'application') {
    return null;
  }
  const what = saidOnce([a.title, ...a.details], a).join(', ');
  if (kind === 'registered') {
    const who = a.person ?? 'you';
    const whoHi = a.person ? `${a.person} को` : 'आपको';
    const whoHl = a.person ? `${a.person} ko` : 'aapko';
    return {
      en: `Shall I register ${who} for ${what}${whenWhere(a)}?`,
      hi: `क्या मैं ${whoHi} ${what}${whenWhereHi(a)} के लिए रजिस्टर कर दूँ?`,
      hl: `Kya hum ${whoHl} ${what}${whenWhereHl(a)} ke liye register kar dein?`,
    };
  }
  if (kind === 'callback') {
    // TF1 round 2 (Saathi B-4): "Shall I request a callback for Asha on 9800000007, tomorrow
    // evening?" (the phone was the title, and the day was never said).
    const phone = callbackPhone(a);
    const when = callbackWhen(a);
    const en = [phone ? ` on ${phone}` : '', when ? `, ${when}` : ''].join('');
    const hi = [phone, when].filter(Boolean).join(', ');
    return {
      en: `Shall I request a callback for ${a.person ?? 'you'}${en}?`,
      hi: `क्या मैं ${a.person ? `${a.person} के लिए` : 'आपके लिए'} कॉलबैक का अनुरोध भेज दूँ${hi ? ` (${hi})` : ''}?`,
      hl: `Kya hum ${a.person ? `${a.person} ke liye` : 'aapke liye'} callback request bhej dein${hi ? ` (${hi})` : ''}?`,
    };
  }
  // TF1 round 2 (Sahyog N-11, Saathi B-4): "Shall I send an application for aids and appliances
  // at Malviya Nagar for Ravi Test (9800000011)?": the service's short name, the centre, the
  // person, then the phone (never "your application for 9800000011, Aids and appliances (…)").
  const phone =
    a.fields.find((f) => f.type === ListFieldType.PHONE)?.value ??
    callbackPhone(a);
  const fieldLike = (re: RegExp) =>
    a.fields.find(
      (f) => f.type !== ListFieldType.NUMBER && re.test(`${f.key} ${f.label}`),
    )?.value;
  const service = fieldLike(SERVICE_FIELD);
  const placeValue = fieldLike(PLACE_FIELD) ?? a.where;
  // FX1 re-check: an application is for the name on it ("my mother, Kamla Devi Yadav"), not
  // always the person in the chat.
  const forName = titleIsPersonName(list, a.title) ? a.title : a.person;
  const rest = [a.title, ...a.details]
    .filter(
      (x) =>
        x && x !== a.person && x !== forName && x !== phone && x !== placeValue,
    )
    .join(', ');
  // "at Malviya Nagar", not "at Malviya Nagar centre" (the approved N-11 wording).
  const place = placeValue ? shortPlace(placeValue) : placeValue;
  const named = service ? shortService(service) : rest;
  const namedHi = service ? shortService(service, false) : rest;
  const tel = phone ? ` (${phone})` : '';
  // COPY: needs approval (TF1 round 2)
  return {
    en:
      `Shall I send ${forName ? 'an' : 'your'} application` +
      `${named ? ` for ${named}` : ''}${place ? ` at ${place}` : ''}` +
      `${forName ? ` for ${forName}` : ''}${tel}?`,
    hi:
      `क्या मैं ${forName ? `${forName} के लिए ` : ''}${place ? `${place} में ` : ''}` +
      `${namedHi ? `${namedHi} का ` : ''}${forName ? '' : 'आपका '}आवेदन भेज दूँ${tel}?`,
    hl:
      `Kya hum ${forName ? `${forName} ke liye ` : ''}${place ? `${place} mein ` : ''}` +
      `${namedHi ? `${namedHi} ka ` : ''}${forName ? '' : 'aapka '}application bhej dein${tel}?`,
  };
}

/**
 * FX1 N9 (TF2; TF1's open question 1): an entry named by what it is, for whom, and when, as a
 * change or cancel names it: "old-age pension application for Kamla Devi Yadav", "Calm Minds circle
 * booking" with " on Wed 9 Dec, 5:00 pm", "question “Is there a dress code?”". Null for a list
 * that is none of these: the question then says it as before.
 */
export function entryName(
  list: ListDefinitionView,
  d: Described,
  booking: boolean,
): {
  en: string;
  hi: string;
  /** "आपका" or "आपकी", as the Hindi noun takes it (बुकिंग is feminine). */
  mineHi: string;
  whenEn: string;
  whenHi: string;
  /** FX15 B-C6: the same in Hinglish ("aapki", "{when} ki "). */
  hl: string;
  mineHl: string;
  whenHl: string;
} | null {
  const kind = headlineFor(list, 'create', booking || Boolean(d.when));
  const forWho = d.person ? ` for ${d.person}` : '';
  const forWhoHi = d.person ? `${d.person} के लिए ` : '';
  const forWhoHl = d.person ? `${d.person} ke liye ` : '';
  if (kind === 'application') {
    const service = d.fields.find(
      (f) =>
        f.type !== ListFieldType.NUMBER &&
        SERVICE_FIELD.test(`${f.key} ${f.label}`),
    )?.value;
    // An application's title is the name of who it's for, which may not be the person in the
    // chat (FX1 re-check: "for my mother, Kamla Devi Yadav" read "for Shabnam Ali"). Said once.
    const who = titleIsPersonName(list, d.title) ? d.title : d.person;
    return {
      en: `${service ? `${shortService(service)} ` : ''}application${who ? ` for ${who}` : ''}`,
      // "{name} के लिए {service} का आपका आवेदन": "आपका" sits with the noun.
      hi: `${who ? `${who} के लिए ` : ''}${service ? `${shortService(service, false)} का ` : ''}आपका आवेदन`,
      mineHi: '',
      whenEn: '',
      whenHi: '',
      hl: `${who ? `${who} ke liye ` : ''}${service ? `${shortService(service, false)} ka ` : ''}aapka application`,
      mineHl: '',
      whenHl: '',
    };
  }
  if (/question/i.test(`${list.key} ${list.name}`)) {
    // Questions for the team: the question itself, once ("…volunteers??" before).
    const asked = d.title.trim().replace(/([?？])[?？]+$/, '$1');
    if (!asked) return null;
    return {
      en: `question “${asked}”`,
      hi: `सवाल “${asked}”`,
      mineHi: 'आपका',
      whenEn: '',
      whenHi: '',
      hl: `sawaal “${asked}”`,
      mineHl: 'aapka',
      whenHl: '',
    };
  }
  if (kind === 'booked' || kind === 'registered') {
    // An appointment's title is its slot's time, which "on {when}" already says: its service
    // names it instead ("Eye checkup booking").
    const name =
      d.when && d.when.includes(d.title) ? (d.details[0] ?? '') : d.title;
    const noun = kind === 'booked' ? 'booking' : 'registration';
    const nounHi = kind === 'booked' ? 'बुकिंग' : 'रजिस्ट्रेशन';
    return {
      en: `${name ? `${name} ` : ''}${noun}${forWho}`,
      hi: `${forWhoHi}${name ? `${name} की ` : ''}${nounHi}`,
      mineHi: kind === 'booked' ? 'आपकी' : 'आपका',
      whenEn: d.when ? ` on ${d.when}` : '',
      whenHi: d.when ? `${d.when} की ` : '',
      hl: `${forWhoHl}${name ? `${name} ki ` : ''}${noun}`,
      mineHl: kind === 'booked' ? 'aapki' : 'aapka',
      whenHl: d.when ? `${d.when} ki ` : '',
    };
  }
  return null;
}

/**
 * FX20 J (T20-16): the parts of an entry a confirmation names, each fact once. A part's pieces
 * ("Tue 22 Dec 2026, Niphad") that the question says anyway are dropped: the day and place ("on
 * {when}", "at {where}") and the person ("for {person}"), and a piece already named. The
 * confirmation question and the card are built from the same entry, so the text says each detail
 * once and the card shows them all.
 */
function saidOnce(parts: (string | undefined)[], d: Described): string[] {
  const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
  const when = norm(d.when ?? '');
  const where = norm(d.where ?? '');
  // Whole words only: a detail "2" is not said by "Tue 22 Dec".
  const within = (text: string, p: string) =>
    ` ${text.replace(/,/g, ' ').replace(/\s+/g, ' ')} `.includes(
      ` ${p.replace(/,/g, ' ').replace(/\s+/g, ' ')} `,
    );
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    const pieces = part.split(/,\s+/).filter((piece) => {
      const p = norm(piece);
      if (!p || seen.has(p)) return false;
      if (within(when, p) || within(where, p)) return false;
      if (d.person && sameName(piece, d.person)) return false;
      seen.add(p);
      return true;
    });
    if (pieces.length) out.push(pieces.join(', '));
  }
  return out;
}

const sameName = (a: string, b: string): boolean =>
  a.trim().toLowerCase().replace(/\s+/g, ' ') ===
  b.trim().toLowerCase().replace(/\s+/g, ' ');

/** Whether an entry's title is a person's name: its title field is a name ("Name"), as on Applications. */
function titleIsPersonName(list: ListDefinitionView, title: string): boolean {
  const field = list.fields.find((f) => f.key === list.settings?.title_field);
  return (
    field?.type === ListFieldType.TEXT &&
    /name/i.test(`${field.key} ${field.label}`) &&
    isRealName(title) &&
    !/\d/.test(title)
  );
}

/** "Malviya Nagar centre" → "Malviya Nagar"; a name that is only "Centre" stays as it is. */
export function shortPlace(name: string): string {
  const short = name
    .replace(/^\s*the\s+/i, '')
    .replace(/\s+(?:centre|center|branch|office)\s*$/i, '')
    .trim();
  return short || name.trim();
}

/** The detail that names an application's service, and the one that names its centre. */
const SERVICE_FIELD = /service|scheme|programme|program|benefit/i;
const PLACE_FIELD = /centre|center|location|branch|office|venue|place|where/i;

/**
 * A service's short name mid-sentence: "Aids and appliances (wheelchairs, hearing aids…)" →
 * "aids and appliances"; "Help with a disability certificate (UDID card)" → "a disability
 * certificate". An acronym keeps its capitals ("UDID card").
 */
export function shortService(name: string, lower = true): string {
  const short = name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^\s*help with\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!short) return name.trim();
  return lower
    ? short.replace(/^\p{Lu}(?!\p{Lu})/u, (c) => c.toLowerCase())
    : short;
}

const PHONE_LIKE = /^\+?[\d\s()-]{8,}$/;
/** A callback's phone, among the title and details. */
const callbackPhone = (d: Described): string | undefined =>
  [d.title, ...d.details].find((x) => PHONE_LIKE.test(x ?? ''));
/**
 * A callback's day and time ("Thu 26 Nov 2026 evening"), from its details only: the title is
 * who asked (never "Visitor · 6188 Thu 26 Nov").
 */
const callbackWhen = (d: Described): string =>
  d.details.filter((x) => x && !PHONE_LIKE.test(x) && x !== d.person).join(' ');

/** What the agent reads when a write waits for a yes. */
export const askFirstMessage = (
  question: string,
  questions?: OfferQuestions,
): string =>
  `Not done yet: nothing is saved until the person says yes. Ask them exactly this, and nothing ` +
  `else about it: "${question}"` +
  // FX15 B-C6: in a Hinglish chat the English question was copied as it is ("the next one was
  // English"). The same question, word for word, in the person's language and script.
  (questions?.hi || questions?.hl
    ? `. If they write in Hindi, ask it word for word in their script instead: ` +
      [
        questions.hi ? `in Devanagari "${questions.hi}"` : '',
        questions.hl ? `in Latin letters (Hinglish) "${questions.hl}"` : '',
      ]
        .filter(Boolean)
        .join('; ')
    : '');

/** A number field, or a field for a name: what the model may still fill after the question. */
function isQuantityOrName(list: ListDefinitionView, key: string): boolean {
  const f = list.fields.find((field) => field.key === key);
  if (!f) return false;
  if (f.type === ListFieldType.NUMBER) return true;
  return (
    f.type === ListFieldType.TEXT && /(^|_)name$|^name|full.?name/i.test(f.key)
  );
}

function isPersonField(list: ListDefinitionView, key: string): boolean {
  const f = list.fields.find((field) => field.key === key);
  return Boolean(f?.options && isContactRelation(f));
}

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';

/**
 * Whether an assistant message named this entry: its date (day and month), its time (13:00,
 * 1:00 PM, 1pm) and its details (the service), in any wording. Used when the person said a plain
 * yes to a question the model wrote itself (chunk H1): the same entry, named, is what they agreed
 * to. A title that isn't a day and time must appear as written.
 */
export function namesEntry(
  message: string | null | undefined,
  list: ListDefinitionView,
  record: ListRecordView,
): boolean {
  const text = normal(message ?? '');
  if (!text) return false;
  const d = describe(list, record);
  if (!d.details.every((detail) => text.includes(normal(detail)))) return false;
  const when = new RegExp(
    `(\\d{1,2})\\s+(${MONTHS})\\w*\\s+\\d{4},?\\s+(\\d{1,2}):(\\d{2})`,
    'i',
  ).exec(d.title);
  if (!when) return text.includes(normal(d.title));
  const [, day, month, hh, mm] = when;
  const hour = Number(hh);
  const twelve = hour % 12 || 12;
  const ampm = hour < 12 ? 'am' : 'pm';
  const times = [
    `${hh}:${mm}`,
    `${hour}:${mm}`,
    `${twelve}:${mm} ${ampm}`,
    `${twelve}:${mm}${ampm}`,
    ...(mm === '00' ? [`${twelve} ${ampm}`, `${twelve}${ampm}`] : []),
  ];
  const dated =
    new RegExp(`\\b${Number(day)}(?:st|nd|rd|th)?\\s+${month}`, 'i').test(
      text,
    ) || new RegExp(`${month}\\w*\\s+${Number(day)}\\b`, 'i').test(text);
  return dated && times.some((t) => text.includes(t));
}

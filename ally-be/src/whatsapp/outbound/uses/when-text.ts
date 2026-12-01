import { ReplyLanguage } from 'src/chatbot/engine/reply-language';
import { EntryFacts } from './entry-facts.service';

const localeOf = (language: ReplyLanguage | string): string =>
  String(language).startsWith('hi') && language !== 'hi-latn'
    ? 'hi-IN'
    : 'en-IN';

/** "Tue 1 Dec" in the zone, in the person's language. */
export function dateText(
  at: Date,
  zone: string,
  language: ReplyLanguage | string,
): string {
  return new Intl.DateTimeFormat(localeOf(language), {
    timeZone: zone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(at)
    .replace(',', '');
}

/** "4:00 pm" in the zone. */
export function timeText(
  at: Date,
  zone: string,
  language: ReplyLanguage | string,
): string {
  return new Intl.DateTimeFormat(localeOf(language), {
    timeZone: zone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(at);
}

/** A day (YYYY-MM-DD) as "Tue 1 Dec". */
export function dayText(day: string, language: ReplyLanguage | string): string {
  return dateText(new Date(`${day}T12:00:00Z`), 'UTC', language);
}

/**
 * When and where, for a fixed line: "Tue 1 Dec, 4:00 pm, Andheri clinic". Never what it's for.
 */
export function whenText(facts: EntryFacts, language: ReplyLanguage): string {
  const parts: string[] = [];
  if (facts.startsAt) {
    parts.push(dateText(facts.startsAt, facts.timeZone, language));
    parts.push(timeText(facts.startsAt, facts.timeZone, language));
  } else if (facts.day) {
    parts.push(dayText(facts.day, language));
  }
  if (facts.place) parts.push(facts.place);
  return parts.join(', ');
}

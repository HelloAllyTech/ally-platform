import { dayIn, NUMBER_WORDS, shortLine, type ScenePlan } from './scene-plan';
import { groupSentences } from './script';

/**
 * Sample mode: scene plans made by plain rules, with no model called. It keeps Storypot usable
 * with no keys, and every screen that shows its work says "Sample mode". It reads the script
 * only for surface patterns (a number, a day, a quote, a list); it understands nothing.
 */
export interface SamplePlan {
  plans: ScenePlan[];
  suggestions: { sentence: number; after: string; reason: string }[];
}

const UNIT =
  /^(hours?|minutes?|days?|weeks?|months?|years?|children|people|families|students|volunteers|books|percent|%)$/i;

function numberIn(text: string): { value: string; unit?: string } | null {
  const tokens = text.split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    const bare = tokens[i]
      .replace(/[^\p{L}\p{N}%.,]/gu, '')
      .replace(/[.,]$/, '');
    const digit = /^\d[\d,.]*%?$/.test(bare)
      ? bare
      : NUMBER_WORDS[bare.toLowerCase()];
    if (!digit) continue;
    const next = (tokens[i + 1] ?? '').replace(/[^\p{L}%]/gu, '');
    return {
      value: digit.slice(0, 10),
      ...(UNIT.test(next) ? { unit: next } : {}),
    };
  }
  return null;
}

/** A sentence that opens by asking the viewer to do something. */
const ASKS =
  /^\W*(join|come|visit|call|register|sign|read|learn|donate|share|bring|start|try|book|write|send|tell|ask|find|get|watch|follow|give|help|apply|contact|meet|see|download|open|take|make|volunteer|support|let's|lets|please)\b/i;

export function samplePlan(
  sentences: string[],
  imageIds: string[],
): SamplePlan {
  const groups = groupSentences(sentences);
  let people = 0;
  let usedImage = false;
  let usedCalendar = false;
  const plans = groups.map((group, i): ScenePlan => {
    const text = group.map((n) => sentences[n]).join(' ');
    const last = i === groups.length - 1 && groups.length > 1;
    const quoted = text.match(/[\u201C"]([^\u201D"]{12,180})[\u201D"]/);
    const number = numberIn(text);
    const parts = text
      .replace(/[.!?\u0964]+$/, '')
      .split(/,\s+|\s+and\s+/)
      .map((p) => p.trim());
    const day = dayIn(text);

    if (last && day)
      return {
        sentences: group,
        type: 'calendar',
        caption: shortLine(text),
        headline: shortLine(text, 4, 40),
      };
    // A short line about a day in the middle of the script gets the calendar too, once.
    if (day && !usedCalendar && i > 0 && text.split(' ').length <= 6) {
      usedCalendar = true;
      // The calendar already shows the day, so the headline is the rest ("10 in the morning").
      const rest = text
        .replace(/\b(mon|tues|wednes|thurs|fri|satur|sun)day\b/i, '')
        .replace(/^[\s,]*(at|on|this|every)?\s+/i, '')
        .trim();
      return {
        sentences: group,
        type: 'calendar',
        caption: shortLine(text),
        headline: shortLine(rest.length > 2 ? rest : text, 4, 40),
      };
    }
    // A closing line that asks for something gets a button. One that only says goodbye
    // ("We hope to see you there.") would repeat itself three times, so it gets people.
    if (last && ASKS.test(text))
      return {
        sentences: group,
        type: 'callToAction',
        headline: shortLine(text, 6, 50),
        action: shortLine(text, 3, 28),
      };
    if (quoted) return { sentences: group, type: 'quote', text: quoted[1] };
    if (number && i === 0)
      return {
        sentences: group,
        type: 'bigNumber',
        value: number.value,
        unit: number.unit,
        icon: /hour|minute/i.test(number.unit ?? '') ? 'clock' : 'none',
      };
    if (
      parts.length >= 3 &&
      parts.length <= 4 &&
      parts.every((p) => p.length <= 60 && p.split(' ').length <= 6)
    )
      return {
        sentences: group,
        type: 'list',
        title: parts[0],
        items: parts.slice(1),
      };
    if (!usedImage && imageIds.length && i === Math.floor(groups.length / 2)) {
      usedImage = true;
      return { sentences: group, type: 'image', imageId: imageIds[0] };
    }
    people += 1;
    const reading = /\b(read|book|story|library)/i.test(text);
    return people % 2 === 1
      ? {
          sentences: group,
          type: 'oneCharacter',
          character: {
            kind: /child|kid|student/i.test(text) ? 'child' : 'adult',
            expression: 'smile',
            holds: reading ? 'book' : 'none',
          },
        }
      : {
          sentences: group,
          type: 'twoCharacters',
          left: { kind: 'adult', expression: 'smile', holds: 'none' },
          right: {
            kind: 'child',
            expression: 'laugh',
            holds: reading ? 'book' : 'none',
          },
        };
  });

  // Sample suggestions: only the plainest tidy-ups, so the before-and-after screen can be tried.
  const suggestions: SamplePlan['suggestions'] = [];
  sentences.forEach((sentence, n) => {
    const after = sentence
      .replace(/\s&\s/g, ' and ')
      .replace(/\b(very|really) (?=\w)/gi, '');
    if (after !== sentence && suggestions.length < 3)
      suggestions.push({
        sentence: n,
        after,
        reason: 'Shorter and easier to say aloud.',
      });
  });
  return { plans, suggestions };
}

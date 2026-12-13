/**
 * RX1 C2: the languages a good bot can be set to answer in, each with its stored code and the
 * names people use for it. A name or a code, in any case, resolves to the stored code, so "English,
 * Hindi and Hinglish" sets `["en", "hi", "hi-Latn"]`. Stored codes are as setup writes them
 * (`template-plan.ts`): Hinglish is `hi-Latn`.
 */
export interface LanguageEntry {
  code: string;
  /** Its name, as people read it. */
  label: string;
  /** Other names and spellings people write for it (lower case). */
  names: readonly string[];
}

// COPY: needs approval (RX1 C2: the language names)
export const LANGUAGE_REGISTRY: readonly LanguageEntry[] = [
  { code: 'en', label: 'English', names: ['english'] },
  { code: 'hi', label: 'Hindi', names: ['hindi', 'हिंदी', 'हिन्दी'] },
  {
    code: 'hi-Latn',
    label: 'Hinglish',
    names: [
      'hinglish',
      'hindi in roman letters',
      'hindi in english letters',
      'roman hindi',
      'hi_latn',
    ],
  },
  { code: 'mr', label: 'Marathi', names: ['marathi'] },
  { code: 'ta', label: 'Tamil', names: ['tamil'] },
  { code: 'kn', label: 'Kannada', names: ['kannada'] },
  { code: 'te', label: 'Telugu', names: ['telugu'] },
  { code: 'bn', label: 'Bengali', names: ['bengali', 'bangla'] },
];

/** A language tag as the draft accepts it (`bot-draft.dto.ts`). */
const TAG = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;

/** "HI-latn" → "hi-Latn": the primary subtag lower case, a script title case, a region upper. */
const tidyTag = (tag: string): string =>
  tag
    .split('-')
    .map((part, i) =>
      i === 0
        ? part.toLowerCase()
        : part.length === 4
          ? part[0].toUpperCase() + part.slice(1).toLowerCase()
          : part.length === 2
            ? part.toUpperCase()
            : part.toLowerCase(),
    )
    .join('-');

/** One name or code as its stored code, or null when it is neither. */
export function languageCodeOf(item: string): string | null {
  const text = item.trim().toLowerCase();
  if (!text) return null;
  const entry = LANGUAGE_REGISTRY.find(
    (e) =>
      e.code.toLowerCase() === text ||
      e.label.toLowerCase() === text ||
      e.names.includes(text),
  );
  if (entry) return entry.code;
  return TAG.test(text) ? tidyTag(text) : null;
}

/** "English, Hindi and Hinglish" → its parts. */
export function languageItems(value: unknown): string[] {
  const items = Array.isArray(value) ? value : [value];
  return items
    .filter((item): item is string => typeof item === 'string')
    .flatMap((item) => item.split(/\s*(?:,|\+|&|\/|;|\band\b)\s*/i))
    .map((item) => item.trim())
    .filter(Boolean);
}

/** The languages it knows by name, for a refusal: "English, Hindi, Hinglish, …". */
export const KNOWN_LANGUAGE_NAMES = (): string =>
  LANGUAGE_REGISTRY.map((e) => e.label).join(', ');

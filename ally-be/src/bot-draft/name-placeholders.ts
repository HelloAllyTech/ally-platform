import { AUTO_NAME_PATTERN } from './blank/auto-name';

/**
 * What a model writes for "no change" in a free-text field (Q4 N1, Round 8: Vandrevala was
 * published at /b/unchanged, and a reply said "you can reach unchanged on +91…"; the same word
 * renamed the Goonj draft on 20 Nov). Never a name, a title or a slug.
 */
const PLACEHOLDER =
  /^[\s"'([]*(unchanged|no change|not changed|same|keep|keep it|none|n\/?a|null|undefined|empty|nil|-+|—|tbd|placeholder|leave (it )?(as is|empty|unchanged))[\s"').\]]*$/i;

export function isPlaceholder(value: unknown): boolean {
  return typeof value === 'string' && PLACEHOLDER.test(value.trim());
}

/** The paths a placeholder must never be written to. */
export const NAME_PATHS = new Set([
  '/name',
  '/assistantName',
  '/branding/assistantName',
  '/branding/title',
]);

/**
 * TF1: a new draft's default name. Not a placeholder (it may be what's shown before anything is
 * named), but never chosen over a real name: the page said "people at Your assistant" while the
 * owner had named it.
 */
const DEFAULT_NAME =
  /^(your (good bot|assistant)|untitled (good bot|assistant))$/i;
/**
 * Any default: the old "Your assistant", "Your new Ally Chatbot DDMMYY1", or "Untitled assistant"
 * (UX2), which new assistants start with until the owner or their website names them.
 */
export const isDefaultName = (value: string): boolean =>
  DEFAULT_NAME.test(value.trim()) || AUTO_NAME_PATTERN.test(value.trim());

/** The same test, for SQL (`~*`): an empty name counts as a default too. */
export const DEFAULT_NAME_SQL =
  '^(your good bot|your assistant|untitled good bot|untitled assistant|your new ally chatbot [0-9]{7,})?$';

/** `value` unless it is empty, a placeholder or the default name (when the fallback is real). */
export function realName(
  value: string | null | undefined,
  fallback: string,
): string {
  const v = (value ?? '').trim();
  if (!v || isPlaceholder(v)) return fallback;
  if (isDefaultName(v) && fallback.trim() && !isDefaultName(fallback.trim()))
    return fallback;
  return v;
}

/**
 * RX1 H2: `{name}` in stored text (a template's instructions, a session script) filled in when it
 * is read, from the bot's current name, so a rename reaches it. A bot with no real name yet reads
 * `fallback` ("this organisation" in prompts, "the organisation" where a person reads it).
 */
/** What `{name}` reads as, where a person reads it, while the bot has no real name. */
export const UNNAMED_ORG = 'the organisation';

export function withOrgName(
  text: string,
  name: string | null | undefined,
  fallback: string,
): string {
  if (!text.includes('{name}')) return text;
  const v = (name ?? '').trim();
  const real = !v || isPlaceholder(v) || isDefaultName(v) ? fallback : v;
  return text.replace(/\{name\}/g, real);
}

/**
 * RX1 H2: words that are never a good bot's name. A pronoun the name reader took from a generated
 * description ("We: Helpline. …" named one bot "We"), the copilot's default and its variants
 * ("Untitled good bot 2"), and a bare "bot" or "assistant". Whole value only: "We Care Foundation"
 * and "Saathi Bot" are names.
 */
const NOT_A_NAME =
  /^(?:we|us|our|ours|i|me|my|mine|you|your|yours|they|them|their|it|its|he|she|him|her|this|that|here|there|hum|hamara|hamari|main|mera|meri|aap|aapka|हम|हमारा|हमारी|मैं|मेरा|मेरी|आप|आपका|name|(?:bot|its|the|our|my|your) name|untitled(?:\s.*)?|(?:(?:a|the|my|our|your|this|new)\s+)?(?:good\s+)?(?:bot|chat\s?bot|assistant)|(?:the|this) organi[sz]ation|your (?:business|organi[sz]ation|company))$/i;

/** Whether `value` can't be the bot's name: empty, a placeholder, a default or a non-name. */
export function isNotAName(value: unknown): boolean {
  if (typeof value !== 'string') return true;
  const v = value
    .trim()
    .replace(/^["'“”‘’(\[\s]+|["'“”‘’)\].!?,:;\s]+$/g, '')
    .replace(/\s+/g, ' ');
  return (
    !v || isPlaceholder(v) || isDefaultName(v) || NOT_A_NAME.test(v.trim())
  );
}

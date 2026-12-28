import { isDefaultName } from './name-placeholders';
import { LIBRARY_TEMPLATES } from './templates/library-templates';
import { STARTER_COPY } from './service/starter-bot';

/**
 * FX21 TA-24: a greeting Ally wrote with the bot's name in it follows a rename. The greeting kept
 * the old name ("Hello, I'm the bot for MT Aadhar Saathi …") after the bot became "MT Aadhar Mitra".
 *
 * Only a greeting Ally generated is refreshed: a template's greeting or the starter greeting, filled
 * with the old name, exactly as it was written. Anything the builder wrote or changed is theirs and
 * is never touched, even when it names the bot.
 */

const MAX_GREETING = 600;

/** The greetings Ally fills with the name: `{name}` where the name goes. */
const GENERATED_GREETINGS: readonly string[] = [
  ...new Set([
    ...LIBRARY_TEMPLATES.map((t) => t.persona.greeting),
    STARTER_COPY.greeting('{name}'),
    // The starter greeting's older wording (SB1), which `starterOps` still recognises.
    "Hi, I'm the assistant for {name}. What would you like to know?",
  ]),
].filter((g) => g.includes('{name}'));

const fill = (greeting: string, name: string): string =>
  greeting.replace(/\{name\}/g, name).slice(0, MAX_GREETING);

/**
 * The greeting with the new name, when `greeting` is one Ally generated for `oldName`; null when
 * it isn't (the builder's own words, or no greeting) or the name didn't change.
 */
export function greetingAfterRename(
  greeting: string | null | undefined,
  oldName: string | null | undefined,
  newName: string | null | undefined,
): string | null {
  const text = (greeting ?? '').trim();
  const before = (oldName ?? '').trim();
  const after = (newName ?? '').trim();
  if (!text || !before || !after || before === after) return null;
  for (const generated of GENERATED_GREETINGS) {
    if (fill(generated, before).trim() === text) return fill(generated, after);
  }
  return null;
}

/**
 * A template's instructions with the bot's real name, when they still carry the default name it
 * had when the template was applied ("You answer for Untitled good bot, …"): a bot started from a
 * template is named a few questions later. Null when the old name was a real one (the words may
 * be the builder's own), the instructions don't carry it, or nothing changed.
 */
export function instructionsAfterRename(
  instructions: unknown,
  oldName: string | null | undefined,
  newName: string | null | undefined,
): string | null {
  const before = (oldName ?? '').trim();
  const after = (newName ?? '').trim();
  if (typeof instructions !== 'string' || !before || !after) return null;
  if (before === after || !isDefaultName(before)) return null;
  if (!instructions.includes(before)) return null;
  return instructions.split(before).join(after);
}

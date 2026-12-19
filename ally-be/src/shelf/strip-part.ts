import { maskPersonalData } from '../knowledge-base/privacy/pii-scan';
import { maskIds } from '../chatbot/privacy/identity-mask';
import { ListFieldType } from '../chatbot/enum/list.enum';
import type { SentenceDef } from '../chatbot/sentences/sentence.types';
import type { ShelfPart, ShelfPartBody } from './part-format';

/**
 * MESH5 §2a: what a part keeps when it is saved to "Your parts", suggested to Ally or seeded from a
 * template. It keeps structure, wording, rules and tests. It loses personal data, list entries,
 * contact details, keys and secrets, the bot's own name (→ `{name}`), staff names, sign-offs,
 * WhatsApp template names and provenance. Pure; the result is a new object.
 */

export interface StripContext {
  /** The bot's name, replaced by `{name}` in every text. */
  botName?: string | null;
  /** Names to mask wherever they appear: staff, the clinical lead, the organisation's people. */
  names?: string[];
}

/** Named like a secret (the History's rule, `change-sentence.ts` SECRET_KEY). */
const SECRET_KEY =
  /^(?:api_?key|apikey|token|(?:access|refresh|auth|bearer|api|verify|webhook|app|client)_?token|.*secret.*|.*password.*|.*passcode.*|.*credential.*|private_?key)$/i;

/** Values that look like a key or token: provider prefixes, bearer strings, long opaque runs. */
const SECRET_VALUE =
  /\b(?:sk|pk|rk)[-_](?:live|test|or|proj|ant)?[-_]?[A-Za-z0-9_-]{12,}\b|\bBearer\s+[A-Za-z0-9._-]{12,}|\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/g;

/** Columns whose default is typed text, so could carry a person's details. */
const FREE_TEXT = new Set<string>([
  ListFieldType.TEXT,
  ListFieldType.LONG_TEXT,
  ListFieldType.PHONE,
  ListFieldType.EMAIL,
  ListFieldType.URL,
]);

function omit<T extends object, K extends keyof T>(
  value: T,
  keys: K[],
): Omit<T, K> {
  const out = { ...value };
  for (const k of keys) delete out[k];
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function stripText(text: string, ctx: StripContext = {}): string {
  let out = maskPersonalData(text, ctx.names ?? []);
  out = maskIds(out, { phones: 'mask' });
  out = out.replace(SECRET_VALUE, '[secret]');
  const name = ctx.botName?.trim();
  if (name && name.length >= 2) {
    out = out.replace(new RegExp(escape(name), 'gi'), '{name}');
  }
  return out;
}

function walk(value: unknown, ctx: StripContext): unknown {
  if (typeof value === 'string') return stripText(value, ctx);
  if (Array.isArray(value)) return value.map((v) => walk(v, ctx));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      if (SECRET_KEY.test(key)) continue;
      out[key] = walk(inner, ctx);
    }
    return out;
  }
  return value;
}

/** Removes by known path only, so a list rule's status names ("from", "staff"…) are never touched. */
function stripBody(body: ShelfPartBody, ctx: StripContext): ShelfPartBody {
  const cleaned = walk(body, ctx) as ShelfPartBody;
  switch (cleaned.kind) {
    case 'list':
      cleaned.lists = cleaned.lists.map((list) => {
        const settings = list.settings ? { ...list.settings } : undefined;
        if (settings) delete settings.from; // provenance
        return {
          ...list,
          ...(settings ? { settings } : {}),
          // A typed-in default could be someone's data; a status's first value is structure.
          fields: list.fields.map(({ default: d, ...field }) =>
            FREE_TEXT.has(field.type) ? field : { ...field, default: d },
          ),
        };
      });
      cleaned.rules = (cleaned.rules ?? []).map(({ list, rule }) => ({
        list,
        rule: { key: rule.key, def: dropStaff(rule.def) },
      }));
      break;
    case 'rule':
      cleaned.rules = cleaned.rules.map((r) => ({
        key: r.key,
        def: dropStaff(r.def),
      }));
      break;
    case 'steps': {
      const { checkIn, ...script } = cleaned.script;
      cleaned.script = {
        ...script,
        // Keep whether it offers a check-in, never which number's WhatsApp template.
        ...(checkIn
          ? {
              checkIn: omit(checkIn, ['templateName', 'templateLanguage']),
            }
          : {}),
        signedOff: null,
      };
      break;
    }
    case 'exact_answers':
      cleaned.answers = cleaned.answers.map((a) => ({
        ...omit(a, ['origin']),
        on: true,
      }));
      break;
    case 'helper':
      break;
  }
  return cleaned;
}

/** A rule never carries a person: `tell_staff`'s staff setting goes (the validator refuses it). */
function dropStaff(def: SentenceDef): SentenceDef {
  return {
    ...def,
    then: def.then?.map((p) =>
      p.settings && 'staff' in p.settings
        ? {
            ...p,
            settings: Object.fromEntries(
              Object.entries(p.settings).filter(([k]) => k !== 'staff'),
            ),
          }
        : p,
    ),
  };
}

/** The part as the shelf stores it. */
export function stripPart(part: ShelfPart, ctx: StripContext = {}): ShelfPart {
  return {
    v: 1,
    title: stripText(part.title, ctx),
    description: stripText(part.description, ctx),
    languages: [...part.languages],
    body: stripBody(part.body, ctx),
    tests: part.tests.map((t) => walk(t, ctx) as ShelfPart['tests'][number]),
  };
}

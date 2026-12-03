/**
 * WA-G: Ally's (Meta-shaped) templates to and from Gupshup's own template API.
 *
 * Gupshup doesn't take Meta's template JSON: a template is created with form fields
 * (`elementName`, `content`, `example`…) and listed with its own id beside Meta's (`externalId`).
 * WA-B's service speaks Meta's shape (`toMetaCreate`, `fromMetaTemplate`), so the Gupshup provider
 * converts at its edge and the service stays the same. Pure, tested against recorded payloads.
 */
import {
  MetaTemplate,
  MetaTemplateComponent,
} from '../outbound/templates/meta-template';

/** A template as Gupshup's paginated list (`/template/list`) and create return it. */
export interface GupshupTemplate {
  id?: string;
  externalId?: string;
  elementName?: string;
  languageCode?: string;
  category?: string;
  status?: string;
  reason?: string;
  templateType?: string;
  data?: string;
  /** A JSON string: `{data, header, footer, buttons, sampleText, …}`. */
  containerMeta?: string;
  /** A JSON string: `{example}`. */
  meta?: string;
}

/** A Meta-shaped template, plus Gupshup's own id (kept for edits). */
export type GupshupListedTemplate = MetaTemplate & {
  provider_template_id?: string;
};

/** Gupshup's form for a new template. `vertical` is a free label Gupshup requires. */
const VERTICAL = 'ally';

function parseJson(text: string | undefined): Record<string, unknown> {
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function component(
  components: MetaTemplateComponent[],
  type: string,
): MetaTemplateComponent | undefined {
  return components.find((c) => String(c.type).toUpperCase() === type);
}

/** The body with each `{{n}}` replaced by its example: Gupshup wants one whole sample text. */
export function filledExample(body: string, examples: string[]): string {
  return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (whole, n: string) => {
    const value = examples[Number(n) - 1];
    return value === undefined ? whole : value;
  });
}

/**
 * The form fields for Gupshup's create (with name and language) or edit (without), from the
 * Meta-shaped components WA-B builds.
 */
export function toGupshupTemplateForm(input: {
  name?: string;
  language?: string;
  category: string;
  components: MetaTemplateComponent[];
}): Record<string, string> {
  const header = component(input.components, 'HEADER');
  const body = component(input.components, 'BODY');
  const footer = component(input.components, 'FOOTER');
  const buttons = (component(input.components, 'BUTTONS')?.buttons ?? [])
    .filter((b) => String(b.type).toUpperCase() === 'QUICK_REPLY')
    .map((b) => ({ type: 'QUICK_REPLY', text: String(b.text ?? '') }));
  const bodyText = String(body?.text ?? '');
  const examples = (body?.example?.body_text?.[0] ?? []).map(String);
  const form: Record<string, string> = {
    category: String(input.category).toUpperCase(),
    templateType: 'TEXT',
    vertical: VERTICAL,
    content: bodyText,
    example: filledExample(bodyText, examples),
    enableSample: 'true',
  };
  if (input.name) form.elementName = input.name;
  if (input.language) form.languageCode = input.language;
  if (header?.text) {
    form.header = header.text;
    form.exampleHeader = header.text;
  }
  if (footer?.text) form.footer = footer.text;
  if (buttons.length) form.buttons = JSON.stringify(buttons);
  return form;
}

/**
 * Recover the example for each `{{n}}` from Gupshup's whole sample text, where it lines up with
 * the body. Empty when it doesn't (the owner then sees no examples, as for an unmapped template).
 */
export function examplesFrom(body: string, sample: string): string[] {
  if (!/\{\{\s*\d+\s*\}\}/.test(body) || !sample) return [];
  const order: number[] = [];
  const pattern = body
    .split(/(\{\{\s*\d+\s*\}\})/)
    .map((part) => {
      const m = /^\{\{\s*(\d+)\s*\}\}$/.exec(part);
      if (m) {
        order.push(Number(m[1]));
        return '([\\s\\S]+?)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  const match = new RegExp(`^${pattern}$`).exec(sample);
  if (!match) return [];
  const out: string[] = [];
  order.forEach((n, i) => {
    out[n - 1] = match[i + 1];
  });
  return Array.from(out, (v) => v ?? '');
}

/** Gupshup's status words where they differ from Meta's ("FAILED" is a submission Meta refused). */
function metaStatus(status: string | undefined): string {
  const s = String(status ?? '').toUpperCase();
  return s === 'FAILED' ? 'REJECTED' : s;
}

/** A Gupshup template in Meta's list shape, with Gupshup's id kept beside Meta's. */
export function fromGupshupTemplate(
  row: GupshupTemplate,
): GupshupListedTemplate {
  const meta = parseJson(row.containerMeta);
  const bodyText = String(
    meta.data ?? String(row.data ?? '').split('\n')[0] ?? '',
  );
  const sample = String(meta.sampleText ?? parseJson(row.meta).example ?? '');
  const examples = examplesFrom(bodyText, sample);
  const components: MetaTemplateComponent[] = [];
  if (typeof meta.header === 'string' && meta.header.trim()) {
    components.push({ type: 'HEADER', format: 'TEXT', text: meta.header });
  }
  components.push({
    type: 'BODY',
    text: bodyText,
    ...(examples.length ? { example: { body_text: [examples] } } : {}),
  });
  if (typeof meta.footer === 'string' && meta.footer.trim()) {
    components.push({ type: 'FOOTER', text: meta.footer });
  }
  const buttons = Array.isArray(meta.buttons)
    ? (meta.buttons as { type?: string; text?: string }[])
        .filter((b) => String(b?.type ?? '').toUpperCase() === 'QUICK_REPLY')
        .map((b) => ({ type: 'QUICK_REPLY', text: String(b.text ?? '') }))
    : [];
  if (buttons.length) components.push({ type: 'BUTTONS', buttons });
  return {
    ...(row.externalId ? { id: String(row.externalId) } : {}),
    ...(row.id ? { provider_template_id: String(row.id) } : {}),
    name: row.elementName,
    language: row.languageCode,
    status: metaStatus(row.status),
    category: row.category,
    ...(row.reason ? { rejected_reason: row.reason } : {}),
    components,
  };
}

/**
 * WA-B §1: Ally's template shape to and from Meta's (`/{waba}/message_templates`, the
 * `message_template_status_update` webhook, and a `type: template` send). Pure, so it is tested
 * against recorded payloads.
 */
import {
  TemplateCategory,
  TemplateContent,
  TemplateStatus,
} from './template.types';
import { TEMPLATE_LIMITS, variableCount } from './template-limits';

/** A component as Meta lists and accepts it. */
export interface MetaTemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS' | string;
  format?: string;
  text?: string;
  example?: { body_text?: string[][]; header_text?: string[] };
  buttons?: { type: string; text?: string }[];
}

/** A template as `GET /{waba}/message_templates` returns it. */
export interface MetaTemplate {
  id?: string;
  name?: string;
  language?: string;
  status?: string;
  category?: string;
  rejected_reason?: string;
  components?: MetaTemplateComponent[];
}

/** The body of `POST /{waba}/message_templates` (and of an edit, without name and language). */
export interface MetaTemplateCreate {
  name: string;
  language: string;
  category: TemplateCategory;
  components: MetaTemplateComponent[];
}

export function toMetaComponents(
  content: TemplateContent,
): MetaTemplateComponent[] {
  const components: MetaTemplateComponent[] = [];
  if (content.header?.trim()) {
    components.push({
      type: 'HEADER',
      format: 'TEXT',
      text: content.header.trim(),
    });
  }
  const count = variableCount(content.body);
  components.push({
    type: 'BODY',
    text: content.body,
    ...(count
      ? {
          example: {
            body_text: [
              content.bodyExamples.slice(0, count).map((e) => e.trim()),
            ],
          },
        }
      : {}),
  });
  if (content.footer?.trim()) {
    components.push({ type: 'FOOTER', text: content.footer.trim() });
  }
  const buttons = (content.buttons ?? []).map((b) => b.trim()).filter(Boolean);
  if (buttons.length) {
    components.push({
      type: 'BUTTONS',
      buttons: buttons.map((text) => ({ type: 'QUICK_REPLY', text })),
    });
  }
  return components;
}

export function toMetaCreate(content: TemplateContent): MetaTemplateCreate {
  return {
    name: content.name,
    language: content.language,
    category: content.category,
    components: toMetaComponents(content),
  };
}

/** Meta's status words (list and webhook) as Ally's. Unknown words read as pending. */
export function statusFromMeta(status: string | undefined): TemplateStatus {
  switch (String(status ?? '').toUpperCase()) {
    case 'APPROVED':
    case 'REINSTATED':
    case 'UNPAUSED':
      return 'approved';
    case 'REJECTED':
      return 'rejected';
    case 'PAUSED':
    case 'FLAGGED':
      return 'paused';
    case 'DISABLED':
    case 'PENDING_DELETION':
    case 'DELETED':
    case 'ARCHIVED':
    case 'LIMIT_EXCEEDED':
      return 'disabled';
    default:
      return 'pending';
  }
}

/** Meta's "no reason" placeholder is dropped. */
export function rejectedReasonFrom(reason: string | undefined): string | null {
  const text = String(reason ?? '').trim();
  return text && text.toUpperCase() !== 'NONE' ? text.slice(0, 500) : null;
}

/** A listed template as Ally's content, status and reason. */
export function fromMetaTemplate(raw: MetaTemplate): {
  metaTemplateId: string | null;
  status: TemplateStatus;
  rejectedReason: string | null;
  content: TemplateContent;
} {
  const components = raw.components ?? [];
  const find = (type: string) =>
    components.find((c) => String(c.type).toUpperCase() === type);
  const header = find('HEADER');
  const body = find('BODY');
  const footer = find('FOOTER');
  const buttons = (find('BUTTONS')?.buttons ?? [])
    .filter((b) => String(b.type).toUpperCase() === 'QUICK_REPLY')
    .map((b) => String(b.text ?? ''));
  const category =
    String(raw.category ?? '').toUpperCase() === 'MARKETING'
      ? 'MARKETING'
      : 'UTILITY';
  return {
    metaTemplateId: raw.id ? String(raw.id) : null,
    status: statusFromMeta(raw.status),
    rejectedReason: rejectedReasonFrom(raw.rejected_reason),
    content: {
      name: String(raw.name ?? ''),
      language: String(raw.language ?? ''),
      category,
      ...(header?.text &&
      String(header.format ?? 'TEXT').toUpperCase() === 'TEXT'
        ? { header: header.text }
        : {}),
      body: String(body?.text ?? ''),
      bodyExamples: (body?.example?.body_text?.[0] ?? []).map(String),
      ...(footer?.text ? { footer: footer.text } : {}),
      ...(buttons.length ? { buttons } : {}),
    },
  };
}

/**
 * The `components` of a `type: template` send: the body's values in order, and a payload for each
 * quick-reply button (returned on a tap as `button.payload`).
 */
export function sendComponents(
  bodyParams: string[],
  buttonPayloads: string[] = [],
): Record<string, unknown>[] {
  const components: Record<string, unknown>[] = [];
  if (bodyParams.length) {
    components.push({
      type: 'body',
      parameters: bodyParams.map((text) => ({ type: 'text', text })),
    });
  }
  buttonPayloads.forEach((payload, index) => {
    if (!payload) return;
    components.push({
      type: 'button',
      sub_type: 'quick_reply',
      index: String(index),
      parameters: [
        {
          type: 'payload',
          payload: payload.slice(0, TEMPLATE_LIMITS.payloadMax),
        },
      ],
    });
  });
  return components;
}

/** One `message_template_status_update` change. */
export interface TemplateStatusUpdate {
  /** The business account the template belongs to (`entry[].id`). */
  wabaId: string | null;
  metaTemplateId: string | null;
  name: string | null;
  language: string | null;
  status: TemplateStatus;
  /** Meta's event word, kept as sent. */
  event: string;
  reason: string | null;
}

/** The template status changes in a webhook body; other fields are ignored. */
export function parseTemplateStatusUpdates(
  body: unknown,
): TemplateStatusUpdate[] {
  const payload = body as {
    entry?: {
      id?: string;
      changes?: {
        field?: string;
        value?: {
          event?: string;
          message_template_id?: string | number;
          message_template_name?: string;
          message_template_language?: string;
          reason?: string;
        };
      }[];
    }[];
  };
  const out: TemplateStatusUpdate[] = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      if (change?.field !== 'message_template_status_update') continue;
      const value = change.value ?? {};
      if (!value.event) continue;
      out.push({
        wabaId: entry.id ? String(entry.id) : null,
        metaTemplateId:
          value.message_template_id !== undefined
            ? String(value.message_template_id)
            : null,
        name: value.message_template_name ?? null,
        language: value.message_template_language ?? null,
        status: statusFromMeta(value.event),
        event: String(value.event),
        reason: rejectedReasonFrom(value.reason),
      });
    }
  }
  return out;
}

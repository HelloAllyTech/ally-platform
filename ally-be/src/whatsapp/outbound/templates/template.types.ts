/**
 * WA-B §1: a Meta message template as Ally keeps it.
 *
 * Not to be confused with `WaKeywordTemplate` (keyword auto-replies, `/v1/whatsapp/templates`) or
 * use-case templates (`chatbot/templates`). These are Meta's pre-approved messages, the only kind
 * WhatsApp lets a business send after the 24-hour window.
 */

export type TemplateCategory = 'UTILITY' | 'MARKETING';

/** Ally's status for a template, from Meta's. `draft` was never submitted. */
export type TemplateStatus =
  | 'draft'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'paused'
  | 'disabled';

/** What a template says. Only text headers, quick-reply buttons and body variables are supported. */
export interface TemplateContent {
  /** Lowercase letters, digits and underscores (Meta's rule). */
  name: string;
  /** Meta's language code: `en`, `en_US`, `hi`, … */
  language: string;
  category: TemplateCategory;
  /** A text header, at most 60 characters, without variables. */
  header?: string;
  /** The body, with `{{1}}`, `{{2}}`, … in order. */
  body: string;
  /** A sample value for each body variable, in order (Meta reviews with them). */
  bodyExamples: string[];
  /** A footer, at most 60 characters, without variables. */
  footer?: string;
  /** Quick-reply buttons, in order. */
  buttons?: string[];
}

/**
 * What a body variable is filled with at send time. Only facts Ally holds about the person, the
 * assistant and the entry the message is about.
 *
 * For a health assistant (a safety pack), only names, date, time and place may be mapped: a
 * reminder never says what the appointment is for.
 */
export type TemplateVariableSource =
  | 'person_name'
  | 'assistant_name'
  | 'organisation_name'
  | 'entry_date'
  | 'entry_time'
  | 'entry_place'
  | 'entry_title';

export const TEMPLATE_VARIABLE_SOURCES: readonly TemplateVariableSource[] = [
  'person_name',
  'assistant_name',
  'organisation_name',
  'entry_date',
  'entry_time',
  'entry_place',
  'entry_title',
];

/** The sources a health assistant's templates may use (time and place, never the reason). */
export const HEALTH_SAFE_VARIABLE_SOURCES: readonly TemplateVariableSource[] = [
  'person_name',
  'assistant_name',
  'organisation_name',
  'entry_date',
  'entry_time',
  'entry_place',
];

/**
 * A detail filled from a field on one of the assistant's lists: the booking's own field, or one on
 * the entry it relates to (a shift's place, an event's name). `fallback` fills it when that booking
 * has no value; without one, the message isn't sent (`variable_missing`). Never for a health
 * assistant.
 */
export interface TemplateFieldMapping {
  list: string;
  field: string;
  fallback?: TemplateVariableSource;
}

/** What fills one `{{n}}`: a fact Ally always holds, or a field on a list. */
export type TemplateVariableMapping =
  | TemplateVariableSource
  | TemplateFieldMapping;

export const isFieldMapping = (
  mapping: unknown,
): mapping is TemplateFieldMapping =>
  typeof mapping === 'object' && mapping !== null;

/** `{{n}}` → what fills it. Keys are the variable numbers as strings. */
export type TemplateVariableMap = Record<string, TemplateVariableMapping>;

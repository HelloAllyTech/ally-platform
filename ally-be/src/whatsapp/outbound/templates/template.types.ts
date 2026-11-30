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

export const TEMPLATE_STATUSES: readonly TemplateStatus[] = [
  'draft',
  'pending',
  'approved',
  'rejected',
  'paused',
  'disabled',
];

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

/** `{{n}}` → the fact it's filled with. Keys are the variable numbers as strings. */
export type TemplateVariableMap = Record<string, TemplateVariableSource>;

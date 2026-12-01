/**
 * WA-B §1: Meta's limits for message templates, checked before a template is submitted and before
 * one is sent, so a template Meta would refuse never leaves Ally.
 *
 * From Meta's template documentation (read 30 Nov 2026): names are lowercase letters, digits and
 * underscores, up to 512 characters; the body is up to 1,024 characters; a text header and a footer
 * up to 60 each; variables are `{{1}}`, `{{2}}`, … in order, each with a sample, and the body may
 * not start or end with one; up to 10 quick-reply buttons of up to 25 characters each.
 */
import {
  HEALTH_SAFE_VARIABLE_SOURCES,
  isFieldMapping,
  TEMPLATE_VARIABLE_SOURCES,
  TemplateContent,
  TemplateVariableMap,
  TemplateVariableSource,
} from './template.types';

/** A list's or a field's key, as the lists store them. */
const LIST_KEY = /^[a-z][a-z0-9_]{0,63}$/;

export const TEMPLATE_LIMITS = {
  nameMax: 512,
  bodyMax: 1024,
  headerMax: 60,
  footerMax: 60,
  buttonsMax: 10,
  buttonTextMax: 25,
  exampleMax: 200,
  /** One filled variable at send time. */
  paramMax: 1024,
  /** A quick-reply button's payload at send time. */
  payloadMax: 128,
} as const;

/** Why a template can't be submitted. Each has plain words in `wa-b-copy.ts`. */
export type TemplateProblem =
  | 'name_invalid'
  | 'name_too_long'
  | 'language_invalid'
  | 'body_empty'
  | 'body_too_long'
  | 'header_too_long'
  | 'header_has_variable'
  | 'footer_too_long'
  | 'footer_has_variable'
  | 'variables_out_of_order'
  | 'variable_at_edge'
  | 'example_missing'
  | 'example_too_long'
  | 'too_many_buttons'
  | 'button_empty'
  | 'button_too_long'
  | 'button_duplicate'
  | 'variable_unmapped'
  | 'variable_source_unknown'
  | 'variable_not_for_health'
  | 'variable_field_unknown';

const NAME = /^[a-z0-9_]+$/;
const LANGUAGE = /^[a-z]{2,3}(_[A-Z]{2})?$/;
const VARIABLE = /\{\{\s*(\d+)\s*\}\}/g;
const ANY_BRACES = /\{\{.*?\}\}/;

/** The variable numbers in a text, in the order they appear. */
export function variablesIn(text: string): number[] {
  return [...text.matchAll(VARIABLE)].map((m) => Number(m[1]));
}

/** How many distinct variables a body has (the highest number, when they're in order). */
export function variableCount(body: string): number {
  const found = variablesIn(body);
  return found.length ? Math.max(...found) : 0;
}

/**
 * Everything wrong with a template, in a stable order; empty when Meta's limits are met.
 *
 * `variableMap` is checked when given: each variable mapped to a known source, and, for a health
 * assistant (`health: true`), only to names, date, time or place. With `requireMapped`, every
 * variable must be mapped (a send needs that; saving a template doesn't).
 */
export function templateProblems(
  content: TemplateContent,
  options: {
    variableMap?: TemplateVariableMap;
    health?: boolean;
    /** Every variable must be mapped (checked before a send; a template can be saved unmapped). */
    requireMapped?: boolean;
  } = {},
): TemplateProblem[] {
  const problems: TemplateProblem[] = [];
  const name = content.name ?? '';
  if (!NAME.test(name)) problems.push('name_invalid');
  if (name.length > TEMPLATE_LIMITS.nameMax) problems.push('name_too_long');
  if (!LANGUAGE.test(content.language ?? '')) problems.push('language_invalid');

  const body = content.body ?? '';
  if (!body.trim()) problems.push('body_empty');
  if (body.length > TEMPLATE_LIMITS.bodyMax) problems.push('body_too_long');

  if (content.header !== undefined && content.header !== '') {
    if (content.header.length > TEMPLATE_LIMITS.headerMax)
      problems.push('header_too_long');
    if (ANY_BRACES.test(content.header)) problems.push('header_has_variable');
  }
  if (content.footer !== undefined && content.footer !== '') {
    if (content.footer.length > TEMPLATE_LIMITS.footerMax)
      problems.push('footer_too_long');
    if (ANY_BRACES.test(content.footer)) problems.push('footer_has_variable');
  }

  // Variables: {{1}} first, then each new one the next number; a repeat of an earlier one is fine.
  const found = variablesIn(body);
  let highest = 0;
  let ordered = true;
  for (const n of found) {
    if (n > highest + 1) ordered = false;
    highest = Math.max(highest, n);
  }
  if (found.length && (!ordered || Math.min(...found) < 1))
    problems.push('variables_out_of_order');
  const trimmed = body.trim();
  if (/^\{\{\s*\d+\s*\}\}/.test(trimmed) || /\{\{\s*\d+\s*\}\}$/.test(trimmed))
    problems.push('variable_at_edge');
  const examples = content.bodyExamples ?? [];
  if (
    examples.length < highest ||
    examples.slice(0, highest).some((e) => !e?.trim())
  )
    problems.push('example_missing');
  if (examples.some((e) => (e ?? '').length > TEMPLATE_LIMITS.exampleMax))
    problems.push('example_too_long');

  const buttons = content.buttons ?? [];
  if (buttons.length > TEMPLATE_LIMITS.buttonsMax)
    problems.push('too_many_buttons');
  if (buttons.some((b) => !b?.trim())) problems.push('button_empty');
  if (buttons.some((b) => (b ?? '').length > TEMPLATE_LIMITS.buttonTextMax))
    problems.push('button_too_long');
  if (
    new Set(buttons.map((b) => b.trim().toLowerCase())).size !== buttons.length
  )
    problems.push('button_duplicate');

  const map = options.variableMap;
  if (map) {
    for (let n = 1; options.requireMapped && n <= highest; n++) {
      if (!map[String(n)]) {
        problems.push('variable_unmapped');
        break;
      }
    }
    const mappings = Object.values(map);
    const known = (s: unknown) =>
      TEMPLATE_VARIABLE_SOURCES.includes(s as TemplateVariableSource);
    if (
      mappings.some((m) =>
        isFieldMapping(m)
          ? !LIST_KEY.test(String(m.list)) ||
            !LIST_KEY.test(String(m.field)) ||
            (m.fallback !== undefined && !known(m.fallback))
          : !known(m),
      )
    )
      problems.push('variable_source_unknown');
    // A health assistant's details are names, date, time and place only: never a list's field.
    if (
      options.health &&
      mappings.some(
        (m) => isFieldMapping(m) || !HEALTH_SAFE_VARIABLE_SOURCES.includes(m),
      )
    )
      problems.push('variable_not_for_health');
  }
  return problems;
}

/**
 * One variable's value as Meta accepts it at send time: no line breaks or tabs, no run of more
 * than four spaces, within the length limit. Null when nothing is left (Meta refuses an empty one).
 */
export function templateParam(value: string | null | undefined): string | null {
  const clean = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, TEMPLATE_LIMITS.paramMax);
  return clean || null;
}

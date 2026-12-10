import {
  leverEntry,
  leverForField,
  ownFields,
} from '../levers/lever-catalogue';
import type { LeverKey } from '../levers/lever.types';
import {
  BuilderFeatures,
  FIELD_GUIDE,
  FieldGuide,
  TOPIC_GUIDE,
} from './capability-guide';

/** What a card's Why? link opens: the reviewed explainer for one setting or topic. */
export interface ExplainView {
  title: string;
  /** What it does. */
  about: string;
  /** When to change it, and when to leave it. */
  when?: string;
  example?: string;
}

const enabled = (
  needs: keyof BuilderFeatures | undefined,
  features: BuilderFeatures,
): boolean => !needs || Boolean(features[needs]);

const fromField = (
  name: string,
  title: string,
  features: BuilderFeatures,
): ExplainView | null => {
  const guide: FieldGuide | undefined = FIELD_GUIDE[name];
  if (!guide || !enabled(guide.needs, features)) return null;
  return {
    title,
    about: guide.about,
    when: guide.when,
    ...(guide.example ? { example: guide.example } : {}),
  };
};

/**
 * Good Bots phase 3: the "How bots work" explainer behind a card's Why? link. It reads only the
 * reviewed guide in code (`capability-guide.ts`), never a model, so it costs nothing and says the
 * same thing every time. A card names a registry field (a change card), a lever (a Heads-up) or a
 * topic. Null when there is nothing reviewed to show.
 */
export function explainFor(
  input: { field?: string; lever?: string; topic?: string },
  features: BuilderFeatures,
): ExplainView | null {
  if (input.topic) {
    const topic = TOPIC_GUIDE[input.topic];
    if (topic && enabled(topic.needs, features)) {
      return { title: topic.title, about: topic.text };
    }
  }
  if (input.field) {
    const lever = leverForField(input.field);
    const view = fromField(input.field, lever?.label ?? input.field, features);
    if (view) return view;
    if (lever) {
      for (const field of ownFields(lever)) {
        const found = fromField(field, lever.label, features);
        if (found) return found;
      }
    }
  }
  if (input.lever) {
    const entry = leverEntry(input.lever as LeverKey);
    if (entry) {
      for (const field of ownFields(entry)) {
        const found = fromField(field, entry.label, features);
        if (found) return found;
      }
    }
  }
  return null;
}

/**
 * Good Bots phase 3 (plan: "teaches only when asked"): how the copilot teaches. In code, so a
 * dashboard edit to the prompt can't drop it. Practice first, theory on demand [LD-0022]; a
 * question offers two to four clear choices [FP-1023].
 */
export const TEACHING_GUIDE = [
  'Teaching (only when asked):',
  '- Every question you ask gives a one-line rationale: why you ask it now. Offer two to four options and mark the one you recommend.',
  '- Every change card carries a one-line reason. The screen adds a Why? link to the reviewed explainer, so never paste explainers into replies unasked.',
  '- When the builder writes "Help me decide:" followed by your question, set out each option in one plain line (what it does for the people the bot serves, and the cost or risk), say which you recommend and why in one line, then ask the same question again with ask_author so they can choose.',
  '- When the builder writes "Use your recommendations", take the option you marked recommended on each open question and carry on.',
].join('\n');

/** Learn mode, switched on by the builder: explain as you go, briefly. */
export const LEARN_MODE_GUIDE =
  'Learn mode is on: the builder wants to understand how good bots work while they build. With ' +
  'each card or question, add one or two plain lines on how the setting works and why it ' +
  'matters for the people the bot serves (explain_builder has the reviewed words). Keep the rest ' +
  'of the voice rules: short, no lists of everything at once.';

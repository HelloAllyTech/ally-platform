import type { AgentToolDefinition } from 'src/llm-agent/type/agent-llm.type';
import { CHECKS, THENS, WHENS } from 'src/chatbot/sentences/registry';
import { SAFETY_CHECKS } from 'src/shelf/validate-part';
import { OWNER_REASON } from '../config/owner-reason';

/**
 * MESH5 §2b: the part designer, one Copilot tool. The Copilot asks what it needs (one question at
 * a time), then drafts the part in the TE1 document's fixed form; code judges it (`judgeDesign`),
 * and only a part that passes becomes a change card. Approve adds it through the shelf's own path,
 * so on a live bot it waits for Publish and Try it and the before/after test see it first. Offered
 * only while `MESH_DESIGNER_ENABLED` (with the shelf and the Copilot's model tools) is on.
 */

/**
 * A rule's `def`, for the model: the sentence registry's own ids, without the ones a part may never
 * carry (reading the person's distress, a protective step or check, anything that sends). Built from
 * the registry so a new sentence reaches the designer without a second list (MESH5 browser check:
 * with only "{ key, def }" the Copilot wrote def as prose and every designed rule was refused).
 */
const choice = (e: { id: string; sentence: string; needs: string[] }) =>
  `${e.id} ("${e.sentence}"${e.needs.length ? `; settings: ${e.needs.join(', ')}` : ''})`;
export const PART_RULE_FORM =
  'def: { when: { id, settings? }, then: [{ id, settings? }] }, or { when, check: { id } } for a ' +
  'reply check. Ids are fixed: when: ' +
  WHENS.filter((w) => !w.readsUpset)
    .map(choice)
    .join('; ') +
  '. then: ' +
  THENS.filter((t) => !t.protective && t.safety !== 'sends')
    .map(choice)
    .join('; ') +
  '. check: ' +
  CHECKS.filter((c) => !SAFETY_CHECKS.has(c.id))
    .map(choice)
    .join('; ') +
  '. Settings go in settings by those names (list and column are keys from this part). In a ' +
  'list part each rule names its list: rules: [{ list: <list key>, rule: { key, def } }]. A ' +
  'list’s own limits (capacity, one per person, unique) are not rules: they go on the list as ' +
  'lists[].rules: [{ kind, config }].';

// COPY: tool descriptions are for the model, not the builder (TEXTS-MESH5 §4 notes)
export const DESIGN_PART: AgentToolDefinition = {
  name: 'design_part',
  description:
    'Make a new part for this good bot when they ask for one ("make me a part that…", "not on ' +
    'the shelf"). Ask what you need first, one question at a time; then call this once with the ' +
    'whole part. Only these kinds: a list (fields, and rules such as capacity or one per person), ' +
    'steps (a session), a when → then rule, or exact answers. Never a safety rule, the reply to ' +
    'someone at risk, anything that sends a message or alerts someone, or anything that calls ' +
    'another website or service: for those the tool shows a fixed line, which you do not repeat. ' +
    'Write it in the good bot’s languages; in Hindi and Hinglish keep every line gender-neutral. ' +
    'The person sees a change card with what it adds; it is tested on past chats and against the ' +
    'crisis checks before they publish. Never say it is live.',
  input_schema: {
    type: 'object',
    properties: {
      kind: {
        type: 'string',
        enum: ['list', 'steps', 'rule', 'exact_answers'],
      },
      title: {
        type: 'string',
        description: 'A short name, at most 80 letters.',
      },
      description: {
        type: 'string',
        description:
          'One plain sentence on what it does for the people who chat.',
      },
      body: {
        type: 'object',
        description:
          'The part itself, in the shelf’s fixed form. list: { lists: [{ key, name, fields: ' +
          '[{ key, label, type, options? }] }], rules?: [{ list, rule: { key, def } }] }; a ' +
          'select column’s options are { values: ["Weekday", "Weekend"] }. steps: { script }. ' +
          'rule: { rules: [{ key, def }] }. exact_answers: { answers: [{ id, question, wordings, ' +
          'answers: { <language>: text } }] }. A rule’s ' +
          PART_RULE_FORM,
      },
      reason: OWNER_REASON,
    },
    required: ['kind', 'title', 'body'],
  },
};

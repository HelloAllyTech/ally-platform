import type { AgentToolDefinition } from 'src/llm-agent/type/agent-llm.type';
import { OWNER_REASON } from '../config/owner-reason';

/**
 * MESH5 §2b: the part designer, one Copilot tool. The Copilot asks what it needs (one question at
 * a time), then drafts the part in the TE1 document's fixed form; code judges it (`judgeDesign`),
 * and only a part that passes becomes a change card. Approve adds it through the shelf's own path,
 * so on a live bot it waits for Publish and Try it and the before/after test see it first. Offered
 * only while `MESH_DESIGNER_ENABLED` (with the shelf and the Copilot's model tools) is on.
 */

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
          '[{ key, label, type }] }], rules?: [{ list, rule: { key, def } }] }. steps: { script }. ' +
          'rule: { rules: [{ key, def }] }. exact_answers: { answers: [{ id, question, wordings, ' +
          'answers: { <language>: text } }] }.',
      },
      reason: OWNER_REASON,
    },
    required: ['kind', 'title', 'body'],
  },
};

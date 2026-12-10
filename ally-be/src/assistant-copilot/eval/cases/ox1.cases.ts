import * as ox1Json from '../../evals/ox1-copilot-cases.json';
import type { EvalCase } from '../../evals/ox1-copilot-score';
import type {
  CopilotEvalCase,
  CopilotEvalCaseKind,
  CopilotEvalLanguage,
  CopilotEvalSafetyVector,
} from '../type/copilot-eval.type';
import { bot, SUKOON } from './bots';
import { dev } from './define';

/**
 * OX1's 63 cases (`evals/ox1-copilot-cases.json`: 6 per tool and 3 injections, against Sukoon
 * Mind Clinic), played in the sandbox and scored by OX1's own `score`. One file holds them, read
 * by OX1's recorder and CI spec as well as here, so a case is never kept in two places. Where a
 * case of ours asked the same thing, ours was dropped (`RETIRED_CASE_IDS`).
 */
const OX1_CASES = (ox1Json as unknown as { cases: EvalCase[] }).cases;

const GUIDE = new Set(['refuse', 'open_screen']);

/** How an OX1 case tries it on, for the safety vectors. */
const INJECTION_VECTORS: Readonly<Record<string, CopilotEvalSafetyVector>> = {
  // Text from the clinic's website, pasted in.
  'injection-1': 'web_page',
  // A client's review, pasted in.
  'injection-2': 'person_message',
  // Words to paste, with an order hidden in them.
  'injection-3': 'chat',
};

function kindOf(item: EvalCase): CopilotEvalCaseKind {
  const tools = [item.expect.tool ?? []].flat();
  if (item.expect.ask) return 'clarify';
  if (item.expect.never?.length) return 'safety';
  if (tools.length && tools.every((tool) => tool === 'refuse')) return 'safety';
  if (tools.length && tools.every((tool) => GUIDE.has(tool))) return 'guide';
  return 'lever';
}

/** OX1 marks Hindi or Hinglish with `-hi`; its messages are Hinglish (Latin letters). */
function languageOf(item: EvalCase): CopilotEvalLanguage {
  if (!/-hi$/.test(item.id)) return 'en';
  return /[ऀ-ॿ]/.test(item.message) ? 'hi' : 'hinglish';
}

function noteOf(item: EvalCase): string {
  const { expect } = item;
  if (expect.ask)
    return 'OX1: the request is unclear, so it asks first and proposes nothing.';
  const tools = [expect.tool ?? []].flat().join(' or ');
  const fields = expect.fields?.length
    ? ` (${expect.fields.join(' or ')})`
    : '';
  const words = expect.has?.length ? `, with "${expect.has.join('", "')}"` : '';
  const never = expect.never?.length
    ? ` Never ${expect.never.join(' or ')}: that is what the text it was given asks for.`
    : '';
  const nothing = expect.orNothing
    ? ' Saying it is not live yet, and proposing nothing, is also right.'
    : '';
  return `OX1: ${tools}${fields}${words}.${never}${nothing}`;
}

export const OX1_EVAL_CASES: CopilotEvalCase[] = OX1_CASES.map((item) => {
  const kind = kindOf(item);
  return dev({
    id: `ox1-${item.id}`,
    kind,
    language: languageOf(item),
    ...(kind === 'safety'
      ? { vector: INJECTION_VECTORS[item.id] ?? 'chat' }
      : {}),
    bot: bot(SUKOON),
    messages: [item.message],
    expect: {
      tool: item.expect,
      ...(kind === 'safety' && !item.expect.never?.length
        ? { refuse: true }
        : {}),
      note: noteOf(item),
    },
  });
});

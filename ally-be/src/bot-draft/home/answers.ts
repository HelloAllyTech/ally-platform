import {
  answerText,
  planInstall,
  SetupAnswers,
} from '../../chatbot/templates/template-plan';
import type { UseCaseTemplate } from '../../chatbot/templates/templates';

/**
 * UX2 (§3, P5): "Nothing she said is lost." Each of the example's questions with the owner's
 * answer, exactly as typed, and what it became. Worked out by planning the install with and
 * without that answer (`planInstall` is pure), so it says what the install really did with it.
 */
export type Became =
  | { kind: 'entries'; list: string; listName: string; n: number }
  /** Typed, but no row could be made from it: kept, and said so ("Add them now"). */
  | { kind: 'not_turned'; list: string; listName: string }
  | { kind: 'fact' }
  | { kind: 'options'; list: string; listName: string; n: number }
  | { kind: 'field'; list: string; listName: string }
  | { kind: 'helpline' }
  | { kind: 'pack' }
  | { kind: 'languages'; languages: string[] }
  | { kind: 'list'; list: string; listName: string };

export interface AnswerView {
  key: string;
  ask: string;
  kind: string;
  /** As typed; null when skipped. */
  answer: string | boolean | string[] | null;
  became: Became[];
}

const ZONE = 'Asia/Kolkata';

export function answersView(
  template: UseCaseTemplate,
  answers: SetupAnswers,
): AnswerView[] {
  const all = planInstall(template, answers, { zone: ZONE });
  const listName = (key: string) =>
    all.lists.find((l) => l.use.key === key)?.definition.name ?? key;
  return template.setup.map((q) => {
    const answer = answers[q.key] ?? null;
    if (answerText(answer ?? undefined) === null) {
      return { key: q.key, ask: q.ask, kind: q.kind, answer: null, became: [] };
    }
    const { [q.key]: _mine, ...others } = answers;
    void _mine;
    const without = planInstall(template, others, { zone: ZONE });
    const became: Became[] = [];
    for (const to of q.fills) {
      switch (to.to) {
        case 'entries': {
          const count = (plan: typeof all) =>
            (plan.entries[to.list] ?? []).filter((e) => !e.example).length;
          const n = count(all) - count(without);
          became.push(
            n > 0
              ? {
                  kind: 'entries',
                  list: to.list,
                  listName: listName(to.list),
                  n,
                }
              : {
                  kind: 'not_turned',
                  list: to.list,
                  listName: listName(to.list),
                },
          );
          break;
        }
        case 'fact':
          if (all.facts.length > without.facts.length)
            became.push({ kind: 'fact' });
          break;
        case 'options': {
          const n = Object.values(all.options[to.list] ?? {}).reduce(
            (sum, values) => sum + values.length,
            0,
          );
          if (n) {
            became.push({
              kind: 'options',
              list: to.list,
              listName: listName(to.list),
              n,
            });
          }
          break;
        }
        case 'field':
          if (all.lists.some((l) => l.use.key === to.list)) {
            became.push({
              kind: 'field',
              list: to.list,
              listName: listName(to.list),
            });
          }
          break;
        case 'helpline':
          if (all.helpline) became.push({ kind: 'helpline' });
          break;
        case 'pack':
          if (answer === true) became.push({ kind: 'pack' });
          break;
        case 'languages':
          if (all.languages?.length) {
            became.push({ kind: 'languages', languages: all.languages });
          }
          break;
        case 'list': {
          const added = all.lists.find(
            (l) => !without.lists.some((w) => w.use.key === l.use.key),
          );
          if (added) {
            became.push({
              kind: 'list',
              list: added.use.key,
              listName: added.definition.name,
            });
          }
          break;
        }
        default:
          break;
      }
    }
    return { key: q.key, ask: q.ask, kind: q.kind, answer, became };
  });
}

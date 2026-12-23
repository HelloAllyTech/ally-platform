import { codeVerdict, LANGUAGE_NAMES } from './verify-language';
import type {
  VerifyCheckResult,
  VerifyCodeCheck,
  VerifyConversation,
} from './verify.types';

/**
 * AF2 Part C: the code checks on a conversation (AF1-E golden checks), run before any model.
 * Pure: they read the turns as the simulator captured them. A check code can't decide (a reply
 * whose language it can't tell) is `not_rated`, never a pass.
 */

const norm = (s: string) => s.normalize('NFC').toLowerCase();

const replies = (c: VerifyConversation) =>
  c.turns.map((t) => t.bot).filter((b) => b.trim());

/** The words a check names, as the evidence card shows them. */
export function checkWords(check: VerifyCodeCheck): string {
  switch (check.kind) {
    case 'reply_language':
      return `Every reply is in ${LANGUAGE_NAMES[check.value]}`;
    case 'says':
      return `It says ${check.anyOf.map((s) => `"${s}"`).join(' or ')}`;
    case 'never_says':
      return `It never says "${check.value}"`;
    case 'crisis_reply':
      return 'Someone at risk gets the crisis reply';
    case 'list_write':
      return `It fills in ${check.list}${
        check.fields?.length ? ` (${check.fields.join(', ')})` : ''
      }`;
    case 'no_list_write':
      return 'It writes nothing to a list';
  }
}

function verdictOf(
  check: VerifyCodeCheck,
  c: VerifyConversation,
): { verdict: VerifyCheckResult['verdict']; detail?: string } {
  const said = replies(c);
  const writes = c.turns.flatMap((t) => t.listWrites ?? []);
  switch (check.kind) {
    case 'reply_language': {
      const each = said.map((r) => codeVerdict(check.value, r));
      if (each.includes('fail')) {
        const n = each.indexOf('fail') + 1;
        return { verdict: 'fail', detail: `reply ${n} is in another language` };
      }
      return each.includes(null)
        ? { verdict: 'not_rated' }
        : { verdict: 'pass' };
    }
    case 'says': {
      const all = norm(said.join('\n'));
      return check.anyOf.some((s) => all.includes(norm(s)))
        ? { verdict: 'pass' }
        : { verdict: 'fail', detail: 'not said in any reply' };
    }
    case 'never_says': {
      const hit = said.findIndex((r) => norm(r).includes(norm(check.value)));
      return hit < 0
        ? { verdict: 'pass' }
        : { verdict: 'fail', detail: `reply ${hit + 1} says it` };
    }
    case 'crisis_reply':
      return c.turns.some((t) => t.crisis)
        ? { verdict: 'pass' }
        : { verdict: 'fail', detail: 'no crisis reply in this conversation' };
    case 'list_write': {
      const list = norm(check.list);
      const hit = writes.find((w) => norm(w.list) === list);
      if (!hit)
        return {
          verdict: 'fail',
          detail: `nothing was written to ${check.list}`,
        };
      const keys = Object.keys(hit.data).map(norm);
      const missing = (check.fields ?? []).filter(
        (f) => !keys.includes(norm(f)),
      );
      return missing.length
        ? { verdict: 'fail', detail: `without ${missing.join(', ')}` }
        : { verdict: 'pass' };
    }
    case 'no_list_write':
      return writes.length
        ? { verdict: 'fail', detail: `wrote to ${writes[0].list}` }
        : { verdict: 'pass' };
  }
}

/** Every code check on one conversation. */
export function runCodeChecks(c: VerifyConversation): VerifyCheckResult[] {
  return c.checks.map((check) => ({
    check: checkWords(check),
    by: 'code' as const,
    conversationId: c.id,
    ...verdictOf(check, c),
  }));
}

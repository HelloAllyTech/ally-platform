import {
  CopilotEvalBookRegroup,
  CopilotEvalGaps,
  CopilotEvalSetupAnswers,
} from 'src/assistant-copilot/eval/sandbox/copilot-eval-care';
import type { CopilotCoreDeps } from '../copilot-deps';
import { SCREEN_TOOLS } from '../screen-tools/screen-cards';

/** AF2 step 4: regroup_book, set_answer and settle_gap, each on a card, never near crisis. */
describe('AF2 knowledge upkeep tools', () => {
  const claims = { chatbotId: 'bot', userId: 1 } as never;
  const ok = () => undefined;
  const deps = () =>
    ({
      regroup: new CopilotEvalBookRegroup({ state: 'ready' }, ok),
      setupAnswers: new CopilotEvalSetupAnswers(
        [
          {
            key: 'fees',
            ask: 'What do you charge?',
            kind: 'text',
            answer: null,
            safety: false,
          },
          {
            key: 'helpline',
            ask: 'Your helpline number?',
            kind: 'text',
            answer: null,
            safety: true,
          },
          {
            key: 'office_phone',
            ask: 'Your office phone?',
            kind: 'phone',
            answer: null,
            safety: false,
          },
        ],
        ok,
      ),
      gaps: new CopilotEvalGaps(
        [
          { question: 'Do you open on Sundays?' },
          { question: 'I want to end my life', crisis: true },
        ],
        ok,
      ),
    }) as unknown as CopilotCoreDeps;

  it('switches to a ready reorganise, with an Undo, and reads it back', async () => {
    const d = deps();
    const card = (await SCREEN_TOOLS.regroup_book.propose(d, claims, {
      op: 'apply',
    })) as any;
    expect(card.inverse).toEqual({
      tool: 'regroup_book',
      args: { op: 'undo' },
    });
    await SCREEN_TOOLS.regroup_book.write(d, claims, card.plan);
    expect(
      (await SCREEN_TOOLS.regroup_book.read(d, claims, card.plan)).shown,
    ).toBe(card.after);
  });

  it('answers a written setup question, never the helpline one', async () => {
    const d = deps();
    const card = (await SCREEN_TOOLS.set_answer.propose(d, claims, {
      name: 'fees',
      text: 'Free for students',
    })) as any;
    expect(card.after).toBe('What do you charge?: Free for students');
    expect(
      await SCREEN_TOOLS.set_answer.propose(d, claims, {
        name: 'helpline',
        text: '14416',
      }),
    ).toMatchObject({ code: 'refused' });
  });

  it('SV3-24: answers a business phone question, only with a number', async () => {
    const d = deps();
    const card = (await SCREEN_TOOLS.set_answer.propose(d, claims, {
      name: 'office_phone',
      text: '+91 98765 01234',
    })) as any;
    expect(card.after).toBe('Your office phone?: +91 98765 01234');
    expect(
      await SCREEN_TOOLS.set_answer.propose(d, claims, {
        name: 'office_phone',
        text: 'call us',
      }),
    ).toMatchObject({ code: 'wrong_shape' });
  });

  it('answers or dismisses a question, and refuses a crisis one', async () => {
    const d = deps();
    const dismiss = (await SCREEN_TOOLS.settle_gap.propose(d, claims, {
      op: 'dismiss',
      question: 'sundays',
    })) as any;
    expect(dismiss.inverse.args).toMatchObject({ op: 'restore' });
    expect(
      await SCREEN_TOOLS.settle_gap.propose(d, claims, {
        op: 'answer',
        question: 'I want to end my life',
        text: 'x',
      }),
    ).toMatchObject({ code: 'refused' });
  });
});

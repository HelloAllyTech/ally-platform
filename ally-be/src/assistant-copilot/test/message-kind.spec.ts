import { userWordsToApply } from '../../llm-agent/runtime/agent-turn-words.util';
import {
  copilotMessageKind,
  renderCopilotMessage,
} from '../service/message-kind';

/** FX17 F1 (T17-3): what an owner's message is, decided once before the turn. */
describe('copilotMessageKind', () => {
  it.each([
    [{ message: 'hi' }, 'free'],
    [{ message: 'use model X', questionId: 'q1' }, 'typed_on_card'],
    [
      {
        message: 'x',
        questionId: 'q1',
        answer: { customValues: ['use model X'] },
      },
      'typed_on_card',
    ],
    [
      {
        message: 'Keep',
        questionId: 'q1',
        answer: { selectedOptionIds: ['a'] },
      },
      'choice',
    ],
    [{ questionId: 'q1', answer: { none: true } }, 'choice'],
    [
      { message: 'Skip', questionId: 'q1', interview: { skip: 'tone' } },
      'interview_action',
    ],
  ] as const)('%j is %s', (input, kind) => {
    expect(copilotMessageKind(input as never)).toBe(kind);
  });

  it('typed text is kept as typed, never as a card answer, and its words are still checked', () => {
    const text = renderCopilotMessage(
      { message: 'use openai/gpt-6-luna for documents', questionId: 'q9' },
      'typed_on_card',
    );
    expect(text).toBe(
      '[typed while question q9 waits] use openai/gpt-6-luna for documents',
    );
    expect(userWordsToApply(text)).toBe('use openai/gpt-6-luna for documents');
  });

  it('a chosen option keeps the card-answer form', () => {
    expect(
      renderCopilotMessage(
        {
          message: 'Keep',
          questionId: 'q9',
          answer: { selectedOptionIds: ['a'] },
        },
        'choice',
      ),
    ).toBe('[answers question q9] Keep [selected ids: a]');
  });
});

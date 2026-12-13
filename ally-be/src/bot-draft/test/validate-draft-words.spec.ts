import {
  BotDraftService,
  DraftPatchRefused,
} from '../service/bot-draft.service';
import { visibleLeak } from '../../assistant-copilot/util/owner-leak';

/** RX1 C1: a refused draft says why in plain words; the validator's own text stays on the server. */
const refusal = (patch: Record<string, unknown>): string => {
  const draft = { ...BotDraftService.defaultDraft('x'), ...patch } as never;
  try {
    BotDraftService.validateDraft(draft);
  } catch (error) {
    expect(error).toBeInstanceOf(DraftPatchRefused);
    return String(
      ((error as DraftPatchRefused).getResponse() as { message: string })
        .message,
    );
  }
  throw new Error('not refused');
};

describe('validateDraft words (RX1 C1)', () => {
  it('a language code it cannot use reads as plain words', () => {
    const message = refusal({ languages: ['en', 'hinglish'] });
    expect(visibleLeak(message)).toBeNull();
    expect(message).toBe(
      'Choose languages it knows, such as English, Hindi or Hinglish.',
    );
  });

  it('any other refused value names the setting, not the rule', () => {
    const message = refusal({ instructions: 'x'.repeat(5000) });
    expect(visibleLeak(message)).toBeNull();
    expect(message).toBe('“Instructions” is too long.');
  });
});

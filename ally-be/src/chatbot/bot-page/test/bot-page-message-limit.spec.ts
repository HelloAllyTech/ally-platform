import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { BotPageMessageDto } from '../../dto/bot-page.dto';

/**
 * TE1 findings (#17): one limit for a chat page message, the page's own (`maxMessageChars`, which
 * the page's box shows and holds, checked in `admit` with BOT_PAGE_MESSAGE_TOO_LONG and the max).
 * The body no longer carries a second, higher cap that refused the same message another way.
 */
describe('BotPageMessageDto (TE1 findings #17)', () => {
  const errorsFor = (message: unknown) =>
    validateSync(plainToInstance(BotPageMessageDto, { message }));

  it.each([1500, 2500])(
    'leaves a %i-character message to the page limit',
    (n) => {
      expect(errorsFor('x'.repeat(n))).toEqual([]);
    },
  );

  it('still refuses an empty message or one that is not text', () => {
    expect(errorsFor('')).not.toEqual([]);
    expect(errorsFor(42)).not.toEqual([]);
  });
});

/**
 * FX20 TR-11: the Copilot put a $0.03 "Limit per conversation" on a card; Confirm then failed with
 * "Set a limit of at least $0.05". The card now refuses what Confirm would, with the same words.
 */
import { configField } from '../config/config-fields';
import { parseValue } from '../service/config-registry.service';
import { capRefusal, MIN_CAP_USD } from '../../billing/service/wallet.service';

describe('FX20 TR-11: a limit card follows the limit’s own rule', () => {
  it.each(['conversationCap', 'botMonthlyCap'])(
    '%s below the floor is refused on the card, in Confirm’s words',
    (name) => {
      const field = configField(name)!;
      expect(() => parseValue(field, 0.03)).toThrow(capRefusal(0.03)!);
      expect(() => parseValue(field, '$0.03')).toThrow(/at least \$0\.05/);
    },
  );

  it('a limit at the floor, or cleared, makes a card', () => {
    const field = configField('conversationCap')!;
    expect(parseValue(field, MIN_CAP_USD)).toBe(MIN_CAP_USD);
    expect(parseValue(field, null)).toBeNull();
  });
});

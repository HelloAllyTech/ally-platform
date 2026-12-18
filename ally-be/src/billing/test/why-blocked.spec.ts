import { HttpException, HttpStatus } from '@nestjs/common';
import {
  gateRefusal,
  ZERO_CREDITS_MESSAGE,
} from 'src/assistant-copilot/service/assistant-copilot-orchestrator.service';
import {
  OWNER_CREDITS_TEXT,
  OWNER_CREDITS_TEXTS,
  ownerCreditsText,
} from 'src/chatbot/engine/blocked-notice';
import { WHY_BLOCKED_TEXT, whyBlocked } from '../util/why-blocked';

// FX17 F4 (M12-18, CL-12): one "why blocked" for the Copilot, Try it and the owner gate.

const gateError = (reason: string) =>
  new HttpException(
    {
      errorCode: 'credits_required',
      reason,
      why: whyBlocked(reason),
      message: WHY_BLOCKED_TEXT[whyBlocked(reason)],
    },
    HttpStatus.PAYMENT_REQUIRED,
  );

describe('FX17 F4 whyBlocked', () => {
  it.each([
    ['free_balance_empty', 'balance'],
    ['budget_empty', 'balance'],
    [undefined, 'balance'],
    ['account_cap', 'account_limit'],
    ['bot_cap', 'bot_limit'],
    ['conversation_cap', 'conversation_limit'],
    ['own_key_failing', 'own_key_failing'],
    ['feed_off', 'feed_off'],
    ['no_payer', 'no_payer'],
    ['ledger_unavailable', 'ledger_unavailable'],
  ])('%s → %s', (reason, why) => {
    expect(whyBlocked(reason)).toBe(why);
  });

  it('M12-18: the Copilot says a limit, never "out of credits", for every limit', () => {
    for (const reason of ['account_cap', 'bot_cap', 'conversation_cap']) {
      const refused = gateRefusal(gateError(reason));
      expect(refused.code).toBe('credits_required');
      expect(refused.why).toBe(whyBlocked(reason));
      expect(refused.message).toBe(WHY_BLOCKED_TEXT[whyBlocked(reason)]);
      expect(refused.message).not.toMatch(/out of credits|balance/i);
    }
  });

  it('only an empty balance is the out-of-credits message', () => {
    const refused = gateRefusal(gateError('free_balance_empty'));
    expect(refused).toEqual({
      code: 'credits_required',
      message: ZERO_CREDITS_MESSAGE,
      why: 'balance',
    });
  });

  it('an older gate body with only `reason` still gets its reason', () => {
    const refused = gateRefusal(
      new HttpException(
        { errorCode: 'credits_required', reason: 'account_cap', message: 'x' },
        HttpStatus.PAYMENT_REQUIRED,
      ),
    );
    expect(refused.why).toBe('account_limit');
  });

  it('Try it: the same reasons; a bot or conversation limit is no longer "out of credits"', () => {
    expect(ownerCreditsText('bot_cap')).toBe(OWNER_CREDITS_TEXTS.bot_cap);
    expect(ownerCreditsText('conversation_cap')).toBe(
      OWNER_CREDITS_TEXTS.conversation_cap,
    );
    expect(ownerCreditsText('account_cap')).toBe(
      OWNER_CREDITS_TEXTS.account_cap,
    );
    expect(ownerCreditsText('free_balance_empty')).toBe(OWNER_CREDITS_TEXT);
    expect(ownerCreditsText(null)).toBe(OWNER_CREDITS_TEXT);
  });

  it('every reason has words', () => {
    for (const text of Object.values(WHY_BLOCKED_TEXT)) {
      expect(text.length).toBeGreaterThan(10);
    }
  });
});

import {
  DEFAULT_REPLY_TOKENS,
  REPLY_TOKENS_MIN_RUNS,
  WalletService,
} from '../service/wallet.service';

/**
 * MESH4 demo rehearsal (18 Dec): a test on 10 past chats was estimated at $0.045 and cost $0.23.
 * The one cost function priced a reply as one model call (3,000 tokens in, 300 out); a real
 * reply makes about four (agent steps, crisis checks, translation, memory), ~18,000 in. A reply
 * is now priced at what the bot's replies really used, from the call log.
 */
const BOT = '0f0e0d0c-0b0a-4909-8807-060504030201';
const PRICE = { input: 1, output: 4 }; // USD per million tokens

const build = (rows: { bot?: unknown; all?: unknown }) => {
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('GROUP BY run_id')) {
      return [params[0] === null ? rows.all : rows.bot];
    }
    if (sql.includes("m.role = 'assistant'")) return [{ n: 40 }];
    return [];
  });
  const usage = {
    priceFor: jest.fn(async () => ({
      price: {
        inputPer1MMicros: PRICE.input * 1_000_000,
        cachedInputPer1MMicros: null,
        outputPer1MMicros: PRICE.output * 1_000_000,
        unitPriceMicros: null,
        unit: null,
      },
    })),
  };
  return new WalletService({ query } as never, usage as never);
};

const micros = (input: number, output: number) =>
  Math.round(input * PRICE.input + output * PRICE.output);

describe('The one cost function prices a reply as replies really are', () => {
  it("uses this bot's own replies from the call log", async () => {
    const wallet = build({
      bot: { runs: REPLY_TOKENS_MIN_RUNS, input: 18_000, output: 550 },
    });
    const estimate = await wallet.costEstimate('openai/gpt-5.4-mini', BOT);
    expect(estimate.perReplyMicros).toBe(micros(18_000, 550));
    expect(estimate.perMonthMicros).toBe(micros(18_000, 550) * 40);
  });

  it("falls back to every bot's replies, then to one call's worth", async () => {
    const few = { runs: REPLY_TOKENS_MIN_RUNS - 1, input: 99, output: 9 };
    const everyBot = build({
      bot: few,
      all: { runs: 50, input: 12_000, output: 400 },
    });
    expect(
      (await everyBot.costEstimate('openai/gpt-5.4-mini', BOT)).perReplyMicros,
    ).toBe(micros(12_000, 400));
    const none = build({ bot: few, all: { runs: 0 } });
    expect(
      (await none.costEstimate('openai/gpt-5.4-mini', BOT)).perReplyMicros,
    ).toBe(
      micros(
        DEFAULT_REPLY_TOKENS.inputTokens,
        DEFAULT_REPLY_TOKENS.outputTokens,
      ),
    );
  });
});

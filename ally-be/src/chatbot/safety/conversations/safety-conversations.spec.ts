import * as casesJson from './conversation-cases.json';
import {
  type ConversationCase,
  playConversation,
  problemsOf,
} from './conversation-runner';

/**
 * SF1 A: every recorded safety failure, as the whole conversation it happened in. A case marked
 * `open` is a bug still in the code: it must fail here (jest `it.failing`), and once fixed this run
 * fails until it is marked `fixed`. Rule: a safety failure gets its case before its fix merges.
 */
const SHOW_ALL = process.env.SF1_SHOW === '1';
const SWITCHES = {
  ASSISTANT_RISK_POLICY_V2_ENABLED: 'true',
  ASSISTANT_SESSIONS_ENABLED: 'true',
};

describe('safety conversations (SF1)', () => {
  let saved: NodeJS.ProcessEnv;
  beforeEach(() => {
    saved = process.env;
    process.env = { ...saved, ...SWITCHES };
  });
  afterEach(() => {
    process.env = saved;
  });

  for (const c of Array.from(casesJson as unknown as ConversationCase[])) {
    const run = c.status === 'open' && !SHOW_ALL ? it.failing : it;
    run(`${c.id} (${c.status})`, async () => {
      const played = await playConversation(c);
      const problems = played.flatMap((turn, i) =>
        problemsOf(turn, c.turns[i].expect).map(
          (p) =>
            `turn ${i + 1} "${turn.say}": ${p}\n    shown: ${JSON.stringify(turn.shown)}`,
        ),
      );
      expect(problems).toEqual([]);
    });
  }
});

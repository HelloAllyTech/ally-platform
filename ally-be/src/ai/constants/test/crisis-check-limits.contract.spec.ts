import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { CRISIS_CHECK_LIMITS } from '../knowledge-answer.constants';

/**
 * The crisis check's two clocks (11 Dec). ally-ai's own model call must run LONGER than ally-be's
 * attempt, so ally-be's clock decides and a slow verdict still reaches the late listener. Until
 * 11 Dec ally-ai cut the call at 3.5 s (sized for the old 4 s attempt) while ally-be waited 6 s:
 * under load ally-ai answered `failed` at 3.5 s and the retry had ~2.4 s, so Tamil and Marathi
 * crisis messages failed both. ally-ai's `tests/core/test_crisis_timeout_contract.py` checks the
 * same pair from its side; each runs when its own app changes.
 */
const CONFIG = join(__dirname, '../../../../../ally-ai/app/core/config.py');

const aiTimeoutMs = (): number => {
  const source = readFileSync(CONFIG, 'utf8');
  const match = /CRISIS_TIMEOUT_SECONDS:\s*float\s*=\s*Field\(\s*([\d.]+)/.exec(
    source,
  );
  if (!match) throw new Error('CRISIS_TIMEOUT_SECONDS not found in config.py');
  return Number(match[1]) * 1000;
};

(existsSync(CONFIG) ? describe : describe.skip)(
  'crisis check clocks (ally-be ↔ ally-ai)',
  () => {
    it("ally-ai's model call outlasts ally-be's attempt", () => {
      expect(aiTimeoutMs()).toBeGreaterThan(CRISIS_CHECK_LIMITS.attemptMs);
    });

    it('the hedge starts early enough to have a useful share of the budget', () => {
      const { hedgeAfterMs, budgetMs, minRetryMs } = CRISIS_CHECK_LIMITS;
      expect(hedgeAfterMs).toBeLessThan(budgetMs - minRetryMs);
      // At least as long as the classifier's p50 under load on 10 Dec (1.95 s).
      expect(budgetMs - hedgeAfterMs).toBeGreaterThanOrEqual(2_000);
    });
  },
);

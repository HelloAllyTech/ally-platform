import { execSync } from 'child_process';
import { join } from 'path';

/**
 * FX20 G5 guard (T20-10): "About $X a reply" has one source, `WalletService.costEstimate`, which
 * prices a model on the bot's measured tokens per reply (helpers included). Calling the bare
 * per-model price elsewhere is how every part came to say $0.0036. Only these may: the estimator
 * itself, and the rehearsal, which prices many bots at once with no one bot's tokens.
 */
const ALLOWED = new Set([
  'src/billing/service/wallet.service.ts',
  'src/llm/router/recipe/recipe-rehearsal.service.ts',
]);

describe('one source for the price of a reply (FX20 G5)', () => {
  it('no screen prices a reply with the bare per-model price', () => {
    const root = join(__dirname, '../../..');
    const hits = execSync(
      "grep -rln --include='*.ts' --exclude='*.spec.ts' 'pricePerReplyMicros(' src || true",
      { cwd: root, encoding: 'utf8' },
    )
      .split('\n')
      .filter(Boolean)
      .filter((file) => !ALLOWED.has(file));
    expect(hits).toEqual([]);
  });
});

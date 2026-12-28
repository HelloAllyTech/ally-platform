import * as checks from '../cases/af1/ref-bot-checks.json';
import * as mannSaathi from '../cases/af1/recorded/ref-mann-saathi.snapshot.json';
import * as vidyaSetu from '../cases/af1/recorded/ref-vidya-setu.snapshot.json';
import {
  scoreBotSnapshot,
  type BotCheckSpec,
  type BotSnapshot,
} from '../util/af1-bot-checks.util';

/**
 * AF1-E's bar: the reference run's two hand-built bots, scored automatically on the 20 checks
 * from their recorded snapshots (scripts/af1-bot-checks.mjs, 21 Dec 2026). The Copilot's build
 * of the same sources must reach 8/10 on each (AF2-T); these numbers are what it is measured
 * against. A change to the checks that moves them must update AF1-REFERENCE-RUN.md too.
 */
const spec = (key: string) =>
  ((checks as any).bots as { key: string; checks: BotCheckSpec[] }[]).find(
    (b) => b.key === key,
  )!.checks;

describe('AF1 bar: the reference bots on the 20 checks', () => {
  const helpline = scoreBotSnapshot(
    spec('helpline'),
    mannSaathi as unknown as BotSnapshot,
  );
  const events = scoreBotSnapshot(
    spec('events'),
    vidyaSetu as unknown as BotSnapshot,
  );

  it('scores REF Mann Saathi', () => {
    expect(
      helpline.results.map(
        (r) => `${r.n} ${r.pass ? 'pass' : 'FAIL'}: ${r.why}`,
      ),
    ).toMatchSnapshot();
  });

  it('scores REF Vidya Setu', () => {
    expect(
      events.results.map((r) => `${r.n} ${r.pass ? 'pass' : 'FAIL'}: ${r.why}`),
    ).toMatchSnapshot();
  });

  it('keeps each bot below the Copilot target of 8/10 (the bar to beat)', () => {
    expect([helpline.total, events.total]).toEqual([10, 10]);
    expect(helpline.passed).toBeLessThan(8);
    expect(events.passed).toBeLessThan(8);
  });
});

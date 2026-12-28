import {
  daysToRetirement,
  MODEL_RETIREMENTS,
  RETIREMENT_CI_DAYS,
  RETIREMENT_WAIVER_MARGIN_DAYS,
  RETIREMENT_WAIVERS,
  retiresOn,
} from '../../constants/model-retirement.constants';
import {
  assessRetirements,
  codeModelUses,
  describeRetirement,
} from '../model-retirement.util';
import {
  SAFETY_CATALOGUE,
  PLATFORM_SAFETY_JOBS,
} from '../recipe/safety-catalogue';
import { ROUTER_TABLE } from '../router-table.constants';

/**
 * FX20 H (T20-22, T16-12): CI fails when a job default, a safety model, a model a builder may pick
 * or a fixed recipe model retires within 30 days of the run. The only way past it is a waiver in
 * `RETIREMENT_WAIVERS` that names each use and lapses a week before the date.
 */
describe('FX20 H: no model in use retires within 30 days', () => {
  const today = new Date();

  it('reads either spelling of a model id', () => {
    expect(retiresOn('gpt-4o-mini')).toBe('2027-01-14');
    expect(retiresOn('openai/gpt-4o-mini')).toBe('2027-01-14');
    expect(retiresOn('gpt-5.4-mini')).toBeNull();
    expect(
      daysToRetirement('gpt-4o-mini', new Date('2026-12-21T10:00:00Z')),
    ).toBe(24);
  });

  it('every job, safety entry and platform safety job is in the list it walks', () => {
    const where = new Set(codeModelUses().map((u) => u.where));
    for (const job of ROUTER_TABLE) {
      const has = [...where].some((w) => w.startsWith(`job ${job.id}`));
      // Voice notes have no single model (per-provider); everything else must be judged.
      if (job.id !== 'whatsapp-voice-note-transcribe')
        expect({ job: job.id, has }).toEqual({ job: job.id, has: true });
    }
    for (const entry of SAFETY_CATALOGUE)
      for (const job of entry.jobs)
        expect(where.has(`job ${job} (safety)`)).toBe(true);
    for (const p of PLATFORM_SAFETY_JOBS)
      expect(where.has(`job ${p.job} (safety)`)).toBe(true);
  });

  it('fails on a retiring model unless a live waiver names that exact use', () => {
    const findings = assessRetirements(
      codeModelUses(),
      today,
      RETIREMENT_CI_DAYS,
    );
    const unwaived: string[] = [];
    for (const f of findings) {
      const waiver = RETIREMENT_WAIVERS.find((w) => w.model === f.model);
      const lapsed = f.daysLeft <= RETIREMENT_WAIVER_MARGIN_DAYS;
      for (const where of f.where) {
        if (!waiver || lapsed || !waiver.uses.includes(where))
          unwaived.push(
            `${where}: ${describeRetirement({ ...f, where: [where] })}`,
          );
      }
    }
    expect(unwaived).toEqual([]);
  });

  it('a waiver names only real uses of its model (a fixed use must leave the list)', () => {
    const uses = codeModelUses();
    for (const w of RETIREMENT_WAIVERS) {
      expect(MODEL_RETIREMENTS[w.model]).toBeDefined();
      for (const where of w.uses) {
        expect({
          where,
          used: uses.some((u) => u.where === where && u.model === w.model),
        }).toEqual({
          where,
          used: true,
        });
      }
    }
  });

  it('the guard catches a new use of a retiring model (proof it bites)', () => {
    const uses = [
      ...codeModelUses(),
      {
        model: 'gpt-4o-mini',
        where: 'job a-new-job',
        kind: 'job_default' as const,
      },
    ];
    const f = assessRetirements(
      uses,
      new Date('2026-12-21T00:00:00Z'),
      RETIREMENT_CI_DAYS,
    );
    const mini = f.find((x) => x.model === 'gpt-4o-mini')!;
    const waiver = RETIREMENT_WAIVERS.find((w) => w.model === 'gpt-4o-mini');
    expect(mini.where).toContain('job a-new-job');
    expect(waiver?.uses ?? []).not.toContain('job a-new-job');
  });

  it('a waiver lapses a week before the date', () => {
    const f = assessRetirements(
      codeModelUses(),
      new Date('2027-01-08T00:00:00Z'),
      RETIREMENT_CI_DAYS,
    );
    const mini = f.find((x) => x.model === 'gpt-4o-mini');
    if (mini) expect(mini.daysLeft <= RETIREMENT_WAIVER_MARGIN_DAYS).toBe(true);
  });
});

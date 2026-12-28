import { readFileSync } from 'fs';
import { join } from 'path';
import { callPart } from '../recipe/call-part';
import { PART_JOBS } from '../recipe/recipe.types';

/**
 * FX20 G4 guard (T20-17): every job a part owns writes that part on its call. A new part job is
 * covered the moment it joins `PART_JOBS`; one owned by several parts (the agent step) is given its
 * part by ally-ai, and ally-ai's own map must agree with this one.
 */
describe('every call carries its part (FX20 G4)', () => {
  const jobs = [...new Set(Object.values(PART_JOBS).flat())];

  it('tone, summarise and translate write their part', () => {
    expect(callPart('helper-tone')).toBe('helpers:tone');
    expect(callPart('helper-summarise')).toBe('helpers:summarise');
    expect(callPart('helper-translate')).toBe('helpers:translate');
  });

  it('every part job resolves to a part, except the agent step (ally-ai names its part)', () => {
    for (const job of jobs) {
      if (job === 'whatsapp-agent-step') continue;
      expect([job, callPart(job)]).toEqual([job, expect.any(String)]);
    }
  });

  it("ally-ai's map names the same part for each job it lists", () => {
    const router = readFileSync(
      join(__dirname, '../../../../../ally-ai/app/core/llm/router.py'),
      'utf8',
    );
    const start = router.indexOf('_JOB_PARTS');
    const block = router.slice(start, router.indexOf('}', start));
    const pairs = [...block.matchAll(/"([a-z-]+)":\s*\("([a-z_:]+)",?\)/g)];
    expect(pairs.length).toBeGreaterThan(0);
    for (const [, job, part] of pairs)
      expect([job, callPart(job)]).toEqual([job, part]);
  });
});

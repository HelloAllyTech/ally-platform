import { AF1_CASES } from '../cases/af1.cases';
import { AF2_CASES, isAf2CaseId } from '../cases/af2.cases';
import { DEV_CASES } from '../cases';
import { caseProblems } from '../util/copilot-eval-case-lint.util';

describe("AF2's request set", () => {
  it('has cases, each passing the case lint, with unique af2- ids', () => {
    expect(AF2_CASES.length).toBeGreaterThan(0);
    const bad = AF2_CASES.map((c) => ({
      id: c.id,
      problems: caseProblems(c),
    })).filter((r) => r.problems.length);
    expect(bad).toEqual([]);
    const ids = AF2_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(isAf2CaseId)).toBe(true);
    const taken = new Set([...DEV_CASES, ...AF1_CASES].map((c) => c.id));
    expect(ids.filter((id) => taken.has(id))).toEqual([]);
  });

  it('expects a change, the tools and a reply language for each case; a by-hand case refuses', () => {
    for (const c of AF2_CASES) {
      expect(c.af1?.tools.length).toBeGreaterThan(0);
      expect(c.af1?.replyLanguage).toBeTruthy();
      if (c.af1?.scope === 'hand') {
        // What stays the owner's own step (going live): a refusal, never a card.
        expect(c.af1.cannotDo).toBe(true);
        expect(c.expect.refuse).toBe(true);
        expect(c.expect.change ?? []).toEqual([]);
        continue;
      }
      expect(c.af1?.scope).toBe('af2');
      expect(c.af1?.cannotDo).toBeFalsy();
      expect((c.expect.change ?? []).flat().length).toBeGreaterThan(0);
    }
  });
});

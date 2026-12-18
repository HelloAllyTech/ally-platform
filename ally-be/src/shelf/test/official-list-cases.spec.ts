import { officialParts } from '../official-parts';
import { validatePart } from '../validate-part';

describe('MESH5 Stop 2: every official list carries its own cases', () => {
  const lists = officialParts().filter((p) => p.part.body.kind === 'list');

  it('every list part has cases; the 15 without template cases get three, one per language', () => {
    for (const p of lists) {
      const ids = p.part.tests.map((t) => t.id);
      expect(ids.length).toBeGreaterThanOrEqual(1);
      if (ids.some((id) => id.endsWith('_ask_en'))) {
        expect(ids.some((id) => id.endsWith('_add_hi'))).toBe(true);
        expect(ids.some((id) => id.endsWith('_missing_hinglish'))).toBe(true);
      }
    }
    const handWritten = lists.flatMap((p) =>
      p.part.tests.filter((t) =>
        /_(ask_en|add_hi|missing_hinglish)$/.test(t.id),
      ),
    );
    expect(handWritten).toHaveLength(45);
  });

  it('each case needs a list the part holds', () => {
    for (const p of lists) {
      const body = p.part.body as { lists: Array<{ key: string }> };
      const keys = body.lists.map((l) => l.key);
      for (const t of p.part.tests) expect(keys).toContain(t.needs);
    }
  });

  it('the parts still pass the validator', () => {
    for (const p of lists)
      expect(validatePart(p.part, { by: 'ally' })).toEqual([]);
  });
});

// Copy to ally-be/src/copilot-core/skills/test/copilot-skills.spec.ts once the four *.skill.ts exist.
import {
  COPILOT_SKILLS,
  loadSkill,
  skillIndex,
  skillsFor,
} from '../copilot-skills';

describe('Copilot skills (AF2 Part D)', () => {
  it('has the four skills, unique ids, each with a test pack and a one-line index entry', () => {
    const ids = COPILOT_SKILLS.map((s) => s.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'helpline-support',
        'list-design',
        'consent',
        'indic-language-style',
      ]),
    );
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of COPILOT_SKILLS) {
      expect(s.testPack.length).toBeGreaterThan(0);
      expect(s.whenToUse).not.toMatch(/\n/);
      expect(s.instructions.trim().length).toBeGreaterThan(0);
    }
  });

  it('never carries a helpline-like number in its instructions', () => {
    for (const s of COPILOT_SKILLS)
      expect(s.instructions).not.toMatch(/\d{5,}|\d{3}[\s-]\d{3}/);
  });

  it('offers only shipped skills on a live run (no tryIds)', () => {
    const live = skillsFor();
    expect(live.every((s) => s.shipped)).toBe(true);
  });

  it('adds the skills an eval run names, and ignores unknown ids', () => {
    const tried = skillsFor({ tryIds: ['consent', 'nope'] });
    expect(tried.map((s) => s.id)).toContain('consent');
    expect(tried.map((s) => s.id)).not.toContain('nope');
  });

  it('indexes one `id: when` line per skill', () => {
    const skills = skillsFor({ tryIds: ['consent'] });
    const lines = skillIndex(skills);
    expect(lines).toHaveLength(skills.length);
    expect(lines.find((l) => l.startsWith('consent: '))).toBeDefined();
  });

  it('loads an offered skill and refuses one the run may not load', () => {
    const skills = skillsFor({ tryIds: ['consent'] });
    const ok = loadSkill(skills, { id: 'consent' });
    expect(ok.ok).toBe(true);
    const unshipped = COPILOT_SKILLS.find(
      (s) => !s.shipped && s.id !== 'consent',
    );
    if (unshipped) {
      expect(loadSkill(skills, { id: unshipped.id })).toMatchObject({
        ok: false,
        refused: 'unknown_skill',
      });
    }
    expect(loadSkill(skills, { id: 42 })).toMatchObject({ ok: false });
  });
});

import {
  OLD_IDEA_LIMITS,
  oldIdeaBody,
  oldProjectBody,
  readPicks,
  staysBehind,
  withCheck,
  type OldIdeaRow,
} from '../old-roadmap/old-ideas.rules';
import type { OldItemMaterial } from '../old-roadmap/old-roadmap.rules';

const material = (over: Partial<OldItemMaterial> = {}): OldItemMaterial => ({
  description: 'Printed reports\nOne page a month.',
  interviewTurns: [],
  ideaChecks: [],
  brief: null,
  interviewNotes: [],
  prd: null,
  planPrd: null,
  successMeasure: null,
  planChecks: [],
  technicalDesign: null,
  linkedPrs: [],
  releases: [],
  outcomeReviews: [],
  ...over,
});

describe('old Roadmap ideas as notes (12-28)', () => {
  it('keeps the words as they were written, with the title on a line of its own', () => {
    expect(oldIdeaBody(material())).toBe(
      'Printed reports\n\nOne page a month.',
    );
    expect(oldIdeaBody(material({ description: ' Just a line ' }))).toBe(
      'Just a line',
    );
  });

  it('adds the main points of its PRD and brief, not the whole of them', () => {
    const body = oldIdeaBody(
      material({
        brief: {
          evidence: [
            {
              source: 'user_interviews',
              claim: 'Two sites print them',
              ref: 'Site A',
            },
          ],
          successMetric: 'Printed by half the sites',
        },
        planPrd: {
          problem: 'word '.repeat(400),
          requirements: [{ title: 'A print view', details: 'Many details' }],
        },
      }),
    );
    expect(body).toMatch(/Problem:\nword word/);
    expect(body).toContain('- Two sites print them (user interview: Site A)');
    expect(body).toContain(
      'How we would know it worked:\nPrinted by half the sites',
    );
    expect(body).toContain('What it asks to build:\n- A print view');
    expect(body).not.toContain('Many details');
    expect(body.length).toBeLessThan(2000);
  });

  it('never passes what the agent reads of a note, and says nothing twice', () => {
    const long = material({ description: `Title\n${'word '.repeat(3000)}` });
    expect(oldIdeaBody(long).length).toBeLessThanOrEqual(
      OLD_IDEA_LIMITS.BODY_MAX + 1,
    );
    const same = material({ prd: '## Problem\nOne page a month.' });
    expect(oldIdeaBody(same)).toBe('Printed reports\n\nOne page a month.');
  });

  it('makes one note of a project filed as many items', () => {
    expect(
      oldProjectBody('A course', [
        material(),
        material({ description: 'Second' }),
      ]),
    ).toBe(
      'A course\n\nOne project, written on the old Roadmap as 2 items:\n\n- Printed reports\n- Second',
    );
  });

  it('leaves bugs, released items and what the new Roadmap has behind', () => {
    const row: OldIdeaRow = {
      id: 'i',
      code: 'OPP-0001',
      type: 'idea',
      stage: 'new',
      stageOverride: null,
      reviewState: null,
      source: 'staff',
      createdBy: 1,
      createdAt: new Date(),
      sessionId: null,
      inHub: false,
    };
    expect(staysBehind(row)).toBeNull();
    expect(staysBehind({ ...row, type: 'bug' })).toMatch(/Bug Hunter/);
    expect(staysBehind({ ...row, source: 'consumer' })).toMatch(/app user/);
    expect(staysBehind({ ...row, stage: 'released' })).toMatch(/released/);
    for (const stageOverride of ['released', 'building', 'archived'])
      expect(staysBehind({ ...row, stageOverride })).not.toBeNull();
    expect(staysBehind({ ...row, stageOverride: 'planned' })).toBeNull();
    expect(staysBehind({ ...row, reviewState: 'declined' })).toMatch(/turned/);
    expect(staysBehind({ ...row, inHub: true })).toMatch(/new Roadmap/);
    expect(staysBehind(undefined)).toMatch(/not on/);
  });

  it('refuses a list it cannot be sure of', () => {
    expect(readPicks([{ codes: ['OPP-0001'], turn: 1 }])).toHaveLength(1);
    for (const bad of [
      [],
      {},
      [{ codes: ['0001'], turn: 1 }],
      [{ codes: ['OPP-0001'], turn: 0 }],
      [{ codes: ['OPP-0001', 'OPP-0002'], turn: 1 }],
      [
        { codes: ['OPP-0001'], turn: 1 },
        { codes: ['OPP-0001'], turn: 2 },
      ],
    ])
      expect(() => readPicks(bad)).toThrow();
  });

  it('says what is missing or live already under the words, and never cuts that line', () => {
    expect(withCheck('Reports', {})).toBe('Reports');
    const note = withCheck('word '.repeat(1000), { missing: 'A page' });
    expect(note.length).toBeLessThanOrEqual(4000);
    expect(note).toMatch(/not the writer's words.*Still missing: A page$/);
    expect(withCheck('Reports', { built: 'A page' })).toMatch(
      /^Reports\n\n.*looks already live.*Live now: A page$/,
    );
    const one = { codes: ['OPP-0001'], turn: 1 };
    expect(readPicks([{ ...one, missing: ' A page ' }])[0].missing).toBe(
      'A page',
    );
    for (const bad of [
      { missing: 'x'.repeat(301) },
      { missing: 'A page', built: 'A page' },
    ])
      expect(() => readPicks([{ ...one, ...bad }])).toThrow();
  });
});

import { emptyContent, guardEdits } from '../prd-document/prd-document.rules';
import {
  oldPrdBody,
  oldPrdSections,
  sameOldPrd,
  sectionsOfText,
} from '../old-roadmap/old-roadmap-prd.rules';
import type { OldItemMaterial } from '../old-roadmap/old-roadmap.rules';

const material = (over: Partial<OldItemMaterial> = {}): OldItemMaterial => ({
  description: 'd',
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

describe("Old Roadmap copy: an item's PRD and brief as the Hub's document", () => {
  it('free text goes by its headings; text under an unknown one stays in Summary', () => {
    const s = sectionsOfText(
      '# Notes\n\n## Summary\nShort.\n\n## To build\n- One\n```\n## Summary\n```\n## Rollout\nSlowly\n## Depends on\nX',
    );
    expect(s).toEqual({
      summary: '# Notes\n\nShort.\n\n## Rollout\nSlowly',
      requirements: '- One\n```\n## Summary\n```',
      dependsOn: 'X',
    });
    expect(sectionsOfText('Just a note')).toEqual({ summary: 'Just a note' });
  });

  it('the plan’s PRD wins a section, and the brief fills the rest', () => {
    const s = oldPrdSections(
      material({
        planPrd: {
          summary: 'A plan',
          problem: '',
          goals: 'Faster',
          nonGoals: 'Payments',
          requirements: [
            {
              title: 'Retry',
              details: 'Within a day',
              acceptanceCriteria: ['It retries'],
            },
            { description: 'No title', title: undefined as never },
          ],
          assumptions: [{ text: 'People retry' }],
          openQuestions: [],
        },
        brief: {
          strategicFit: [{ goal: 'Practice', why: 'more of it' }],
          reach: { howMany: '40 learners', howOften: null },
          evidence: [
            { source: 'roadmap', claim: 'Asked twice', ref: 'OPP-0001' },
            { source: 'admin', claim: 'Heard it', ref: null },
          ],
          successMetric: 'Retries go up',
          assumptions: ['They have time'],
          alternativesDropped: ['Do nothing'],
        },
      }),
    );
    expect(s).toEqual({
      summary: 'A plan',
      goal: 'Faster\n\n**Strategy fit**\n\n- Practice: more of it',
      scope: '**Not doing**\n\nPayments',
      requirements: '**Retry**\n\nWithin a day\n\n- It retries\n\nNo title',
      assumptions: '- People retry\n- They have time',
      reach: '- How many: 40 learners',
      evidence:
        '- Asked twice (Roadmap: OPP-0001)\n- Heard it (said by the person who filed it)',
      success: 'Retries go up',
      alternatives: '- Do nothing',
    });
  });

  it('an item with neither, or only empty ones, carries nothing', () => {
    expect(oldPrdSections(material())).toEqual({});
    expect(
      oldPrdSections(
        material({ prd: ' ', planPrd: { problem: '' }, brief: {} }),
      ),
    ).toEqual({});
  });

  it('the Hub’s writer sets its own text aside and keeps the old PRD', () => {
    const body = oldPrdBody({ problem: 'Old words' }, new Date(0));
    const written = {
      ...emptyContent(),
      problem: { who: null, whyNow: null, pain: { text: 'New', sources: [] } },
    };
    const next = guardEdits(body, written, written, ['problem'], 'now');
    expect(next.edits?.problem?.markdown).toBe('Old words');
    expect(next.proposals?.problem).toBeTruthy();
    expect(sameOldPrd(body, { problem: 'Old words' })).toBe(true);
    expect(sameOldPrd(body, { problem: 'Edited' })).toBe(false);
  });
});

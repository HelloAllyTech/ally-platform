import {
  checkLength,
  checkPublishReady,
  checkPassMarks,
  checkSafety,
  checkSkillCoverage,
} from '../course-file-checks.util';
import { TrackItemType } from '../../type/track.type';
import { COURSE_FILE_FORMAT, CourseFile } from '../../type/course-file.type';

function course(extra: Partial<CourseFile> = {}): CourseFile {
  return {
    format: COURSE_FILE_FORMAT,
    title: 'Listening well',
    estimatedDurationMinutes: 20,
    sections: [
      {
        key: 's1',
        title: 'Start',
        items: [
          {
            key: 's1-i1',
            type: TrackItemType.ARTICLE,
            title: 'Why listening matters',
            lab: { purpose: 'teach', skills: ['MS-02'] },
          },
          {
            key: 's1-i2',
            type: TrackItemType.QUIZ,
            title: 'Check yourself',
            content: {
              questions: [{}, {}, {}, {}, {}],
              settings: { passScore: 70 },
            },
            lab: { purpose: 'check', skills: ['MS-02'] },
          },
          {
            key: 's1-i3',
            type: TrackItemType.ROLEPLAY,
            title: 'Practise',
            roleplay: { lab: 'LAB-011' },
            completionCriteria: { minScore: 60 },
            lab: { purpose: 'practise', skills: ['MS-02'] },
          },
        ],
      },
    ],
    ...extra,
  };
}

describe('Course Lab checks', () => {
  describe('skill coverage', () => {
    it('is not run without lab skills', () => {
      expect(checkSkillCoverage(course()).status).toBe('not_run');
    });

    it('passes when each skill is taught, practised and checked', () => {
      const file = course({
        lab: { skills: [{ code: 'MS-02', target: 'A2-B1' }] },
      });
      expect(checkSkillCoverage(file)).toMatchObject({
        status: 'pass',
        problems: [],
      });
    });

    it('names a skill with nothing to practise it, and an unlisted skill', () => {
      const file = course({
        lab: { skills: [{ code: 'MS-02' }, { code: 'MS-05' }] },
      });
      file.sections[0].items[2].lab = {
        purpose: 'practise',
        skills: ['MS-09'],
      };

      const result = checkSkillCoverage(file);
      expect(result.status).toBe('fail');
      expect(result.problems).toEqual([
        "s1-i3 works on MS-09, which lab.skills doesn't list",
        'MS-02 has nothing to practise it',
        'MS-05 has nothing to teach, practise, check it',
      ]);
    });
  });

  describe('length', () => {
    it('estimates with the guide', () => {
      expect(checkLength(course()).minutes).toBeGreaterThan(0);
    });

    // Budgets set around the course's own estimate, so the tests hold
    // whatever the guide's per-item minutes are.
    const withBudget = (ratio: number) => {
      const minutes = checkLength(course()).minutes;
      return checkLength(
        course({ lab: { timeBudgetMinutes: Math.round(minutes / ratio) } }),
      ).result;
    };

    it('allows running up to a fifth over, and no further', () => {
      expect(withBudget(1.15).status).toBe('pass');
      const over = withBudget(1.4);
      expect(over.status).toBe('fail');
      expect(over.problems[0]).toMatch(/over the \d+ min budget/);
    });

    it('allows running up to 30% short, and no further', () => {
      expect(withBudget(0.75).status).toBe('pass');
      const under = withBudget(0.5);
      expect(under.status).toBe('fail');
      expect(under.problems[0]).toMatch(/well under the \d+ min budget/);
    });

    it('fails with no budget at all', () => {
      const { result } = checkLength(
        course({ estimatedDurationMinutes: null }),
      );
      expect(result.problems[0]).toMatch(/No time budget/);
    });
  });

  describe('ready to publish', () => {
    it('reports a missing cover without blocking review', () => {
      const result = checkPublishReady(course({ coverImageUrl: null }));
      expect(result.blocking).toBe(false);
      expect(result.status).toBe('fail');
      expect(result.problems.join(' ')).toMatch(/cover image/);
    });

    it('passes once title, description and cover are there', () => {
      const result = checkPublishReady(
        course({ description: '<p>About</p>', coverImageUrl: 'https://img' }),
      );
      expect(result.status).toBe('pass');
    });
  });

  describe('pass marks', () => {
    it('passes sensible marks', () => {
      expect(checkPassMarks(course()).status).toBe('pass');
    });

    it('flags a quiz mark outside the band and a short graded quiz', () => {
      const file = course();
      file.sections[0].items[1].content = {
        questions: [{}, {}],
        settings: { passScore: 100 },
      };
      expect(checkPassMarks(file).problems).toEqual([
        's1-i2: quiz pass mark 100% is outside 50–90%',
        's1-i2: a graded quiz needs at least 3 questions',
      ]);
    });
    it('judges only a roleplay pass mark the trainer typed', () => {
      const file = course();
      const roleplay = file.sections[0].items[2];
      roleplay.completionCriteria = { minScore: 280, passFromStates: true };
      expect(checkPassMarks(file).status).toBe('pass');

      roleplay.completionCriteria = { minScore: 280, passFromStates: false };
      expect(checkPassMarks(file).problems).toEqual([
        's1-i3: roleplay pass score 280 is outside 0–100',
      ]);
    });
  });

  describe('safety', () => {
    it('passes a course with no sensitive topic', () => {
      expect(checkSafety(course()).status).toBe('pass');
    });

    it('blocks on a missing content note when a topic is sensitive', () => {
      const file = course();
      file.sections[0].items[0].content = {
        body: '<p>When a caller talks about suicide…</p>',
      };
      const result = checkSafety(file);
      expect(result.status).toBe('fail');
      expect(result.blocking).toBe(true);
      expect(result.problems).toEqual([
        'Mentions "suicide" but has no content note (landingPage.contentNotes.extraNote)',
      ]);
    });

    it('leaves the sign-off to publishing, so the builder can still load the draft', () => {
      const file = course({
        description: '<p>About</p>',
        coverImageUrl: 'https://img',
        landingPage: {
          contentNotes: { extraNote: 'Discusses suicide.' },
        } as any,
      });
      file.sections[0].items[0].content = {
        body: '<p>When a caller talks about suicide…</p>',
      };
      const safety = checkSafety(file);
      expect(safety.status).toBe('pass');
      expect(safety.note).toMatch(
        /needs a clinical sign-off before publishing/,
      );
      const publish = checkPublishReady(file);
      expect(publish.blocking).toBe(false);
      expect(publish.problems).toEqual([
        'Needs a clinical sign-off (lab.clinicalSignOff: who and when): it covers "suicide"',
      ]);
    });

    it('passes a sensitive course that has both', () => {
      const file = course({
        description: 'Talking about self-harm safely',
        landingPage: {
          contentNotes: { extraNote: 'Discusses self-harm.' },
        } as any,
        lab: { clinicalSignOff: { by: 'Clinical lead', on: '2026-12-28' } },
      });
      expect(checkSafety(file).status).toBe('pass');
      expect(checkPublishReady(file).problems.join(' ')).not.toMatch(
        /sign-off/,
      );
    });
  });
});

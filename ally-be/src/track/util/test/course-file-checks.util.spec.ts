import {
  checkLength,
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
    it('estimates with the guide and compares with the budget', () => {
      const { minutes, result } = checkLength(course());
      expect(minutes).toBeGreaterThan(0);
      expect(result.status).toBe(Math.abs(minutes - 20) <= 2 ? 'pass' : 'fail');
    });

    it('prefers lab.timeBudgetMinutes and fails far outside it', () => {
      const { result } = checkLength(
        course({ lab: { timeBudgetMinutes: 90 } }),
      );
      expect(result.status).toBe('fail');
      expect(result.problems[0]).toMatch(/budget is 90 min/);
    });

    it('fails with no budget at all', () => {
      const { result } = checkLength(
        course({ estimatedDurationMinutes: null }),
      );
      expect(result.problems[0]).toMatch(/No time budget/);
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

    it('asks for a content note and a sign-off when a topic is sensitive', () => {
      const file = course();
      file.sections[0].items[0].content = {
        body: '<p>When a caller talks about suicide…</p>',
      };
      const result = checkSafety(file);
      expect(result.status).toBe('fail');
      expect(result.problems).toHaveLength(2);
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
    });
  });
});

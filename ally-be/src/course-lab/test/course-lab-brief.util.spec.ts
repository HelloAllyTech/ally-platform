import { composeBrief, courseBriefOf } from '../util/course-lab-brief.util';

describe('the Build tab brief form', () => {
  it('writes the form as labelled lines, then the notes', () => {
    expect(
      composeBrief({
        learners: 'New helpline volunteers',
        outcomes: 'Reflect a caller’s feeling in their own words',
        skills: 'MS-02, Active listening',
        minutes: 30,
        languages: 'English, Hindi',
        notes: 'Use the farmer roleplay if it fits.',
      }),
    ).toBe(
      [
        'Learners: New helpline volunteers',
        'Outcomes: Reflect a caller’s feeling in their own words',
        'Skills: MS-02, Active listening',
        'Time: 30 minutes',
        'Languages: English, Hindi',
        '',
        'Use the farmer roleplay if it fits.',
      ].join('\n'),
    );
  });

  it('leaves out empty fields', () => {
    expect(
      composeBrief({ learners: '  ', minutes: 0, notes: 'Just this.' }),
    ).toBe('Just this.');
  });

  it('reads the labels back as a Course Pilot brief', () => {
    const brief = courseBriefOf(
      composeBrief({
        learners: 'New volunteers',
        outcomes: 'Reflect feelings',
        skills: 'MS-02; Active listening',
        minutes: 25,
      }),
    );
    expect(brief.audience).toEqual({ who: 'New volunteers' });
    expect(brief.outcomes).toEqual({ terminal: 'Reflect feelings' });
    expect(brief.competencyNames).toEqual(['MS-02', 'Active listening']);
    expect(brief.shape).toEqual({ durationMinutes: 25 });
    expect(brief.seed).toContain('Learners: New volunteers');
  });

  it('reads a free-text brief as just its words', () => {
    expect(courseBriefOf('A short course on listening.')).toEqual({
      seed: 'A short course on listening.',
    });
  });
});

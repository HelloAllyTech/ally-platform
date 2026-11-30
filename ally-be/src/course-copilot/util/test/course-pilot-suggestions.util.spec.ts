import { coursePilotSuggestions } from '../course-pilot-suggestions.util';

describe('coursePilotSuggestions', () => {
  it('offers two ready replies for every interview stage', () => {
    for (const stage of [
      'intake',
      'brief.learners',
      'brief.outcomes',
      'brief.assessment',
      'brief.constraints',
      'brief.final',
    ]) {
      const replies = coursePilotSuggestions(stage);
      expect(replies).toHaveLength(2);
      for (const reply of replies) {
        expect(reply.label.length).toBeGreaterThan(0);
        expect(reply.label.length).toBeLessThanOrEqual(32);
        expect(reply.message.length).toBeGreaterThan(reply.label.length - 1);
      }
    }
  });

  it('offers nothing past the interview or for an unknown stage', () => {
    expect(coursePilotSuggestions('blueprint')).toEqual([]);
    expect(coursePilotSuggestions('nope')).toEqual([]);
    expect(coursePilotSuggestions(null)).toEqual([]);
  });
});

import { analysisQuestion } from '../course-copilot-edit-tools.service';

describe('analysisQuestion', () => {
  it('turns the suggestions into one pick-list, the first recommended', () => {
    const long = `Reword the roleplay brief ${'so learners know what to practise '.repeat(8)}`;
    const question = analysisQuestion({
      summary: 'One roleplay stalls learners.',
      suggestions: [
        {
          change: 'Lower the pass mark to 55.',
          cause: 'Average 52 vs pass 60.',
          kind: 'rule',
        },
        { change: long, cause: '', kind: 'reword' },
      ],
    });
    expect(question).toMatchObject({
      prompt: 'Which of these changes should I make?',
      kind: 'multiSelect',
      rationale: 'One roleplay stalls learners.',
      allowCustom: true,
    });
    expect(question.options[0]).toEqual({
      id: 's1',
      label: 'Lower the pass mark to 55.',
      description: 'Average 52 vs pass 60.',
      recommended: true,
    });
    expect(question.options[1].id).toBe('s2');
    expect(question.options[1].label.length).toBeLessThanOrEqual(160);
    expect(question.options[1].label.endsWith('…')).toBe(true);
    expect(question.options[1]).not.toHaveProperty('recommended');
    expect(question.options[1]).not.toHaveProperty('description');
  });
});

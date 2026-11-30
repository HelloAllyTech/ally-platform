import {
  askToolDefinition,
  buildAgentQuestion,
  normaliseAgentOptions,
  renderAgentAnswer,
  stripRecommendedMark,
} from '../agent-question.util';

describe('agent question cards', () => {
  it('strips a recommendation written into a label and keeps it as the flag', () => {
    expect(stripRecommendedMark('Warm (recommended)')).toEqual({
      label: 'Warm',
      marked: true,
    });
    expect(stripRecommendedMark('Recommended: Short')).toEqual({
      label: 'Short',
      marked: true,
    });
    expect(stripRecommendedMark('Plain')).toEqual({
      label: 'Plain',
      marked: false,
    });
  });

  it('keeps exactly one recommended option, dedupes ids and keeps values', () => {
    const options = normaliseAgentOptions([
      { id: 'a', label: 'A', recommended: true },
      { id: 'b', label: 'B (recommended)' },
      { id: 'a', label: 'A again' },
      { id: 'c', label: 'C', value: ' en ' },
      'D',
      null,
    ]);
    expect(options.map((o) => o.id)).toEqual(['a', 'b', 'c', 'D']);
    expect(options.filter((o) => o.recommended).map((o) => o.id)).toEqual([
      'a',
    ]);
    expect(options[1].label).toBe('B');
    expect(options[2].value).toBe('en');
  });

  it('keeps several recommendations when asked to', () => {
    const options = normaliseAgentOptions(
      [
        { id: 'a', label: 'A', recommended: true },
        { id: 'b', label: 'B', recommended: true },
      ],
      { manyRecommended: true },
    );
    expect(options.every((o) => o.recommended)).toBe(true);
  });

  it('turns a select with no usable options into free text', () => {
    const question = buildAgentQuestion(
      { prompt: ' Name? ', kind: 'singleSelect', options: [] },
      { id: 'q1' },
    );
    expect(question).toEqual({
      id: 'q1',
      prompt: 'Name?',
      kind: 'freeText',
      // Asked as a select, so a typed answer stays open.
      allowCustom: true,
    });
  });

  it('allows a typed answer on a select unless the model turned it off', () => {
    const on = buildAgentQuestion({
      prompt: 'Tone?',
      kind: 'singleSelect',
      options: ['Warm', 'Formal'],
    });
    expect(on.allowCustom).toBe(true);
    const off = buildAgentQuestion({
      prompt: 'Tone?',
      kind: 'singleSelect',
      options: ['Warm'],
      allowCustom: false,
    });
    expect(off.allowCustom).toBe(false);
    const forced = buildAgentQuestion(
      {
        prompt: 'Tone?',
        kind: 'singleSelect',
        options: ['Warm'],
        allowCustom: false,
      },
      { alwaysAllowCustom: true },
    );
    expect(forced.allowCustom).toBe(true);
  });

  it('falls back to the default kind for an unknown one', () => {
    expect(buildAgentQuestion({ prompt: 'x', kind: 'slider' }).kind).toBe(
      'freeText',
    );
  });

  it('renders a structured answer the same way every agent stores it', () => {
    expect(
      renderAgentAnswer({
        message: 'ok',
        questionId: 'q1',
        answer: { selectedOptionIds: ['a'], customValues: ['mine'] },
      }),
    ).toBe('[answers question q1] ok [selected ids: a | custom: "mine"]');
    expect(renderAgentAnswer({ message: ' hi ' })).toBe('hi');
    expect(renderAgentAnswer({ questionId: 'q', answer: { none: true } })).toBe(
      '[answers question q]  [none of these]',
    );
  });

  it('describes an ask tool with the shared schema', () => {
    const tool = askToolDefinition('ask_author', 'Ask', {
      field: { type: 'string' },
    });
    expect(tool.input_schema.required).toEqual(['prompt', 'kind']);
    expect(Object.keys(tool.input_schema.properties)).toContain('field');
  });
});

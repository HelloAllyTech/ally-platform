import { parseSetupRead, SetupReaderService } from '../setup-reader.service';

/** The setup read's answer, as code trusts it (25 Dec, build in minutes). */
describe('setup read', () => {
  const ids = new Set(['name', 'template:hours']);

  it('keeps known items and drops what code cannot use', () => {
    const read = parseSetupRead(
      JSON.stringify({
        type: 'answers',
        items: [
          { id: 'name', value: ' Saathi ', confidence: 0.9 },
          { id: 'invented', value: 'x', confidence: 0.9 },
          { id: 'template:hours', value: '', confidence: 0.9 },
          { id: 'name', value: 'Umeed', confidence: 'high' },
        ],
      }),
      ids,
    );
    // The later mention of the name wins, and a confidence that isn't a number counts as unsure.
    expect(read).toEqual({
      type: 'answers',
      items: [{ id: 'name', value: 'Umeed', confidence: 0 }],
      reply: '',
    });
  });

  it('is null for a shape it cannot trust', () => {
    expect(parseSetupRead('not json', ids)).toBeNull();
    expect(parseSetupRead('{"type":"chat"}', ids)).toBeNull();
    expect(parseSetupRead('{"type":"answers","items":[]}', ids)).toBeNull();
    expect(parseSetupRead('{"type":"answers","items":"name"}', ids)).toBeNull();
  });

  const service = (complete: jest.Mock) =>
    new SetupReaderService(
      { complete } as never,
      {
        getPromptByCode: jest
          .fn()
          .mockResolvedValue('{{checklist}} {{current}} {{message}}'),
      } as never,
    );
  const input = {
    checklist: [
      {
        id: 'name',
        question: 'What should we call it?',
        answeredBy: 'text',
        saved: null,
      },
    ],
    current: null,
    message: 'call it Saathi',
  };

  it('is null, never an error, when the model fails or answers badly', async () => {
    expect(
      await service(jest.fn().mockRejectedValue(new Error('down'))).read(
        'b1',
        input,
      ),
    ).toBeNull();
    expect(
      await service(
        jest.fn().mockResolvedValue({ text: 'sorry', model: 'm' }),
      ).read('b1', input),
    ).toBeNull();
  });

  it('returns the read when the model answers in shape', async () => {
    const complete = jest.fn().mockResolvedValue({
      text: '{"type":"answers","items":[{"id":"name","value":"Saathi","confidence":0.95}],"reply":""}',
      model: 'm',
    });
    expect((await service(complete).read('b1', input))?.items).toEqual([
      { id: 'name', value: 'Saathi', confidence: 0.95 },
    ]);
    expect(complete.mock.calls[0][0].taskId).toBe(
      'assistant-copilot-setup-read',
    );
  });
});

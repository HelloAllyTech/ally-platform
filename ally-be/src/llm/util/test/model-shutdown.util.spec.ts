import {
  assessModels,
  catalogueFrom,
  describeFinding,
  modelIdOf,
} from '../model-shutdown.util';

const TODAY = new Date('2026-12-15T00:00:00Z');

describe('model shutdown assessment (CM1)', () => {
  const catalogue = catalogueFrom([
    { id: 'gpt-4o-mini', shutdown_date: '2027-01-14' },
    { id: 'gpt-5-mini', shutdown_date: '2026-12-11' },
    { id: 'gpt-5.1', shutdown_date: '2027-04-01' },
    { id: 'gpt-6-luna', shutdown_date: null },
  ]);

  it('alerts for a model with a shutdown date inside 30 days', () => {
    const [f] = assessModels(
      [{ where: 'task a', model: 'gpt-4o-mini' }],
      catalogue,
      TODAY,
    );
    expect(f).toMatchObject({ status: 'soon', shutdownDate: '2027-01-14' });
    expect(describeFinding(f)).toBe(
      'gpt-4o-mini shuts down on 2027-01-14 (used by task a)',
    );
  });

  it('calls a past date, or a model the list no longer has, gone', () => {
    const found = assessModels(
      [
        { where: 'task a', model: 'gpt-5-mini' },
        { where: 'prompt p', model: 'gpt-4o-mini-2024-07-18' },
      ],
      catalogue,
      TODAY,
    );
    expect(found.map((f) => [f.model, f.status])).toEqual([
      ['gpt-4o-mini-2024-07-18', 'gone'],
      ['gpt-5-mini', 'gone'],
    ]);
  });

  it('is quiet for a date further out, no date, or another provider', () => {
    expect(
      assessModels(
        [
          { where: 'a', model: 'gpt-5.1' },
          { where: 'b', model: 'gpt-6-luna' },
          { where: 'c', model: 'gemini-2.5-pro' },
          { where: 'd', model: 'claude-sonnet-4-6' },
        ],
        catalogue,
        TODAY,
      ),
    ).toEqual([]);
  });

  it('groups every place a model is used into one finding', () => {
    const found = assessModels(
      [
        { where: 'task a', model: 'gpt-4o-mini' },
        { where: 'prompt p', model: 'gpt-4o-mini' },
      ],
      catalogue,
      TODAY,
    );
    expect(found).toHaveLength(1);
    expect(found[0].where).toEqual(['task a', 'prompt p']);
  });

  it('reads the id out of a registry value', () => {
    expect(modelIdOf('gpt-5.6-luna (OPENAI_CHAT_MODEL overrides it)')).toBe(
      'gpt-5.6-luna',
    );
    expect(modelIdOf('')).toBeNull();
  });

  it('accepts a unix timestamp as the shutdown date', () => {
    const c = catalogueFrom([{ id: 'x', shutdown_date: 1797206400 }]);
    expect(c.get('x')).toBe('2026-12-14');
  });
});

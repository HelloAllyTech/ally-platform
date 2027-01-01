import { planView } from '../generator/manage.rules';

describe('the plan as its page reads it', () => {
  const metric = {
    id: 'm1',
    name: 'Learners who improve',
    unit: '%',
    value: 10,
    measuredOn: '2027-01-01',
  };
  const row = (plan: Record<string, unknown>, work: object[] = []) =>
    ({ at: new Date('2027-01-01T05:00:00Z'), plan, work }) as never;
  const strategy = {
    challenge: 'Few finish',
    approach: 'Practice first',
    limits: ['No new languages'],
    goals: [
      { measureId: 'm1', why: 'It is why they buy.' },
      { measureId: 'gone', why: 'Removed since.' },
    ],
    conflicts: [{ question: 'Who first?', readingForNow: 'Centres' }, 'x'],
  };

  it('gives each goal its number now, and leaves out one whose metric is gone', () => {
    const view = planView(
      row({
        strategy,
        plan: 'One, then two.',
        tasks: [{ what: 'Call them', why: 'Quiet' }, { why: 'no task' }],
        learned: null,
      }),
      [metric],
    )!;
    expect(view.goals).toEqual([{ ...metric, why: 'It is why they buy.' }]);
    expect(view.together).toBe('One, then two.');
    expect(view.tasks).toEqual([{ what: 'Call them', why: 'Quiet' }]);
    expect(view.learned).toEqual([]);
    expect(view.conflicts).toEqual([
      { question: 'Who first?', reading: 'Centres' },
    ]);
  });

  it('says where each piece of work stands', () => {
    const work = (state: string, started = false) => ({
      id: state,
      title: state,
      state,
      started,
      measureId: 'm1',
      why: null,
    });
    const view = planView(
      row({ strategy }, [
        work('candidate'),
        work('candidate', true),
        work('asking', true),
        work('with_owner', true),
        work('accepted', true),
        work('dropped', true),
      ]),
      [metric],
    )!;
    expect(view.work.map((w) => w.stage)).toEqual([
      'next',
      'working',
      'working',
      'proposed',
      'yes',
      'ended',
    ]);
  });

  it('is nothing without a strategy', () => {
    expect(planView(row({}), [metric])).toBeNull();
  });
});

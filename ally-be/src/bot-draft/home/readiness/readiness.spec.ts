import { readinessOf } from './readiness';

describe('AF1 readiness', () => {
  it('counts what the go-live gate counts, and says who closes each', () => {
    const r = readinessOf('bot-1', {
      ok: false,
      enforced: true,
      items: [
        { item: 'purpose', done: true, message: 'Say what it is for' },
        { item: 'safety_test', done: false, message: 'Pass the safety test' },
        { item: 'terms', done: false, message: 'Accept the terms' },
      ],
    });
    expect(r.leftToDo).toBe(2);
    expect(r.canGoLive).toBe(false);
    expect(r.items.map((i) => i.who)).toEqual(['copilot', 'builder', 'owner']);
  });
});

describe('SV3-12 readiness says where, and the one click', () => {
  it('names the screen and carries the fix', () => {
    const r = readinessOf('b1', {
      ok: false,
      enforced: true,
      items: [
        {
          item: 'safety_rules_match',
          done: false,
          message: 'Use the safety rules that match what it’s for.',
          fix: { field: 'safetyPack', value: 'minors' },
        },
        { item: 'human_contact', done: false, message: 'Add a way.' },
      ],
    });
    expect(r.items[0]).toMatchObject({
      where: 'the Safety screen, under "Before you go live"',
      fix: { field: 'safetyPack', value: 'minors' },
    });
    expect(r.items[1].where).toBe('Actions');
  });
});

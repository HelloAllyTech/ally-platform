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

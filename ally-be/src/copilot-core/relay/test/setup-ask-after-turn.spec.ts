import { setupAskAfterTurn } from '../copilot-relay.service';

describe('the setup question a planner turn ends on', () => {
  const next = { id: 'tone' };

  it('is the next question while the setup still needs answers', () => {
    expect(setupAskAfterTurn({ stage: 'essentials', next }, false)).toBe(next);
    expect(setupAskAfterTurn({ stage: 'template', next }, false)).toBe(next);
  });

  it('is never an optional question', () => {
    expect(setupAskAfterTurn({ stage: 'deeper', next }, false)).toBeNull();
  });

  it('is never asked on a bot that is live', () => {
    expect(setupAskAfterTurn({ stage: 'essentials', next }, true)).toBeNull();
  });

  it('is nothing when no setup runs', () => {
    expect(setupAskAfterTurn(null, false)).toBeNull();
  });
});

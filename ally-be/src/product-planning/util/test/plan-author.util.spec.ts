import { planAuthorId } from '../plan-author.util';

describe('planAuthorId: who wrote the idea a plan belongs to', () => {
  it("is the session's creator for an idea a person wrote", () => {
    expect(planAuthorId({ createdBy: 7, source: 'staff' })).toBe(7);
    expect(planAuthorId({ createdBy: 7 })).toBe(7);
  });
  it('is nobody for a PM Agent or Debrief idea, whose session the accepter created', () => {
    expect(planAuthorId({ createdBy: 3, source: 'pm_agent' })).toBeNull();
    expect(planAuthorId({ createdBy: 3, source: 'debrief' })).toBeNull();
  });
  it('reads the stamp first, null included', () => {
    expect(
      planAuthorId({ createdBy: 3, plan: { authorUserId: null } }),
    ).toBeNull();
    expect(
      planAuthorId({
        createdBy: 3,
        plan: { authorUserId: 9 },
        source: 'pm_agent',
      }),
    ).toBe(9);
  });
});

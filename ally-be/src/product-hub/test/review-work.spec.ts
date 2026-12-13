import { NeedsYouService } from '../needs-you/needs-you.service';
import type { ReviewWork } from '../needs-you/review-work';

/** Revamp R7: Needs you adds edits to review and replies, and counts each for the panel. */
describe('Needs you: edits to review and replies (revamp R7)', () => {
  const ME = 1;
  const edit = {
    code: 'OPP-0995',
    title: 'Funder reports',
    ideaId: 'i1',
    section: 'users',
    heading: 'Users and context',
    baseVersion: 4,
    editedBy: 'Kriti',
    proposedAt: '2026-12-11T10:00:00Z',
  };
  const reply = {
    ideaId: 'i2',
    ideaTitle: 'Trainers see who has not started',
    noteId: 'n1',
    kind: 'comment' as const,
    quote: 'no filter',
    from: 'Sandeep',
    text: 'Check Kriti’s cohort filters before we build.',
    at: new Date('2026-12-11T11:00:00Z'),
  };
  const service = () => {
    const store = {
      held: jest.fn(async () => []),
      moves: jest.fn(async () => []),
      updates: jest.fn(async () => []),
      heldCount: jest.fn(async () => 2),
    };
    const review = {
      edits: jest.fn(async () => [edit]),
      replies: jest.fn(async () => [reply]),
      interviewing: jest.fn(async () => [
        { ideaId: 'ready', title: 'Ready idea', updatedAt: new Date() },
        { ideaId: 'busy', title: 'Still asking', updatedAt: new Date() },
      ]),
    } as unknown as ReviewWork;
    const pieces = {
      opportunityPending: jest.fn(async (id: string) => id === 'ready'),
    };
    const day = 86_400_000;
    const opp = (over: Record<string, unknown>) => ({
      code: 'OPP-1',
      ideaId: 'i',
      title: 'T',
      imported: false,
      stage: 'to_build',
      stageSince: new Date(Date.now() - 20 * day),
      leader: null,
      owner: { userId: ME, name: 'Me' },
      youChoose: false,
      becameAt: new Date(),
      ...over,
    });
    const opportunities = {
      feed: jest.fn(async () => ({
        items: [
          opp({ code: 'OPP-OLD' }),
          opp({ code: 'OPP-NEW', stageSince: new Date(Date.now() - 3 * day) }),
          opp({ code: 'OPP-THEIRS', leader: { userId: 9, name: 'Ravi' } }),
          opp({
            code: 'OPP-LED',
            leader: { userId: ME, name: 'Me' },
            owner: { userId: 9 },
          }),
          opp({ code: 'OPP-BUILD', stage: 'accepted' }),
          opp({ code: 'OPP-IMPORTED', imported: true }),
        ],
      })),
    };
    const s = new NeedsYouService(
      store as never,
      {} as never,
      {} as never,
      pieces as never,
      { hasToggle: jest.fn(async () => true) } as never,
      {} as never,
      undefined,
      opportunities as never,
      review,
    );
    return { s, review };
  };

  it('lists the edits and replies waiting on me', async () => {
    const { s, review } = service();
    const out = await s.list(ME);
    expect(out.edits).toEqual([edit]);
    expect(out.replies).toEqual([reply]);
    expect(review.edits).toHaveBeenCalledWith(ME);
  });

  it('counts each kind for the panel, and all of them in the total', async () => {
    const { s } = service();
    expect(await s.count(ME)).toEqual({
      count: 7,
      questions: 2,
      edits: 1,
      replies: 1,
      ready: 1,
      stuck: 2,
    });
  });

  it('lists my ready ideas, and my To build Opportunities past the stuck limit (revamp R8)', async () => {
    const { s } = service();
    const out = await s.list(ME);
    expect(out.ready.map((r) => r.ideaId)).toEqual(['ready']);
    expect(out.stuck.map((o) => o.code)).toEqual(['OPP-OLD', 'OPP-LED']);
    expect(out.stuck[0].days).toBe(20);
  });
});

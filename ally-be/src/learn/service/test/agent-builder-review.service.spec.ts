import { AgentBuilderReviewService } from '../agent-builder-review.service';

describe('AgentBuilderReviewService', () => {
  const statesWarning = {
    field: 'states',
    severity: 'warning',
    problem: 'There are no states for the client to move through.',
  };
  const titleWarning = {
    field: 'title',
    severity: 'warning',
    problem: 'The title names a different town.',
  };

  const serviceAnswering = (consistency: unknown) => {
    const generateContentFromPrompt = jest.fn(async (code: string) =>
      code === 'agent_builder_consistency_review'
        ? consistency
        : { problems: [], triggerWarningIds: [] },
    );
    return new AgentBuilderReviewService(
      { generateContentFromPrompt } as any,
      { find: jest.fn().mockResolvedValue([]) } as any,
    );
  };

  it('does not report missing states for a roleplay built without them', async () => {
    const service = serviceAnswering({
      problems: [statesWarning, titleWarning],
    });

    const review = await service.review({
      plan: { moments: ['Admits the shame'] },
      roleplay: { title: 'Arjun', states: [] } as any,
    });

    expect(review.problems.map((p) => p.field)).toEqual(['title']);
  });

  it('keeps state problems when the roleplay has states', async () => {
    const service = serviceAnswering({ problems: [statesWarning] });

    const review = await service.review({
      plan: { moments: ['Admits the shame'] },
      roleplay: {
        title: 'Arjun',
        states: [{ name: 'Guarded', description: 'Closed off' }],
      } as any,
    });

    expect(review.problems.map((p) => p.field)).toEqual(['states']);
  });
});

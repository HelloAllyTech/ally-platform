import { CopilotGatewayService } from '../copilot-gateway.service';

/**
 * The setup's open question is the planner's to ask only while the setup still needs it. On a
 * live bot a rename came back with "How should it sound?" under it, as if setup had restarted.
 */
describe('the open setup question the planner is given', () => {
  const gateway = new (CopilotGatewayService as any)() as any;
  const claims = { chatbotId: 'bot-1', userId: 2 };
  const next = {
    id: 'tone',
    label: 'Tone',
    ask: 'How should it sound?',
    position: 5,
    total: 9,
  };
  const deps = (stage: string, live: boolean) => ({
    interview: {
      snapshot: async () => ({
        state: {
          started: true,
          finished: false,
          stage,
          next,
          essentials: [],
          templateQuestions: [],
          deeper: [],
        },
      }),
    },
    registry: { isLive: async () => live },
  });

  it('is the next question while the setup still needs answers', async () => {
    const view = await gateway.interviewView(deps('essentials', false), claims);
    expect(view.open.question_id).toBe('tone');
  });

  it('is nothing once only optional questions are left', async () => {
    expect(
      await gateway.interviewView(deps('deeper', false), claims),
    ).toBeNull();
  });

  it('is nothing on a bot that is live', async () => {
    expect(
      await gateway.interviewView(deps('essentials', true), claims),
    ).toBeNull();
  });
});

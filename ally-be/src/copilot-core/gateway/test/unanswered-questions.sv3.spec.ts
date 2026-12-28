import { COPILOT_LOOK_TOOLS } from '../copilot-gateway.service';
import { CopilotGatewayService } from '../copilot-gateway.service';
import { COPILOT_TOOL_ACTIONS } from 'src/chatbot/access/permission/action-catalogue';

// SV3-32 (E-30b): "what couldn't it answer?" gets the questions, not only a count.
describe('SV3-32 unanswered_questions', () => {
  it('is a look tool anyone who can read the bot may use', () => {
    expect(COPILOT_LOOK_TOOLS).toContain('unanswered_questions');
    expect(
      (COPILOT_TOOL_ACTIONS as Record<string, string>).unanswered_questions,
    ).toBe('bot.read');
  });

  it('lists the real questions, most asked first, and where they are answered', async () => {
    const gateway = Object.create(
      CopilotGatewayService.prototype,
    ) as CopilotGatewayService;
    const deps = {
      access: { assertMember: jest.fn() },
      gaps: {
        list: jest.fn(async () => [
          { id: 'a', kind: 'real', question: 'Is the camp free?', count: 2 },
          { id: 'b', kind: 'predicted', question: 'Made up?', count: 0 },
          {
            id: 'c',
            kind: 'real',
            question: 'Which tablet for fever?',
            count: 5,
          },
        ]),
      },
    };
    const out = await (gateway as any).unansweredQuestions(deps, {
      chatbotId: 'b1',
      userId: 7,
    });
    expect(out.total).toBe(2);
    expect(out.questions.map((q: any) => q.question)).toEqual([
      'Which tablet for fever?',
      'Is the camp free?',
    ]);
    expect(out.where).toContain('Questions it can’t answer yet');
  });
});

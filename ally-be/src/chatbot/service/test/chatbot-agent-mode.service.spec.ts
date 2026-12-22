import { withoutStopLine } from '../../safety/chat-notice';
import { DEFAULT_WHATSAPP_SETTINGS } from 'src/whatsapp/type/whatsapp-settings.type';
import { WaHandledBy } from 'src/whatsapp/enum/whatsapp.enum';
import { AgentRuntimeUsed } from '../../enum/chatbot.enum';
import { ChatbotService } from '../chatbot.service';
import { buildChatbotService } from './chatbot-service.fixtures';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: { getUserId: () => 7, getExecutionId: () => undefined },
}));

/**
 * The agent on the chatbot API (Agents v2): Preview reports what the agent understood the message
 * to be.
 */
describe('ChatbotService and Agent mode', () => {
  let respond: jest.Mock;
  let service: ChatbotService;

  beforeEach(() => {
    ({ service, respond } = buildChatbotService());
  });

  describe('Preview', () => {
    it('reports the turn type the agent understood', async () => {
      respond.mockResolvedValue({
        handledBy: WaHandledBy.RAG,
        body: 'Hi there!',
        citations: [],
        isWelcome: true,
        retrievalMeta: { turn_type: 'smalltalk' },
        turnType: 'smalltalk',
        agent: {
          runtime: AgentRuntimeUsed.V2,
          runId: 'run-1',
          conversationId: 'preview-x',
          trace: [],
        },
      });
      const result = await service.test('bot-1', { message: 'hi' });
      expect(result.turnType).toBe('smalltalk');
      // An empty chat stands for a new person: the agent's hello gets the notice too.
      // Stage 4: the fixed start notice (an AI and people may read this chat) comes first.
      expect(result.reply).toBe(
        // TF1 P3: no "Reply STOP" in Try it's notice.
        `Hi there!\n\nYou are chatting with an AI bot. The AI and people at Ally FAQ may read this chat.\n${withoutStopLine(DEFAULT_WHATSAPP_SETTINGS.disclaimerText)}`,
      );
      expect(respond.mock.calls[0][0].isFirstMessage).toBe(true);
    });

    it('FX15 D-8: a run that compares answers gets the reply without the start notice', async () => {
      const result = await service.test('bot-1', { message: 'hi' }, undefined, {
        withoutNotice: true,
      });
      // The body alone: no "You are chatting with an AI bot…".
      expect(result.reply).toBe('Ally trains counsellors.');
      expect(respond.mock.calls[0][0].isFirstMessage).toBe(true);
    });

    it('is not a first message once the chat has history', async () => {
      await service.test('bot-1', {
        message: 'and then?',
        history: [{ role: 'user', content: 'hi' }],
      });
      expect(respond.mock.calls[0][0].isFirstMessage).toBe(false);
    });

    it('reports no turn type when the agent did not answer', async () => {
      const result = await service.test('bot-1', { message: 'q' });
      expect(result.turnType).toBeNull();
    });
  });
});

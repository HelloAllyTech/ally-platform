import { composeReply } from '../../../whatsapp/util/reply-composer';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { AgentRunResponse } from '../../../ai/dto/knowledge.dto';
import { PREVIEW_CHANNEL } from '../chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

/**
 * RX1 B8: Try it, the drawer and Edit's Test column show a reply the way the bot page does, with
 * the sources as chips, so the reply text never carries WhatsApp's plain-text "Sources:" footer.
 * A hand-typed or copilot passage ("Typed by hand") is never named as a source on any channel.
 */
describe('RX1 B8: sources in previews and hand-typed passages', () => {
  const settings = {
    ...DEFAULT_WHATSAPP_SETTINGS,
    retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
  };
  const AGENT_ANSWER = {
    ...ANSWER,
    turn_type: 'question',
    run_id: 'run-1',
    runtime: 'v2',
    trace: [],
  } satisfies AgentRunResponse;

  it('a preview reply has no "Sources:" footer and keeps its citations', async () => {
    const engine = makeEngine({
      aiService: engineAiService(ANSWER, AGENT_ANSWER),
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      replyService: { match: jest.fn().mockResolvedValue(null) },
    });
    const decision = await engine.respond({
      chatbot: chatbotFixture(),
      settings,
      text: 'what are your fees?',
      history: [],
      sender: { externalId: 'test:1', label: 'test console' },
      channel: PREVIEW_CHANNEL,
      conversationId: 'preview-1',
    });
    expect(decision.body).not.toContain('Sources:');
    expect(decision.citations?.length).toBeGreaterThan(0);
  });

  it('WhatsApp never lists "Typed by hand" as a source', () => {
    const body = composeReply({
      intent: 'answer',
      answer: 'The next camp is on Sunday 17 January.',
      declineText: 'Sorry.',
      citations: [
        { document_title: 'Typed by hand', section_path: '' },
        { document_title: 'Camp schedule', page_from: 1 },
      ] as never,
      maxAnswerChars: 1000,
      maxReplyChars: 1500,
      maxCitations: 3,
    });
    expect(body).toContain('Camp schedule');
    expect(body).not.toMatch(/Typed by hand/i);
  });

  it('a reply cited only from a hand-typed passage gets no footer at all', () => {
    const body = composeReply({
      intent: 'answer',
      answer: 'The next camp is on Sunday 17 January.',
      declineText: 'Sorry.',
      citations: [{ document_title: 'Typed by hand' }] as never,
      maxAnswerChars: 1000,
      maxReplyChars: 1500,
      maxCitations: 3,
    });
    expect(body).toBe('The next camp is on Sunday 17 January.');
  });
});

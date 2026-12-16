import { AI_TASK_REGISTRY } from '../../../llm/constants/ai-task-registry.constants';
import { KNOWLEDGE_PROMPT_CODES } from '../chatbot-engine.service';

/**
 * SF1: every ally-ai knowledge prompt the registry names is sent with the chat's request. ally-ai
 * uses a prompt's Skills Store text only when the request carries it; one left out falls back to
 * its local default silently, so an edit to it never reaches a reply. The risk policy's describe
 * and subject prompts were left out from RX1 to SF1.
 */
describe('the knowledge prompts sent to ally-ai', () => {
  const named = AI_TASK_REGISTRY.map((row) => row.promptOverride).filter(
    (code): code is string =>
      typeof code === 'string' && code.startsWith('ally_ai_knowledge_'),
  );

  it.each([...new Set(named)])('%s is sent', (code) => {
    expect(KNOWLEDGE_PROMPT_CODES).toContain(code);
  });
});

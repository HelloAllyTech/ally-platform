/**
 * MESH1: where each Assistants job sits in a bot's life, for Assistants admin → Models &
 * routing. Display only; routing never reads it.
 */
export type RouterStage =
  | 'building'
  | 'answering'
  | 'safety'
  | 'after'
  | 'testing';

const EXPLICIT: Record<string, RouterStage> = {
  'whatsapp-agent-step': 'answering',
  'whatsapp-answer': 'answering',
  'whatsapp-translate-query': 'answering',
  'knowledge-search-embedding': 'answering',
  'whatsapp-voice-note-transcribe': 'answering',
  'exact-answers-match': 'answering',
  'session-library-suggest': 'answering',
  'output-screen': 'safety',
  'helper-fact-check': 'answering',
  'helper-translate': 'answering',
  'helper-tone': 'answering',
  'helper-summarise': 'after',
  'apply-safety-judge': 'safety',
  'safety-rule-judge': 'safety',
  'chatbot-memory-check': 'after',
  'chatbot-conversation-summary': 'after',
  'checkup-judge': 'testing',
  'checkup-questions': 'testing',
  'copilot-eval-judge': 'testing',
  'model-call-judge': 'testing',
};

export const routerStage = (jobId: string): RouterStage => {
  if (EXPLICIT[jobId]) return EXPLICIT[jobId];
  if (jobId.startsWith('whatsapp-crisis-')) return 'safety';
  if (jobId.startsWith('practice-step-')) return 'answering';
  return 'building';
};

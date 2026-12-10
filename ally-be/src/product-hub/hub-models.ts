/**
 * Chunk 10q, Google models only in the product (owner, 12-10). Every Product Hub model call names
 * one of these, so it beats a prompt row's model and the platform's FAST tier (which is OpenAI):
 *
 *  - DRAFTER: the interview's question drafters and researchers, the composer's classifier and
 *    agent, capture's "what I understood", the Hub agent and the old Roadmap grader.
 *  - CRITIC: the grading judge, a different model from the drafter (independence by model now
 *    that both are Google; ally-ai's `critic_independence: model`).
 *  - BACKUP: the one retry, also Google. Calls through LlmCompletionService name their model and
 *    have no tier, so a failure never falls back to the OpenAI tier.
 *
 * Gemini 3 and later reject a custom temperature: none of these calls sends one.
 */
export const HUB_GOOGLE_MODELS = {
  DRAFTER: 'gemini-3-flash-preview',
  CRITIC: 'gemini-2.5-flash',
  BACKUP: 'gemini-2.5-flash',
} as const;

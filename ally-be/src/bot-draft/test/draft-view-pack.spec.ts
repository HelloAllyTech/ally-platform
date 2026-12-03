import { SafetyPackId } from '../enum/bot-draft.enum';
import { draftView } from '../service/bot-draft-view';

/**
 * FX1 N21 (TF2): setup writes the pack to the chatbot before the draft's own column, so step 6 said
 * "follows its safety rules" without naming the Mental health or Legal and financial pack.
 */
describe('the pack step 6 names', () => {
  const draft = (safetyPackId: SafetyPackId, safetyPack: string | null) =>
    ({
      id: 'd1',
      draftConfig: { safetyPackId },
      safetyPack,
      conversation: {},
      source: {},
      events: [],
      transcript: [],
    }) as never;

  it('is on as soon as a pack is chosen for the business', () => {
    const view = draftView(draft(SafetyPackId.MENTAL_HEALTH, null));
    expect(view.safety).toMatchObject({ on: true });
    expect(view.safety?.name).toBeTruthy();
  });

  it('Standard waits for the draft to say so, as before', () => {
    expect(draftView(draft(SafetyPackId.STANDARD, null)).safety?.on).toBe(
      false,
    );
  });
});

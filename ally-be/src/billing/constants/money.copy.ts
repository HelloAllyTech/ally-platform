/**
 * FX2 D2/D4 wording for who may see and move money (TEXTS-FX2.md T5-T9). The creator sees
 * dollars; other owners see a budget status; editors, responders and viewers see no budget.
 */
// COPY: needs approval
export const MONEY_COPY = {
  /** T5: anyone but the account that pays, opening Plan and credits. */
  notAPayer:
    'Plan and credits is for the person who pays for these assistants.',
  /** T6: an editor, responder or viewer asking for an assistant's budget. */
  notForYou: "Only this assistant's owners can see its budget.",
  /** T7: an owner who isn't the creator trying to move money. */
  onlyCreator: (creator: string) =>
    `Only ${creator} can change this assistant's budget. Ask ${creator} to add more.`,
  /** T8: beside the budget status a co-owner sees. */
  askCreator: (creator: string) => `Ask ${creator} to add more.`,
  /** When the creator's name is unknown. */
  theCreator: 'the person who created this assistant',
} as const;

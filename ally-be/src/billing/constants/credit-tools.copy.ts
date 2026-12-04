/** FX2 D3 wording for Ally admins' credit tools (TEXTS-FX2.md T10-T17). */
// COPY: needs approval
export const CREDIT_TOOLS_COPY = {
  /** T10 */
  onlyGrants: 'Only a grant or a monthly renewal can be reversed.',
  /** T11 */
  alreadyReversed: 'This grant has already been reversed in full.',
  /** T12 */
  nothingUnused:
    'Nothing of this grant is unused: the free balance is $0. Lower a budget first, or use an adjustment.',
  /** T13 */
  alreadySuspended: 'This account is already suspended.',
  /** T14 */
  notSuspended: "This account isn't suspended.",
  /** T15 */
  dayOfMonth:
    'Choose a day from 1 to 31. In shorter months it renews on the last day.',
  /** T16 */
  noRenewal: 'This account has no monthly renewal running.',
  /** T17: what the builder sees beside a renewal in their grant history. */
  renewalOwnerNote: 'Monthly top-up from Ally',
} as const;

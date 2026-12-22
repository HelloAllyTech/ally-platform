/**
 * One row of Home's list for a kind that is decided in Decisions: its tag, a count line, where.
 * (12-22: Home no longer lists what needs you; the type stays for `HomeNeeds`'s optional groups.)
 */
export interface DecisionGroup {
  tag: string;
  tone: string;
  label: string;
  n: number;
  to: string;
}

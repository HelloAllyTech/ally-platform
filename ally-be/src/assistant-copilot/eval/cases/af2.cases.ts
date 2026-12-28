import type { CopilotEvalCase } from '../type/copilot-eval.type';
import { af1CaseFromFile, type Af1CaseFile } from './af1.cases';
import * as lists from './af2/af2-cases-lists.json';
import * as page from './af2/af2-cases-page.json';
import * as skillConsent from './af2/af2-cases-skills-consent.json';
import * as skillHelpline from './af2/af2-cases-skills-helpline-support.json';
import * as skillLanguage from './af2/af2-cases-skills-indic-language-style.json';
import * as skillLists from './af2/af2-cases-skills-list-design.json';
import * as rules from './af2/af2-cases-rules.json';
import * as shelf from './af2/af2-cases-shelf.json';

/**
 * AF2's request set: jobs AF1 could not do, now done by AF2's builder tools. Same shape as
 * AF1's cases (`af1.cases.ts`), ids `af2-`; they run in the yardstick's pool beside AF1's, which
 * stay as they were (AF1's floor is recorded on them).
 */
const FILES = [
  lists,
  page,
  rules,
  shelf,
  // AF2 Part D: the skills' test packs.
  skillHelpline,
  skillLists,
  skillConsent,
  skillLanguage,
] as unknown as {
  cases?: Af1CaseFile[];
}[];

export const AF2_CASES: CopilotEvalCase[] = FILES.flatMap(
  (file) => file.cases ?? [],
).map(af1CaseFromFile);

export const isAf2CaseId = (id: string): boolean => id.startsWith('af2-');

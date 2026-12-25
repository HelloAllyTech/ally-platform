import { FC } from "react";

import { Accordion } from "@ally-ui-mono/design-system";
import { en } from "@constants";

const FAQ_KEYS = [
  "faqWhat",
  "faqModes",
  "faqTrivial",
  "faqFixNow",
  "faqMultiRepo",
  "faqRelease",
  "faqReview",
  "faqEscalation",
  "faqRepos",
  "faqCost",
  "faqOff",
] as const;

/**
 * "About me" — the old FAQ, asked in the second person and answered in the
 * first, so reading it feels like asking a colleague how they work.
 *
 * Rendered in the side panel behind the header's help button since
 * 2026-10-13. It was a tab before that, and before that sat at the top of the
 * page while off duty and at the bottom while on — reference material read
 * once, given the same weight as the work. The panel supplies the heading.
 */
export const AboutAgent: FC = () => (
  <div className="max-w-3xl">
    <Accordion
      items={FAQ_KEYS.map(key => ({
        value: key,
        title: en.bugHunter[`${key}Title`],
        content: <p>{en.bugHunter[`${key}Body`]}</p>,
      }))}
    />
  </div>
);

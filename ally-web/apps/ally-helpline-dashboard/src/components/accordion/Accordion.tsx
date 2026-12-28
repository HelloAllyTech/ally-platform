import { FC } from "react";

import { Accordion as DsAccordion } from "@ally-ui-mono/design-system";

import { AccordionProps } from "./types";

const Accordion: FC<AccordionProps> = ({ children, defaultExpanded, title, titleIcon }) => {
  const TitleIcon = titleIcon?.icon;
  return (
    <DsAccordion
      defaultValue={defaultExpanded ? "item" : undefined}
      items={[
        {
          value: "item",
          title: (
            <span className="flex items-center gap-ds-4">
              {TitleIcon && <TitleIcon className="h-6 w-6" />}
              <span className="ds-type-label text-ds-ink">{title}</span>
            </span>
          ),
          content: <div className="flex flex-col gap-ds-2">{children}</div>,
        },
      ]}
    />
  );
};

export default Accordion;

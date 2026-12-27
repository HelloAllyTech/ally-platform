import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";

import { homeCopy } from "../copy";
import { NewOpportunityPanel } from "./NewOpportunityPanel";

/**
 * "Full Opportunity" at the top right of Home (owner, 12-22): opens the interview straight away,
 * in a side panel, the AI's opening question first.
 */
export const NewOpportunityButton: React.FC = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setOpen(true)}
        data-testid="full-opportunity"
      >
        {homeCopy.fullOpportunity.button}
      </Button>
      {open && <NewOpportunityPanel onClose={() => setOpen(false)} />}
    </>
  );
};

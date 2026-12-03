import React from "react";

import { IdeaCaptureLauncher } from "@components/idea-capture/IdeaCapture";

/**
 * The header's way to add an idea: the one shared idea-capture button, the same mic-bulb as the
 * phone bar. Save makes the private draft and opens it; the draft and its code exist as soon
 * as there are words (§4.2).
 *
 * Report a bug used to be a second icon here. It moved to the sidebar's quick actions on 2026-12-03
 * (beside notifications and the light/dark switch), so it is on every screen, not only the Roadmap's.
 */
export const NewIdeaButton: React.FC<{
  /** False where the page has its own "Start new draft" button (My drafts): nothing is drawn. */
  withIdea?: boolean;
}> = ({ withIdea = true }) => {
  if (!withIdea) return null;
  return (
    <span className="inline-flex items-center gap-1">
      <IdeaCaptureLauncher />
    </span>
  );
};

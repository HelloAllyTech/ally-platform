import { useCallback } from "react";

import { useMarkChecklistMutation } from "@api";

/**
 * UX3: the checklist ticks from the owner's own actions. Returns a function that tells it the
 * owner shared the link (Copy link, Share on WhatsApp, the QR code) or said what it learned looks
 * right. Only for people who can change the assistant; a failure is quiet, because what the
 * owner did (copying, sharing) already happened.
 */
export const useChecklistMark = (botId: string | undefined, canEdit: boolean) => {
  const [mark] = useMarkChecklistMutation();
  return useCallback(
    (which: "shared" | "learned_checked") => {
      if (!botId || !canEdit) return;
      void mark({ id: botId, mark: which });
    },
    [botId, canEdit, mark],
  );
};

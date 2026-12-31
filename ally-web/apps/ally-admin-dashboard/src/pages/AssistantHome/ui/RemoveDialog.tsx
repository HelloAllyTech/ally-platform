import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { useArchiveChatbotMutation } from "@api";

import { fill, HOME } from "../copy";
import { Sheet } from "./Sheet";

const t = HOME.overview;

/**
 * Asks before an assistant is removed (archived): what stops, and that its conversations are
 * kept. Used on the assistant's Overview and on its card in the assistants list. Keep it is the
 * safe choice, so it takes focus first; while the request runs, Remove can't be sent twice.
 */
export const RemoveDialog: React.FC<{
  bot: { id: string; name: string };
  onClose: () => void;
  onRemoved?: () => void;
}> = ({ bot, onClose, onRemoved }) => {
  const [archive, { isLoading }] = useArchiveChatbotMutation();
  const [failed, setFailed] = useState(false);
  const title = fill(t.removeTitle, { name: bot.name });

  const remove = async () => {
    setFailed(false);
    try {
      await archive(bot.id).unwrap();
      onClose();
      onRemoved?.();
    } catch {
      setFailed(true);
    }
  };

  return (
    <Sheet side="center" label={title} onClose={onClose} testId="remove-dialog">
      <div className="ally-remove">
        <h2 className="ally-heading">{title}</h2>
        <p className="ds-type-body-compact">{t.removeBody}</p>
        {failed && (
          <p className="ds-type-body-compact ally-remove__error" role="alert">
            {t.removeFailed}
          </p>
        )}
        <div className="ally-remove__actions">
          <Button variant="secondary" type="button" onClick={onClose}>
            {t.removeKeep}
          </Button>
          <Button variant="danger" type="button" disabled={isLoading} onClick={() => void remove()}>
            {t.removeConfirm}
          </Button>
        </div>
      </div>
    </Sheet>
  );
};

import { FC, useMemo } from "react";

import { differenceInMinutes } from "date-fns";
import { useTranslation } from "react-i18next";

import { Button, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { AddIcon, PencilIcon } from "@src/assets";
import { AddReviewNoteProps } from "@src/components/add-review-note/types";

const AddReviewNote: FC<AddReviewNoteProps> = ({
  note,
  isEditable = false,
  onEditNote,
  onAddNote,
  isEdited = false,
  reviewCreatedAt,
}) => {
  const { t } = useTranslation();
  const timeDiff = useMemo(() => {
    return differenceInMinutes(new Date(), new Date(reviewCreatedAt));
  }, [reviewCreatedAt]);

  const getActionComponent = () => {
    if (!note || note.length === 0) {
      return (
        <TooltipProvider>
          <Tooltip label={t("review.details.addNote")}>
            <Button
              variant="secondary"
              size="xs"
              iconOnly
              onClick={onAddNote}
              aria-label={t("review.details.addNote")}
              icon={<AddIcon className="w-2 h-2" />}
            />
          </Tooltip>
        </TooltipProvider>
      );
    }
    if (isEditable) {
      return (
        <TooltipProvider>
          <Tooltip label={t("review.details.editNote")}>
            <Button
              variant="secondary"
              size="xs"
              iconOnly
              onClick={onEditNote}
              aria-label={t("review.details.editNote")}
              icon={<PencilIcon className="w-2 h-2" />}
            />
          </Tooltip>
        </TooltipProvider>
      );
    }
    return null;
  };

  return (
    <div
      className={`flex flex-col gap-1 ${(note && note.length > 0) || timeDiff < 10 ? "bg-ds-warning-bg p-4 border-l-[1px] border-l-ds-warning" : "bg-white"} `}
    >
      {(timeDiff < 10 || (note && note.length > 0)) && (
        <div className="flex items-center gap-2.5">
          <div className="text-base text-ds-warning leading-5 font-tertiary tracking-[2px]">
            {t("review.details.noteLabel")}
          </div>
          {getActionComponent()}
        </div>
      )}
      {note && note.length > 0 && (
        <div className="text-base text-ds-ink leading-4 font-primary break-words">
          {note}{" "}
          {isEdited && (
            <span className="text-xs text-typography-800 leading-5">
              {t("review.details.editedLabel")}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default AddReviewNote;

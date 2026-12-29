import { FC, ReactNode } from "react";

import { toast } from "sonner";

import { Button as DsButton, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { Button } from "@components";
import { ButtonVariant } from "@components/types";
import { en } from "@constants";

/** What the back link leads to, by the kind of thing being edited. */
const backPlace = (type: HeaderProps["type"]): string =>
  type === "Track" ? "Courses" : type === "Case" ? "Cases" : en.simulation.rolePlays;

interface HeaderProps {
  isValid: boolean;
  onBack: () => void;
  onSaveDraft?: () => Promise<any[]>;
  onPublish?: () => void;
  onPreview?: () => void;
  isPublishing?: boolean;
  title: string;
  showPreview?: boolean;
  type?: "Simulation" | "Track" | "Case";
  /**
   * Extra controls, rendered before Save. Optional and additive: a page that has an action of its
   * own (CreateTrack's "Ask Copilot") puts it here instead of absolutely positioning it over the
   * header, which collided with the row's own wrapping at narrow widths.
   */
  extraActions?: ReactNode;
  /**
   * A line under the action buttons, right-aligned with them — CreateTrack's "N issues to fix
   * before publishing". It lives inside the row so it can never cover the buttons: positioned
   * over the header from outside at a fixed offset, it sat on top of Save and Publish at every
   * desktop width and swallowed their clicks.
   */
  actionsFooter?: ReactNode;
  /**
   * The admin may open this item but not change it (a Create toggle is off).
   * Save and Publish are replaced by this notice, which says why and who to
   * ask; ally-be refuses the writes regardless.
   */
  viewOnly?: { title: string; subtitle: string };
}

export const Header: FC<HeaderProps> = ({
  isValid,
  onBack,
  onSaveDraft,
  onPublish,
  onPreview,
  isPublishing = false,
  title,
  showPreview = true,
  type,
  extraActions,
  actionsFooter,
  viewOnly,
}) => {
  const handleSaveDraft = async () => {
    const response = await onSaveDraft();
    if (response) {
      toast.success(`${type} changes saved successfully!`);
    }
  };

  const publishButton = (
    <Button
      variant={ButtonVariant.PRIMARY}
      onClick={onPublish}
      disabled={!isValid || isPublishing}
      className="px-4 py-1 h-[40px] text-white"
    >
      {isPublishing ? en.simulation.publishing : en.simulation.publish}
    </Button>
  );
  const previewButton = (
    <Button
      variant={ButtonVariant.TEXT}
      onClick={onPreview}
      disabled={!isValid}
      className={`${isValid ? "text-primary-500" : "text-typography-600 cursor-not-allowed"}`}
    >
      {en.simulation.preview}
    </Button>
  );

  return (
    <>
      {/* A way back, not a second breadcrumb: the shell's trail above the page already names where
          this is and the heading below names the page, so the title is not repeated here. */}
      <div className="flex items-center px-0 md:px-2 pt-2 md:pt-4 pb-1 gap-2">
        <DsButton variant="link" size="sm" onClick={onBack}>
          {en.simulation.backTo(backPlace(type))}
        </DsButton>
      </div>
      <div className="flex flex-wrap md:flex-nowrap gap-x-4 gap-y-2 items-center justify-between w-full px-0 md:px-2 pb-2 md:min-h-[80px] relative">
        <h1 className="min-w-0 text-xl md:text-2xl text-typography-900 md:whitespace-nowrap">
          {title}
        </h1>
        {viewOnly ? (
          <div
            role="status"
            className="max-w-md rounded border border-border-light bg-background-secondary px-3 py-2 text-sm"
          >
            <p className="font-semibold text-typography-900">{viewOnly.title}</p>
            <p className="text-typography-700">{viewOnly.subtitle}</p>
          </div>
        ) : (
          <div className="flex flex-col items-start md:items-end gap-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {extraActions}
              <Button
                variant={ButtonVariant.TEXT}
                onClick={handleSaveDraft}
                className="px-4 py-1 h-[36px] text-typography-900"
              >
                {en.simulation.save}
              </Button>
              {showPreview &&
                (isValid ? (
                  previewButton
                ) : (
                  <TooltipProvider>
                    <Tooltip label={en.simulation.previewTooltipMessage}>
                      <span>{previewButton}</span>
                    </Tooltip>
                  </TooltipProvider>
                ))}
              {isValid ? (
                publishButton
              ) : (
                <TooltipProvider>
                  <Tooltip label={en.simulation.publishTooltipMessage}>
                    <span>{publishButton}</span>
                  </Tooltip>
                </TooltipProvider>
              )}
            </div>
            {actionsFooter ??
              (isValid ? null : (
                <p
                  data-testid="publish-blocked-hint"
                  className="m-0 max-w-xs text-xs text-typography-600 md:text-right"
                >
                  {en.simulation.publishBlockedHint}
                </p>
              ))}
          </div>
        )}
      </div>
    </>
  );
};

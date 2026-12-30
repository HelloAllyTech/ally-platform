import type { ReactNode } from "react";

import { Button } from "./Button";
import { Image } from "./Image";
import { Dialog } from "./Overlay";
import { TagList, type TagListItem } from "./TagList";
import { Video } from "./Video";

export interface SimulationDetailsAction {
  label: string;
  onClick: () => void;
  /** Disables the button while something it started is under way. */
  loading?: boolean;
}

export interface SimulationDetailsDialogProps {
  open: boolean;
  onClose: () => void;
  /** The dialog's own heading, e.g. "Simulation Preview". */
  heading: string;
  /** The scenario's title. */
  title: string;
  /** The scenario's description, already rendered (it may be rich text). */
  description: ReactNode;
  scenarioLabel?: string;
  coverImageUrl?: string;
  /** Wins over the picture when both are given. */
  coverVideoUrl?: string;
  triggerWarnings?: TagListItem[];
  triggerWarningsLabel?: string;
  /** Shown above the scenario card, e.g. a language picker. */
  extra?: ReactNode;
  /** Both actions are left out of a read-only view. */
  primary?: SimulationDetailsAction;
  secondary?: SimulationDetailsAction;
  closeLabel?: string;
}

const hasText = (value?: string): value is string =>
  typeof value === "string" && value.trim() !== "";

/**
 * What a roleplay scenario is: its cover picture or video, title, description and trigger
 * warnings in a dialog, with optional start/close actions (before a session) or none (reviewing
 * one afterwards).
 */
export function SimulationDetailsDialog({
  open,
  onClose,
  heading,
  title,
  description,
  scenarioLabel = "Scenario:",
  coverImageUrl,
  coverVideoUrl,
  triggerWarnings = [],
  triggerWarningsLabel = "Trigger warnings:",
  extra,
  primary,
  secondary,
  closeLabel,
}: SimulationDetailsDialogProps) {
  const footer =
    primary || secondary ? (
      <>
        {secondary && (
          <Button variant="secondary" onClick={secondary.onClick}>
            {secondary.label}
          </Button>
        )}
        {primary && (
          <Button onClick={primary.onClick} disabled={primary.loading}>
            {primary.label}
          </Button>
        )}
      </>
    ) : undefined;

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!next) onClose();
      }}
      title={heading}
      size="lg"
      footer={footer}
      closeLabel={closeLabel}
    >
      <div className="flex flex-col gap-ds-4">
        {extra}
        <div className="flex flex-col gap-ds-4 rounded-ds-card border border-ds-line p-ds-3">
          <div className="h-48 w-full overflow-hidden rounded-ds-sm bg-ds-sunken">
            {hasText(coverVideoUrl) ? (
              <Video src={coverVideoUrl} alt={title} />
            ) : (
              <Image src={coverImageUrl ?? ""} alt={title} />
            )}
          </div>
          <div className="flex flex-col gap-ds-3">
            <h3 className="ds-type-h4">{title}</h3>
            <div>
              <h4 className="ds-type-label">{scenarioLabel}</h4>
              {description}
            </div>
            {triggerWarnings.length > 0 && (
              <div className="flex flex-col gap-ds-1">
                <div className="ds-type-label">{triggerWarningsLabel}</div>
                <TagList
                  items={triggerWarnings}
                  size="md"
                  maxVisible={20}
                  aria-label={triggerWarningsLabel}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

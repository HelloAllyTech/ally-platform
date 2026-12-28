import { FC } from "react";

import { Loader2, Pause, Play } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@ally-ui-mono/design-system";

import { useDescriptionNarration } from "./useDescriptionNarration";

interface DescriptionNarrationButtonProps {
  /** Narration of the description; absent until it has been generated, and then nothing renders. */
  audioUrl?: string | null;
}

/** "Listen to description": play / pause for the role-play description narration. */
export const DescriptionNarrationButton: FC<DescriptionNarrationButtonProps> = ({ audioUrl }) => {
  const { t } = useTranslation();
  const { status, toggle } = useDescriptionNarration(audioUrl);
  if (!audioUrl) return null;

  const label =
    status === "playing"
      ? t("learn.scenario.narration.pause", "Pause")
      : status === "paused"
        ? t("learn.scenario.narration.resume", "Resume")
        : t("learn.scenario.narration.listen", "Listen to description");
  const Icon = status === "loading" ? Loader2 : status === "playing" ? Pause : Play;

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant="secondary"
        data-testid="description-narration-button"
        data-state={status}
        aria-label={label}
        onClick={toggle}
        disabled={status === "loading"}
        icon={
          <Icon
            aria-hidden="true"
            className={`h-4 w-4 ${status === "loading" ? "animate-spin" : ""}`}
          />
        }
      >
        {label}
      </Button>
      {status === "error" && (
        <span role="alert" className="font-primary text-xs text-red-600">
          {t(
            "learn.scenario.narration.error",
            "Audio couldn't be played. You can still read the description.",
          )}
        </span>
      )}
    </div>
  );
};

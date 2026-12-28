import { FC, useEffect, useState } from "react";

import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@ally-ui-mono/design-system";
import { Focus, PauseIcon, ResumeIcon, StopIcon, Warning } from "@assets";
import { ButtonGroup } from "@components";

import { CallControlsProps } from "../types";

const CallControls: FC<CallControlsProps> = ({
  isFocusMode,
  isPaused,
  isEndSessionDisabled,
  isFocusButtonDisabled,
  isPauseTranscriptionDisabled,
  onEndSessionClick,
  onFocusButtonClick,
  onPauseTranscriptionClick,
  showEndSession,
  showFocusButton,
  showPauseTranscription,
}) => {
  const { t } = useTranslation();
  const [isMuteTooltipOpen, setIsMuteTooltipOpen] = useState(true);

  useEffect(() => {
    setIsMuteTooltipOpen(isPaused);
  }, [isPaused]);

  const callButtonList = [
    {
      action: onPauseTranscriptionClick,
      isActive: isPaused,
      isDisabled: isPauseTranscriptionDisabled,
      leftIcon: isPaused ? <ResumeIcon /> : <PauseIcon />,
      show: showPauseTranscription,
      text: isPaused
        ? t("audioCall.controls.resumeTranscription")
        : t("audioCall.controls.pauseTranscription"),
    },
    {
      action: () => onFocusButtonClick(!isFocusMode),
      isActive: isFocusMode,
      isDisabled: isFocusButtonDisabled,
      leftIcon: <Focus className={isFocusMode ? "" : "[&_path]:fill-ds-immersive-ink"} />,
      show: showFocusButton,
      text: isFocusMode ? t("audioCall.controls.focused") : t("audioCall.controls.focus"),
    },
    {
      action: onEndSessionClick,
      isActive: false,
      isDisabled: isEndSessionDisabled,
      leftIcon: <StopIcon />,
      show: showEndSession,
      text: t("audioCall.controls.endSession"),
    },
  ];
  const showMuteTooltip =
    isPaused && showPauseTranscription && !isPauseTranscriptionDisabled && isMuteTooltipOpen;

  return (
    <div className="z-10 absolute bottom-10 w-full flex flex-col items-center gap-4 pt-[100px]">
      <div className="relative">
        <ButtonGroup buttonList={callButtonList} />
        {/* TODO: Reimplement tooltip with Tooltip component */}
        {showMuteTooltip && (
          <div className="flex gap-2 items-center ds-type-caption text-ds-ink bg-ds-surface absolute top-[-64px] left-8 max-w-[300px] rounded-ds-control p-2">
            {t("audioCall.controls.muteTooltip")}
            <Button
              variant="ghost"
              size="xs"
              iconOnly
              aria-label={t("common.close")}
              onClick={() => setIsMuteTooltipOpen(false)}
              icon={<X className="w-4 h-4 cursor-pointer" />}
            />
            <span className="w-0 h-0 border-l-[8px] border-r-[8px] border-t-[8px] border-l-transparent border-r-transparent border-t-ds-surface absolute bottom-[-8px] sm:left-[10%] md:left-[20%] lg:left-[30%]" />
          </div>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Warning className="[&_path]:fill-ds-immersive-muted" />
        <span className="text-xs text-ds-immersive-ink font-medium">
          {t("audioCall.controls.dataSafe")}
        </span>
      </div>
    </div>
  );
};

export default CallControls;

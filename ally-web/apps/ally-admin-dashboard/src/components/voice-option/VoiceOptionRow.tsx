import { Button } from "@ally-ui-mono/design-system";
import { PauseIcon, PlayIcon } from "@assets";

/**
 * One voice in a picker, with the control that auditions it.
 *
 * A trainer choosing a voice cannot tell Anushka from Priya by name, so the
 * list has to be playable in place — the choice is made by ear, before
 * committing, not after ("Sample strategies before committing to one").
 *
 * `VoiceAuditionButton` is the same control, used as the trailing control of a
 * library Dropdown row in the character side panel.
 */

export interface VoiceOptionRowProps {
  option: { value: string; label: string };
  onSelect: (value: string) => void;
  isSelected: boolean;
  isPlaying: boolean;
  isLoading: boolean;
  onPlay: (voiceId: string) => void;
  onPause: () => void;
}

export interface VoiceAuditionButtonProps {
  label: string;
  isPlaying: boolean;
  isLoading: boolean;
  onPlay: () => void;
  onPause: () => void;
}

/** The play / stop / loading control that auditions one voice. */
export const VoiceAuditionButton = ({
  label,
  isPlaying,
  isLoading,
  onPlay,
  onPause,
}: VoiceAuditionButtonProps) =>
  isLoading ? (
    <div
      className="w-5 h-5 border-2 border-gray-300 border-t-typography-800 rounded-full animate-spin"
      aria-label="Loading preview"
    />
  ) : isPlaying ? (
    <Button
      variant="ghost"
      size="sm"
      iconOnly
      onClick={onPause}
      aria-label={`Stop ${label}`}
      icon={<PauseIcon className="w-5 h-5" />}
    />
  ) : (
    <Button
      variant="ghost"
      size="sm"
      iconOnly
      onClick={onPlay}
      aria-label={`Play ${label}`}
      icon={<PlayIcon className="w-5 h-5" />}
    />
  );

export const VoiceOptionRow = ({
  option,
  onSelect,
  isSelected,
  isPlaying,
  isLoading,
  onPlay,
  onPause,
}: VoiceOptionRowProps) => {
  // An empty value is the "clear / remove voice" action, not a voice — there is
  // nothing to audition.
  const isClearOption = !option.value;

  return (
    <div
      className={`px-3 py-2 text-sm flex items-center justify-between gap-2 cursor-pointer transition-colors ${
        isSelected
          ? "bg-primary-50 text-primary font-medium"
          : "text-typography-900 hover:bg-background-secondary"
      }`}
      onClick={() => onSelect(option.value)}
    >
      <span className="truncate">{option.label}</span>
      {!isClearOption && (
        // Auditioning must not also pick: a trainer listening through five
        // voices would otherwise select each one on the way past.
        <div className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
          <VoiceAuditionButton
            label={option.label}
            isPlaying={isPlaying}
            isLoading={isLoading}
            onPlay={() => onPlay(option.value)}
            onPause={onPause}
          />
        </div>
      )}
    </div>
  );
};

import { FC, useEffect, useRef } from "react";

import { Mic, Square } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "@ally-ui-mono/design-system";
import { useDictateJournalMutation } from "@api";
import { useAudioRecorder } from "@src/hooks/useAudioRecorder";

/** The server refuses clips over 2 minutes, so the recorder stops itself just before. */
export const JOURNAL_VOICE_MAX_MS = 118_000;

const formatClock = (ms: number) => {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

interface JournalVoiceInputProps {
  itemId: string;
  promptId: string;
  /** Another prompt is recording or transcribing: only one mic at a time. */
  disabled?: boolean;
  onBusyChange: (busy: boolean) => void;
  /** The words spoken, to add to this prompt's answer. */
  onText: (text: string) => void;
}

/**
 * OPP-0628: speak a journal answer instead of typing it. The clip is turned
 * into text and added to the answer box, where the learner can read and edit
 * it before submitting. The audio itself is never kept.
 */
export const JournalVoiceInput: FC<JournalVoiceInputProps> = ({
  itemId,
  promptId,
  disabled = false,
  onBusyChange,
  onText,
}) => {
  const { t } = useTranslation();
  const recorder = useAudioRecorder();
  const [dictateJournal, { isLoading: transcribing }] = useDictateJournalMutation();
  const durationRef = useRef(0);
  durationRef.current = recorder.durationMs;

  const busy = recorder.isRecording || transcribing;
  const onBusyChangeRef = useRef(onBusyChange);
  onBusyChangeRef.current = onBusyChange;
  useEffect(() => {
    onBusyChangeRef.current(busy);
  }, [busy]);

  // Stop on our own just before the 2-minute limit.
  useEffect(() => {
    if (recorder.isRecording && recorder.durationMs >= JOURNAL_VOICE_MAX_MS) recorder.stop();
  }, [recorder]);

  useEffect(() => {
    if (!recorder.error) return;
    toast.error(
      recorder.error === "permission"
        ? t("tracks2.journal.voice.micBlocked")
        : t("tracks2.journal.voice.micUnavailable"),
    );
  }, [recorder.error, t]);

  // A finished recording goes straight to transcription, then is thrown away.
  useEffect(() => {
    const blob = recorder.blob;
    if (recorder.status !== "stopped" || !blob) return;
    const durationMs = Math.max(durationRef.current, 1);
    recorder.reset();
    dictateJournal({ itemId, audio: blob, durationMs })
      .unwrap()
      .then(({ text }) => {
        if (text.trim()) onText(text.trim());
        else toast.error(t("tracks2.journal.voice.nothingHeard"));
      })
      .catch(() => toast.error(t("tracks2.journal.voice.failed")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.status, recorder.blob]);

  if (recorder.isRecording) {
    return (
      <Button
        variant="danger"
        size="sm"
        icon={<Square className="h-4 w-4" />}
        onClick={recorder.stop}
        data-testid={`journal-voice-stop-${promptId}`}
      >
        {t("tracks2.journal.voice.stop", { time: formatClock(recorder.durationMs) })}
      </Button>
    );
  }

  return (
    <Button
      variant="secondary"
      size="sm"
      icon={<Mic className="h-4 w-4" />}
      loading={transcribing}
      disabled={disabled || transcribing}
      onClick={() => void recorder.start()}
      data-testid={`journal-voice-start-${promptId}`}
    >
      {transcribing ? t("tracks2.journal.voice.transcribing") : t("tracks2.journal.voice.speak")}
    </Button>
  );
};

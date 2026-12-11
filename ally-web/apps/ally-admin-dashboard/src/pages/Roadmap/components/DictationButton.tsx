import React from "react";

import { Mic } from "@icons";
import { AnimatePresence, motion } from "framer-motion";

import { en } from "@constants";

import { motionTransition, useReducedMotionPreference } from "../../../motion";
import {
  DictationState,
  DictationTransport,
  formatClock,
  useDictation,
} from "../hooks/useDictation";

interface DictationButtonProps {
  /** The draft or idea the mic is on (its spend is charged there). */
  code?: string;
  /** The words, once transcribed. The caller puts them in its box; they are never sent. */
  onText: (text: string) => void;
  /** Phone: a 56 px round button above the keyboard (§4.17). */
  large?: boolean;
  disabled?: boolean;
  /** Names the box the words go into, for the button's accessible name. */
  boxLabel?: string;
  /** Where the clip goes; the Roadmap's route when omitted (the Product Hub passes its own). */
  transport?: DictationTransport;
  /** Product Hub: a 44 px button, the same size as the composer's send button. */
  size?: "default" | "composer";
  /**
   * Live words while recording (the browser's own speech recognition, where it has one): called
   * with the full phrase so far, `null` when recording starts, and `""` if it ends without words.
   * The server's transcript still lands through `onText` when you stop and replaces them.
   */
  onLive?: (words: string | null) => void;
}

type RecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

const messageFor = (state: DictationState): string => {
  const copy = en.roadmapV2.dictation;
  switch (state) {
    case "blocked":
      return copy.blocked;
    case "unavailable":
      return copy.unavailable;
    case "failed":
      return copy.failed;
    case "capReached":
      return copy.capReached;
    case "nothingHeard":
      return copy.nothingHeard;
    default:
      return "";
  }
};

/**
 * 🎤 Dictation (D9, §4.2, §4.18): the mic morphs into a red recording pill with a dot, a timer and
 * live level bars that follow your voice; on stop the bars collapse and the words type into the
 * box. Under reduced motion the pill is a static "Recording · 0:12". Screen readers hear
 * "Recording" and "Stopped". Failures say what happened and leave the typed text alone (§4.7).
 */
export const DictationButton: React.FC<DictationButtonProps> = ({
  code,
  onText,
  large = false,
  disabled = false,
  boxLabel,
  transport,
  size: sizeVariant = "default",
  onLive,
}) => {
  const reduced = useReducedMotionPreference();
  const copy = en.roadmapV2.dictation;
  const { state, elapsedMs, levels, toggle, cancel } = useDictation({ code, onText, transport });
  const recording = state === "recording";
  const busy = state === "transcribing" || state === "starting";
  const message = messageFor(state);
  const composer = sizeVariant === "composer";
  const size = large ? "h-14 min-w-14" : composer ? "h-11 min-w-11" : "h-8 min-w-8";

  // Live words: the browser's speech recognition runs beside the recording, only to show words
  // as you speak. It is optional; without it the words arrive when you stop, as before.
  const onLiveRef = React.useRef(onLive);
  onLiveRef.current = onLive;
  React.useEffect(() => {
    if (!recording || !onLiveRef.current) return undefined;
    const w = window as unknown as {
      SpeechRecognition?: new () => RecognitionLike;
      webkitSpeechRecognition?: new () => RecognitionLike;
    };
    const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Recognition) return undefined;
    let recognition: RecognitionLike | null = null;
    let active = true;
    try {
      recognition = new Recognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || "en-US";
      recognition.onresult = event => {
        let words = "";
        for (let i = 0; i < event.results.length; i += 1) words += event.results[i][0].transcript;
        onLiveRef.current?.(words.trim());
      };
      recognition.onerror = () => undefined;
      // Chrome ends a session after a pause; keep listening while still recording.
      recognition.onend = () => {
        if (!active) return;
        try {
          recognition?.start();
        } catch {
          // already running
        }
      };
      onLiveRef.current?.(null);
      recognition.start();
    } catch {
      recognition = null;
    }
    return () => {
      active = false;
      try {
        recognition?.abort();
      } catch {
        // gone
      }
    };
  }, [recording]);
  const label = recording ? copy.stop : boxLabel ? `${copy.start}: ${boxLabel}` : copy.start;

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span className="inline-flex items-center gap-1">
        <motion.button
          type="button"
          layout={reduced ? false : true}
          onClick={toggle}
          disabled={disabled || busy}
          aria-label={label}
          aria-pressed={recording}
          className={`inline-flex items-center justify-center gap-2 overflow-hidden rounded-full disabled:opacity-50 ${size} ${
            recording
              ? "bg-red-600 px-3 text-white"
              : large
                ? "bg-primary-600 text-white shadow"
                : composer
                  ? "bg-neutral-100 text-typography-900 hover:bg-neutral-200"
                  : "text-typography-secondary hover:bg-neutral-100"
          }`}
          transition={motionTransition("fast", "productive", reduced)}
          data-testid="roadmap-dictation"
        >
          {recording ? (
            <>
              <span className="h-2 w-2 shrink-0 rounded-full bg-white" aria-hidden />
              {reduced ? (
                <span className="text-xs tabular-nums">
                  {copy.recordingTime(formatClock(elapsedMs))}
                </span>
              ) : (
                <>
                  <span className="text-xs tabular-nums">{formatClock(elapsedMs)}</span>
                  <span className="flex h-4 items-center gap-0.5" aria-hidden>
                    {levels.map((level, i) => (
                      <motion.span
                        key={i}
                        className="block h-4 w-0.5 origin-center rounded bg-white"
                        animate={{ scaleY: 0.2 + level * 0.8 }}
                        exit={{ scaleY: 0 }}
                        transition={{ duration: 0.08, ease: "linear" }}
                      />
                    ))}
                  </span>
                </>
              )}
            </>
          ) : (
            <Mic size={large ? 24 : composer ? 22 : 16} aria-hidden />
          )}
        </motion.button>
        {recording && (
          <button
            type="button"
            onClick={cancel}
            className="text-xs text-typography-secondary underline-offset-2 hover:underline"
          >
            {copy.cancelHint}
          </button>
        )}
      </span>
      {/* Recording, saving and agent-turn status are polite live regions (§4.10). */}
      <span className="sr-only" aria-live="polite">
        {recording ? copy.recording : state === "transcribing" ? copy.transcribing : ""}
      </span>
      <AnimatePresence>
        {(message || state === "transcribing") && (
          <motion.span
            key={state}
            role={message ? "status" : undefined}
            className="max-w-64 text-right text-xs text-typography-secondary"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={motionTransition("fast", "productive", reduced)}
          >
            {message || copy.transcribing}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
};

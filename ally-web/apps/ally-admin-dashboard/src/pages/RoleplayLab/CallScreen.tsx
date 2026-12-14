import React, { useContext, useEffect, useMemo, useRef, useState } from "react";

import { ReactReduxContext } from "react-redux";

import { Modal, Tag } from "@ally-ui-mono/ui-shared";
import { SupervisorNotes } from "@ally-ui-mono/ui-shared/lib/simulation/SupervisorNotes";
import { en } from "@constants";

import { CallIcon, type CallIconName } from "./CallIcons";
import { CallOverview } from "./CallOverview";
import { CopyRef } from "./CopyRef";
import {
  callShortcut,
  characterName,
  clockElapsedMs,
  formatElapsed,
  initialsOf,
  type CallShortcut,
} from "./labCall";
import { ActivityList, ConversationList, ErrorNote, useStickToBottom } from "./LabPanels";
import { LabPortrait } from "./LabPortrait";
import { behindTheScenes, coachNotes } from "./labProtocol";
import { useMicLevel, useNow } from "./useCallMedia";

import type { UseRoleplayLabSession } from "./useRoleplayLabSession";

/** The side panel's views; one shows at a time. */
export type CallPanel = "transcript" | "coach" | "overview" | "behind";

/**
 * The signed-in admin's name, for the self tile's initials. Read from the store when there is one
 * (a screen test may render without it), once: it doesn't change during a call.
 */
const useSelfName = (): string => {
  const context = useContext(ReactReduxContext);
  const state = context?.store.getState() as { user?: { user?: { name?: string } | null } };
  return state?.user?.user?.name ?? "";
};

type ControlTone = "default" | "pressed" | "primary" | "danger" | "muted";

const CONTROL_TONES: Record<ControlTone, string> = {
  default: "bg-neutral-700 text-white hover:bg-neutral-600",
  pressed: "bg-primary-100 text-primary-800 hover:bg-primary-200",
  primary: "bg-primary-500 text-white hover:bg-primary-600",
  danger: "bg-destructive-500 text-white hover:bg-destructive-600",
  muted: "bg-destructive-500 text-white hover:bg-destructive-600",
};

const ControlButton: React.FC<{
  icon: CallIconName;
  label: string;
  onClick: () => void;
  tone?: ControlTone;
  /** A toggle's state; leave out for a plain button. */
  pressed?: boolean;
  disabled?: boolean;
  shortcut?: string;
  /** An unread dot, with words for screen readers. */
  dot?: string | null;
}> = ({ icon, label, onClick, tone = "default", pressed, disabled, shortcut, dot }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-pressed={pressed}
    aria-keyshortcuts={shortcut}
    title={shortcut ? `${label} (${shortcut})` : label}
    className={`relative inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40 ${CONTROL_TONES[tone]}`}
  >
    <CallIcon name={icon} />
    <span>{label}</span>
    {dot && (
      <>
        <span
          aria-hidden="true"
          className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-primary-300 ring-2 ring-neutral-950"
        />
        <span className="sr-only">, {dot}</span>
      </>
    )}
  </button>
);

/**
 * The call, like a video call with the camera off: the character's portrait large on a dark
 * stage, ringed while it speaks; a small tile for the counselor with a ring that follows their
 * microphone; the time so far; and the controls (mute, pause, the side panels, end). The side
 * panel shows one of: the transcript (off at first), the coach's notes (on at first; hiding it
 * stops the coach), the overview, or what each agent is doing. Never a level or a score.
 *
 * Keys: M mutes, P pauses, T opens the transcript; none fire while typing.
 */
export const CallScreen: React.FC<{ lab: UseRoleplayLabSession }> = ({ lab }) => {
  const t = en.roleplayLab;
  const c = t.call;
  const roleplay = lab.roleplay;
  const live = lab.phase === "live";
  const coachOffered = lab.coach?.enabled ?? true;
  const [panel, setPanel] = useState<CallPanel | null>(coachOffered ? "coach" : null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const notes = useMemo(() => coachNotes(lab.activity), [lab.activity]);
  const feed = useMemo(() => behindTheScenes(lab.activity), [lab.activity]);
  const [seenNotes, setSeenNotes] = useState(0);
  const now = useNow(live && !lab.paused);
  const level = useMicLevel(lab.micEnabled ? lab.micTrack : null);
  const selfInitials = initialsOf(useSelfName());

  useEffect(() => {
    if (panel === "coach") setSeenNotes(notes.length);
  }, [panel, notes.length]);
  // The worker says this call has no coach: its panel has nothing to show.
  useEffect(() => {
    if (!coachOffered) setPanel(current => (current === "coach" ? null : current));
  }, [coachOffered]);

  const toggleCoach = () => {
    if (panel === "coach") {
      setPanel(null);
      lab.setCoachEnabled(false);
    } else {
      setPanel("coach");
      lab.setCoachEnabled(true);
    }
  };
  const togglePanel = (next: CallPanel) => {
    if (next === "coach") toggleCoach();
    else setPanel(current => (current === next ? null : next));
  };
  const canMute = (live || lab.phase === "waiting") && !lab.paused;

  // The keys act on the latest state without re-subscribing on every render.
  const shortcuts = useRef<Record<CallShortcut, () => void>>({
    mute: () => undefined,
    pause: () => undefined,
    transcript: () => undefined,
  });
  shortcuts.current = {
    mute: () => {
      if (canMute) void lab.toggleMic();
    },
    pause: () => {
      if (live) void lab.togglePause();
    },
    transcript: () => togglePanel("transcript"),
  };
  const confirmingRef = useRef(confirmEnd);
  confirmingRef.current = confirmEnd;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || confirmingRef.current) return;
      const shortcut = callShortcut(event);
      if (!shortcut) return;
      event.preventDefault();
      shortcuts.current[shortcut]();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const transcriptSize = lab.captions.reduce((sum, line) => sum + line.text.length, 0);
  const panelBodyRef = useStickToBottom(
    panel === "transcript"
      ? transcriptSize
      : panel === "coach"
        ? notes.length
        : panel === "behind"
          ? feed.length
          : 0,
  );

  if (!roleplay) return null;
  const name = characterName(roleplay.title);
  const elapsed = formatElapsed(clockElapsedMs(lab.clock, now));
  const speaking = live && !lab.paused && lab.characterSpeaking;
  const unread = lab.coachEnabled && panel !== "coach" && notes.length > seenNotes;
  const panelTitle: Record<CallPanel, string> = {
    transcript: c.transcript,
    coach: c.coach,
    overview: c.overview,
    behind: c.behind,
  };

  return (
    <div className="flex flex-col gap-3">
      {lab.error && <ErrorNote>{t.errors[lab.error]}</ErrorNote>}
      <section
        aria-label={c.label(name)}
        className="flex min-h-[560px] flex-col gap-3 rounded-xl bg-neutral-950 p-3 sm:p-4 md:h-[calc(100dvh-220px)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="truncate font-secondary text-base text-white">{roleplay.title}</h2>
            {lab.run ? (
              <CopyRef value={lab.run.ref} help={t.runHelp} />
            ) : (
              roleplay.code && <CopyRef value={roleplay.code} help={t.codeHelp(roleplay.code)} />
            )}
            <Tag type={live ? "green" : "gray"} size="sm" className="!m-0">
              {t.status[lab.phase]}
            </Tag>
          </div>
          <span
            role="timer"
            aria-label={c.timer(elapsed)}
            className="font-mono text-sm tabular-nums text-white/80"
          >
            {elapsed}
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
          <div className="relative flex min-h-[300px] flex-1 flex-col items-center justify-center gap-4 rounded-xl bg-neutral-900 px-4 pb-28 pt-8 md:pb-8">
            <div
              className={`flex flex-col items-center gap-3 transition-opacity ${
                lab.paused ? "opacity-40" : ""
              }`}
            >
              <div className="relative">
                {speaking && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-primary-300/40 motion-safe:animate-breathe"
                  />
                )}
                <div
                  data-speaking={speaking}
                  className={`relative rounded-full ring-offset-4 ring-offset-neutral-900 transition-shadow ${
                    speaking ? "ring-4 ring-primary-300" : ""
                  }`}
                >
                  <LabPortrait roleplay={roleplay} size="xl" tone="dark" />
                </div>
              </div>
              <p className="font-secondary text-xl text-white">{name}</p>
            </div>
            {lab.paused && (
              <p
                role="status"
                className="rounded-full bg-white/10 px-4 py-1 text-sm uppercase tracking-wide text-white"
              >
                {c.paused}
              </p>
            )}
            <div className="absolute bottom-3 right-3 flex w-28 flex-col items-center gap-2 rounded-lg bg-neutral-700 px-3 py-3 shadow-lg sm:w-32">
              <div
                aria-hidden="true"
                className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-500 text-base text-white transition-shadow"
                style={{
                  boxShadow:
                    lab.micEnabled && level > 0.02
                      ? `0 0 0 ${2 + Math.round(level * 10)}px rgba(126, 162, 221, 0.5)`
                      : "none",
                }}
              >
                {selfInitials || <CallIcon name="mic" />}
              </div>
              <p className="flex items-center gap-1 text-xs text-white">
                {!lab.micEnabled && <CallIcon name="micOff" className="h-3.5 w-3.5" />}
                {c.you}
                {!lab.micEnabled && <span className="sr-only">, {c.micOff}</span>}
              </p>
            </div>
          </div>

          {panel && (
            <aside
              aria-labelledby="lab-call-panel-title"
              className="flex max-h-[45dvh] min-h-0 w-full flex-col rounded-xl bg-neutral-900 md:max-h-none md:w-[340px] lg:w-[380px]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                <h3 id="lab-call-panel-title" className="text-sm text-white">
                  {panelTitle[panel]}
                </h3>
                <button
                  type="button"
                  aria-label={c.closePanel}
                  onClick={() => togglePanel(panel)}
                  className="cursor-pointer rounded p-1 text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                  <CallIcon name="close" className="h-4 w-4" />
                </button>
              </div>
              <div ref={panelBodyRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                {panel === "transcript" && <ConversationList lines={lab.captions} tone="dark" />}
                {panel === "coach" && (
                  <SupervisorNotes
                    notes={notes.map(note => ({ seq: note.seq, note: note.text }))}
                    translations={{
                      supervisorEmptyState: c.coachEmpty,
                      supervisorAiLabel: c.coachLabel,
                      supervisorAiTooltip: c.coachTooltip,
                    }}
                  />
                )}
                {panel === "overview" && (
                  <CallOverview roleplay={roleplay} voice={lab.voice} tone="dark" />
                )}
                {panel === "behind" && (
                  <div className="flex flex-col gap-3">
                    <p className="text-xs text-white/60">{c.behindHelp}</p>
                    <ActivityList entries={feed} tone="dark" />
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>

        <div className="flex flex-col items-center gap-2">
          <div
            role="group"
            aria-label={c.controls}
            className="flex flex-wrap items-center justify-center gap-2"
          >
            <ControlButton
              icon={lab.micEnabled ? "mic" : "micOff"}
              label={c.mute}
              pressed={!lab.micEnabled}
              tone={lab.micEnabled ? "default" : "muted"}
              disabled={!canMute}
              shortcut="M"
              onClick={() => void lab.toggleMic()}
            />
            <ControlButton
              icon={lab.paused ? "play" : "pause"}
              label={lab.paused ? c.resume : c.pause}
              tone={lab.paused ? "primary" : "default"}
              disabled={!live}
              shortcut="P"
              onClick={() => void lab.togglePause()}
            />
            <ControlButton
              icon="transcript"
              label={c.transcript}
              pressed={panel === "transcript"}
              tone={panel === "transcript" ? "pressed" : "default"}
              shortcut="T"
              onClick={() => togglePanel("transcript")}
            />
            {coachOffered && (
              <ControlButton
                icon="coach"
                label={c.coach}
                pressed={panel === "coach"}
                tone={panel === "coach" ? "pressed" : "default"}
                dot={unread ? c.coachUnread : null}
                onClick={toggleCoach}
              />
            )}
            <ControlButton
              icon="overview"
              label={c.overview}
              pressed={panel === "overview"}
              tone={panel === "overview" ? "pressed" : "default"}
              onClick={() => togglePanel("overview")}
            />
            <ControlButton
              icon="behind"
              label={c.behind}
              pressed={panel === "behind"}
              tone={panel === "behind" ? "pressed" : "default"}
              onClick={() => togglePanel("behind")}
            />
            <ControlButton
              icon="end"
              label={c.end}
              tone="danger"
              disabled={lab.phase === "starting"}
              onClick={() => setConfirmEnd(true)}
            />
          </div>
          <p className="text-xs text-white/50">
            {lab.coachEnabled || !coachOffered ? c.keys : `${c.coachHidden} ${c.keys}`}
          </p>
        </div>
      </section>
      {confirmEnd && (
        <Modal
          open
          danger
          size="xs"
          modalHeading={c.endTitle}
          primaryButtonText={c.endConfirm}
          secondaryButtonText={c.keepTalking}
          onRequestClose={() => setConfirmEnd(false)}
          onRequestSubmit={() => {
            setConfirmEnd(false);
            void lab.stop();
          }}
        >
          <p className="text-sm text-typography-700">{c.endBody}</p>
        </Modal>
      )}
    </div>
  );
};

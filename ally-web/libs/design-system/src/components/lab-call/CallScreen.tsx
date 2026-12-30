import React, { useEffect, useMemo, useRef, useState } from "react";

import {
  callShortcut,
  characterName,
  clockElapsedMs,
  formatElapsed,
  initialsOf,
  type CallShortcut,
} from "@ally-ui-mono/shared/lab-call/labCall";
import { behindTheScenes, coachNotes } from "@ally-ui-mono/shared/lab-call/labProtocol";
import { LAB_CALL_STRINGS } from "@ally-ui-mono/shared/lab-call/strings";
import { useMicLevel, useNow } from "@ally-ui-mono/shared/lab-call/useCallMedia";
import type { UseLabCallSession } from "@ally-ui-mono/shared/lab-call/useLabCallSession";

import { Button } from "../Button";
import { CallControlButton } from "../CallControlButton";
import { Dialog } from "../Overlay";
import { SupervisorNotes } from "../SupervisorNotes";
import { Tag } from "../Tag";
import { CallIcon, type CallIconName } from "./CallIcons";
import { CallOverview } from "./CallOverview";
import { ActivityList, ConversationList, ErrorNote, useStickToBottom } from "./LabCallPanels";
import { LabPortrait } from "./LabPortrait";

/** The side panel's views; one shows at a time. */
export type CallPanel = "transcript" | "coach" | "overview" | "behind";

const CONTROL_ICON = (name: CallIconName) => <CallIcon name={name} />;

/**
 * The call, like a video call with the camera off: the character's portrait large on a dark
 * stage, ringed while it speaks; a small tile for the counselor with a ring that follows their
 * microphone; the time so far; and the controls (mute, pause, the side panels, end). The side
 * panel shows one of: the transcript (off at first), the coach's notes (on at first; hiding it
 * stops the coach), the overview, or what each agent is doing. Never a level or a score.
 *
 * Keys: M mutes, P pauses, T opens the transcript; none fire while typing.
 */
export interface CallScreenProps {
  /** The call's state and controls (any app's: the screen never starts a call itself). */
  lab: Omit<UseLabCallSession, "start">;
  /** The portrait (fetched by the app); none: initials. */
  portraitSrc?: string | null;
  /** The person on the call, for their tile's initials. */
  selfName?: string;
  /** Beside the title: the admin Lab puts the run's reference here. */
  badge?: React.ReactNode;
  /**
   * Behind the scenes: what each agent does (feelings, secrets, labels). Staff only — a
   * counselor's room never even receives it, and the panel isn't offered.
   */
  showBehindTheScenes?: boolean;
}

export const CallScreen: React.FC<CallScreenProps> = ({
  lab,
  portraitSrc,
  selfName = "",
  badge,
  showBehindTheScenes = false,
}) => {
  const t = LAB_CALL_STRINGS;
  const c = t.call;
  const roleplay = lab.roleplay;
  const live = lab.phase === "live";
  const coachOffered = lab.coach?.enabled ?? true;
  const [panel, setPanel] = useState<CallPanel | null>(coachOffered ? "coach" : null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const notes = useMemo(() => coachNotes(lab.activity), [lab.activity]);
  const feed = useMemo(
    () => (showBehindTheScenes ? behindTheScenes(lab.activity) : []),
    [lab.activity, showBehindTheScenes],
  );
  const [seenNotes, setSeenNotes] = useState(0);
  const now = useNow(live && !lab.paused);
  const level = useMicLevel(lab.micEnabled ? lab.micTrack : null);
  const selfInitials = initialsOf(selfName);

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
    <div className="flex flex-col gap-ds-3">
      {lab.error && <ErrorNote>{lab.errorDetail ?? t.errors[lab.error]}</ErrorNote>}
      <section
        aria-label={c.label(name)}
        data-theme="dark"
        className="flex min-h-[560px] flex-col gap-ds-3 rounded-ds-card bg-ds-immersive-bg p-ds-3 text-ds-immersive-ink sm:p-ds-4 md:h-[calc(100dvh-220px)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-ds-2">
          <div className="flex min-w-0 flex-wrap items-center gap-ds-2">
            <h2 className="ds-type-h4 truncate">{roleplay.title}</h2>
            {badge}
            <Tag tone={live ? "success" : "neutral"}>{t.status[lab.phase]}</Tag>
          </div>
          <span
            role="timer"
            aria-label={c.timer(elapsed)}
            className="ds-type-code tabular-nums text-ds-immersive-muted"
          >
            {elapsed}
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-ds-3 md:flex-row">
          <div className="relative flex min-h-[300px] flex-1 flex-col items-center justify-center gap-ds-4 rounded-ds-card bg-ds-immersive-surface px-ds-4 pb-28 pt-ds-8 md:pb-ds-8">
            <div
              className={`flex flex-col items-center gap-ds-3 transition-opacity ${
                lab.paused ? "opacity-40" : ""
              }`}
            >
              <div className="relative">
                {speaking && (
                  <span
                    aria-hidden="true"
                    className="absolute -inset-3 rounded-full bg-ds-immersive-accent opacity-30 motion-safe:animate-pulse"
                  />
                )}
                <div
                  data-speaking={speaking}
                  className={`relative rounded-full border-4 p-1 transition-colors ${
                    speaking ? "border-ds-immersive-accent" : "border-transparent"
                  }`}
                >
                  <LabPortrait roleplay={roleplay} src={portraitSrc} size="xl" />
                </div>
              </div>
              <p className="ds-type-h3">{name}</p>
            </div>
            {lab.paused && (
              <p
                role="status"
                className="ds-type-label rounded-full border border-ds-immersive-line px-ds-4 py-ds-1 uppercase tracking-wide"
              >
                {c.paused}
              </p>
            )}
            <div className="absolute bottom-3 right-3 flex w-28 flex-col items-center gap-ds-2 rounded-ds-card bg-ds-immersive-hover px-ds-3 py-ds-3 shadow-ds-float sm:w-32">
              <div aria-hidden="true" className="relative h-12 w-12">
                {lab.micEnabled && level > 0.02 && (
                  <span
                    className="absolute inset-0 rounded-full bg-ds-immersive-accent opacity-40"
                    style={{ transform: `scale(${1.1 + level * 0.4})` }}
                  />
                )}
                <div className="ds-type-label relative flex h-full w-full items-center justify-center rounded-full bg-ds-immersive-accent text-ds-immersive-on-accent">
                  {selfInitials || <CallIcon name="mic" />}
                </div>
              </div>
              <p className="ds-type-caption flex items-center gap-ds-1">
                {!lab.micEnabled && <CallIcon name="micOff" className="h-3.5 w-3.5" />}
                {c.you}
                {!lab.micEnabled && <span className="sr-only">, {c.micOff}</span>}
              </p>
            </div>
          </div>

          {panel && (
            <aside
              aria-labelledby="lab-call-panel-title"
              className="flex max-h-[45dvh] min-h-0 w-full flex-col rounded-ds-card bg-ds-immersive-surface md:max-h-none md:w-[340px] lg:w-[380px]"
            >
              <div className="flex items-center justify-between gap-ds-2 border-b border-ds-immersive-line px-ds-4 py-ds-2">
                <h3 id="lab-call-panel-title" className="ds-type-label">
                  {panelTitle[panel]}
                </h3>
                <CallControlButton
                  icon={CONTROL_ICON("close")}
                  label={c.closePanel}
                  iconOnly
                  onClick={() => togglePanel(panel)}
                />
              </div>
              <div ref={panelBodyRef} className="min-h-0 flex-1 overflow-y-auto px-ds-4 py-ds-3">
                {panel === "transcript" && <ConversationList lines={lab.captions} />}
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
                {panel === "overview" && <CallOverview roleplay={roleplay} voice={lab.voice} />}
                {panel === "behind" && showBehindTheScenes && (
                  <div className="flex flex-col gap-ds-3">
                    <p className="ds-type-caption text-ds-muted">{c.behindHelp}</p>
                    <ActivityList entries={feed} />
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>

        <div className="flex flex-col items-center gap-ds-2">
          <div
            role="group"
            aria-label={c.controls}
            className="flex flex-wrap items-center justify-center gap-ds-2"
          >
            <CallControlButton
              icon={CONTROL_ICON(lab.micEnabled ? "mic" : "micOff")}
              label={c.mute}
              aria-pressed={!lab.micEnabled}
              tone={lab.micEnabled ? "default" : "danger"}
              disabled={!canMute}
              aria-keyshortcuts="M"
              title={`${c.mute} (M)`}
              onClick={() => void lab.toggleMic()}
            />
            <CallControlButton
              icon={CONTROL_ICON(lab.paused ? "play" : "pause")}
              label={lab.paused ? c.resume : c.pause}
              tone={lab.paused ? "active" : "default"}
              disabled={!live}
              aria-keyshortcuts="P"
              title={`${lab.paused ? c.resume : c.pause} (P)`}
              onClick={() => void lab.togglePause()}
            />
            <CallControlButton
              icon={CONTROL_ICON("transcript")}
              label={c.transcript}
              aria-pressed={panel === "transcript"}
              tone={panel === "transcript" ? "active" : "default"}
              aria-keyshortcuts="T"
              title={`${c.transcript} (T)`}
              onClick={() => togglePanel("transcript")}
            />
            {coachOffered && (
              <CallControlButton
                icon={CONTROL_ICON("coach")}
                label={c.coach}
                aria-pressed={panel === "coach"}
                tone={panel === "coach" ? "active" : "default"}
                dot={unread ? c.coachUnread : null}
                onClick={toggleCoach}
              />
            )}
            <CallControlButton
              icon={CONTROL_ICON("overview")}
              label={c.overview}
              aria-pressed={panel === "overview"}
              tone={panel === "overview" ? "active" : "default"}
              onClick={() => togglePanel("overview")}
            />
            {showBehindTheScenes && (
              <CallControlButton
                icon={CONTROL_ICON("behind")}
                label={c.behind}
                aria-pressed={panel === "behind"}
                tone={panel === "behind" ? "active" : "default"}
                onClick={() => togglePanel("behind")}
              />
            )}
            <CallControlButton
              icon={CONTROL_ICON("end")}
              label={c.end}
              tone="danger"
              disabled={lab.phase === "starting"}
              onClick={() => setConfirmEnd(true)}
            />
          </div>
          <p className="ds-type-caption text-ds-immersive-muted">
            {lab.coachEnabled || !coachOffered ? c.keys : `${c.coachHidden} ${c.keys}`}
          </p>
        </div>
      </section>
      {confirmEnd && (
        <Dialog
          open
          size="sm"
          title={c.endTitle}
          onOpenChange={open => {
            if (!open) setConfirmEnd(false);
          }}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmEnd(false)}>
                {c.keepTalking}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setConfirmEnd(false);
                  void lab.stop();
                }}
              >
                {c.endConfirm}
              </Button>
            </>
          }
        >
          <p className="ds-type-body-compact text-ds-ink-2">{c.endBody}</p>
        </Dialog>
      )}
    </div>
  );
};

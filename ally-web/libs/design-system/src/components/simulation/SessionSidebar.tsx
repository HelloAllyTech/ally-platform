"use client";
import { FC, ReactNode, useEffect, useMemo, useState } from "react";

import { getCurrentStateIndex } from "@ally-ui-mono/shared";

import { CallSidebar } from "../CallSidebar";
import { Checklist } from "../Checklist";
import { EventFeed } from "../EventFeed";
import { StateStepper } from "../StateStepper";
import { SupervisorNotes } from "../SupervisorNotes";
import { ChecklistMode, SessionSidebarProps } from "./types";

enum SidebarTab {
  REMINDERS = "reminders",
  DESCRIPTION = "description",
  CHECKLIST = "checklist",
  LIVE = "live",
  SUPERVISOR = "supervisor",
}

/**
 * Single unified sidebar replacing the earlier separate left (Reminders/
 * Description tabs) and right (Progress/Checklist/Events, stacked) columns —
 * one flat tab bar, each tab shown only when it has content. The state-name
 * stepper (if any) sits above the tabs, always visible regardless of which
 * tab is active, matching its previous "always shown when present" behavior.
 */
export const SessionSidebar: FC<SessionSidebarProps> = ({
  reminders = [],
  description,
  stateNames,
  difficultyLevel,
  score,
  startTime,
  maxTimeSeconds,
  isPaused = false,
  pausedOffsetMs = 0,
  checklistMode,
  checklistItems,
  detectedEventIds,
  events,
  supervisorNotes = [],
  supervisorNotesEnabled = false,
  liveTabEnabled = true,
  extraTabs = [],
  renderRichText,
  translations,
}) => {
  const showReminders = reminders.length > 0;
  const showDescription = !!description;
  const showChecklist = checklistMode !== ChecklistMode.OFF && checklistItems.length > 0;
  const showLive = checklistMode === ChecklistMode.OFF && events?.length > 0 && liveTabEnabled;
  // Unlike the other tabs, this one shows before it has content: its empty
  // state is what tells the learner the supervisor is there at all.
  const showSupervisor = supervisorNotesEnabled === true;
  const showStepper = stateNames.length > 0;

  const tabs = useMemo(
    () =>
      [
        showReminders && {
          id: SidebarTab.REMINDERS,
          label: translations?.remindersTab ?? "Reminders",
        },
        showDescription && {
          id: SidebarTab.DESCRIPTION,
          label: translations?.descriptionTab ?? "Description",
        },
        showChecklist && { id: SidebarTab.CHECKLIST, label: "Checklist" },
        showLive && { id: SidebarTab.LIVE, label: "Live events" },
        showSupervisor && {
          id: SidebarTab.SUPERVISOR,
          label: translations?.supervisorTab ?? "Supervisor",
        },
      ].filter(Boolean) as { id: string; label: string }[],
    [showReminders, showDescription, showChecklist, showLive, showSupervisor, translations],
  );

  // Unread count for the Supervisor tab. A badge is the whole notification
  // mechanism — no toast, no sound: the learner is mid-conversation and gets to
  // decide when to look. Anything read while the tab is open counts as seen.
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [seenNoteCount, setSeenNoteCount] = useState(0);
  const isSupervisorActive = activeTab === SidebarTab.SUPERVISOR;
  useEffect(() => {
    if (isSupervisorActive) setSeenNoteCount(supervisorNotes.length);
  }, [isSupervisorActive, supervisorNotes.length]);
  const unreadNotes = Math.max(0, supervisorNotes.length - seenNoteCount);

  if (tabs.length === 0 && extraTabs.length === 0 && !showStepper) return null;

  const content: Record<string, ReactNode> = {
    [SidebarTab.REMINDERS]: (
      <div className="space-y-ds-3">
        {reminders.map((reminder, index) => (
          <div
            key={index}
            className="ds-type-body rounded-ds-card bg-ds-immersive-bg p-ds-4 text-ds-immersive-ink"
          >
            {reminder}
          </div>
        ))}
      </div>
    ),
    [SidebarTab.DESCRIPTION]: (
      <div className="ds-type-body [&_*]:!text-ds-immersive-ink [&_blockquote]:!text-ds-immersive-muted [&_blockquote]:border-ds-immersive-line [&_hr]:border-ds-immersive-line">
        {renderRichText ? renderRichText(description ?? "") : <p>{description}</p>}
      </div>
    ),
    [SidebarTab.CHECKLIST]: (
      <Checklist
        mode={checklistMode}
        items={checklistItems}
        triggeredIds={detectedEventIds || []}
        labels={{
          title: translations?.sessionChecklist,
          progress: translations?.progress,
          of: translations?.of,
          completed: translations?.completed,
        }}
        hideHeader
      />
    ),
    [SidebarTab.LIVE]: <EventFeed events={events} hideHeader />,
    [SidebarTab.SUPERVISOR]: (
      <SupervisorNotes notes={supervisorNotes} translations={translations} />
    ),
  };

  return (
    <CallSidebar
      onActiveChange={setActiveTab}
      testId="session-sidebar"
      header={
        showStepper && (
          <StateStepper
            states={stateNames.map(({ stateId, name }) => ({ id: stateId, name }))}
            currentIndex={getCurrentStateIndex(score, difficultyLevel)}
            startTime={startTime}
            maxTimeSeconds={maxTimeSeconds}
            isPaused={isPaused}
            pausedOffsetMs={pausedOffsetMs}
            hideTimeBar
          />
        )
      }
      tabs={[
        ...tabs.map(tab => ({
          ...tab,
          content: content[tab.id],
          ...(tab.id === SidebarTab.SUPERVISOR && {
            badge: unreadNotes,
            badgeTestId: "session-sidebar-supervisor-badge",
          }),
        })),
        ...extraTabs.map(({ id, label, content: extra }) => ({ id, label, content: extra })),
      ]}
    />
  );
};

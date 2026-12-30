import React, { useMemo } from "react";

import { useSearchParams } from "react-router-dom";

import { Button as DsButton, TabStrip } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import { useAllyGuideAccess } from "@hooks";

import { AdviceTab } from "./AdviceTab";
import { AlertsTab } from "./AlertsTab";
import { BaselineTab } from "./BaselineTab";
import { ConfigurationTab } from "./ConfigurationTab";
import { ConversationsTab } from "./ConversationsTab";
import { CrisisCopyTab } from "./CrisisCopyTab";
import { EvalsTab } from "./EvalsTab";
import { LibraryTab } from "./LibraryTab";
import { OverviewTab } from "./OverviewTab";
import { PlaygroundTab } from "./PlaygroundTab";
import { ReleasesTab } from "./ReleasesTab";
import { SettingsTab } from "./SettingsTab";
import { ChatCourses } from "../ChatCourses";

export enum AllyConsoleTab {
  OVERVIEW = "overview",
  CONVERSATIONS = "conversations",
  RELEASES = "releases",
  PLAYGROUND = "playground",
  EVALS = "evals",
  ALERTS = "alerts",
  BASELINE = "baseline",
  CONFIGURATION = "configuration",
  LIBRARY = "library",
  ADVICE = "advice",
  SETTINGS = "settings",
  CRISIS_COPY = "crisis-copy",
  // Chat courses are a separate feature from the guide; their access screen lives here so the
  // people who run Ally have one place for who gets which course experience.
  CHAT_COURSES = "chat-courses",
}

const ALL_TAB_ITEMS = [
  { id: AllyConsoleTab.OVERVIEW, label: en.allyConsole.tabs.overview },
  { id: AllyConsoleTab.CONVERSATIONS, label: en.allyConsole.tabs.conversations },
  { id: AllyConsoleTab.RELEASES, label: en.allyConsole.tabs.releases },
  { id: AllyConsoleTab.PLAYGROUND, label: en.allyConsole.tabs.playground },
  { id: AllyConsoleTab.EVALS, label: en.allyConsole.tabs.evals },
  { id: AllyConsoleTab.ALERTS, label: en.allyConsole.tabs.alerts },
  { id: AllyConsoleTab.BASELINE, label: en.allyConsole.tabs.baseline },
  { id: AllyConsoleTab.CONFIGURATION, label: en.allyConsole.tabs.configuration },
  { id: AllyConsoleTab.LIBRARY, label: en.allyConsole.tabs.library },
  { id: AllyConsoleTab.ADVICE, label: en.allyConsole.tabs.advice },
  { id: AllyConsoleTab.SETTINGS, label: en.allyConsole.tabs.settings },
  { id: AllyConsoleTab.CRISIS_COPY, label: en.allyConsole.tabs.crisisCopy },
  { id: AllyConsoleTab.CHAT_COURSES, label: en.allyConsole.tabs.chatCourses },
];

const VALID_TABS = new Set<string>(ALL_TAB_ITEMS.map(tab => tab.id));

/**
 * The thirteen tabs, grouped by what the operator is doing: watching, shipping a
 * change, or configuring. A flat row of them put "Crisis copy" beside
 * "Overview" with nothing to say they are different kinds of job. Every tab is
 * in exactly one group; a tab missing here would fall into the last.
 */
const TAB_GROUPS: Array<{ id: string; label: string; tabs: AllyConsoleTab[] }> = [
  {
    id: "monitor",
    label: en.allyConsole.groups.monitor,
    tabs: [
      AllyConsoleTab.OVERVIEW,
      AllyConsoleTab.CONVERSATIONS,
      AllyConsoleTab.ALERTS,
      AllyConsoleTab.BASELINE,
    ],
  },
  {
    id: "release",
    label: en.allyConsole.groups.release,
    tabs: [AllyConsoleTab.RELEASES, AllyConsoleTab.EVALS, AllyConsoleTab.PLAYGROUND],
  },
  {
    id: "configure",
    label: en.allyConsole.groups.configure,
    tabs: [
      AllyConsoleTab.CONFIGURATION,
      AllyConsoleTab.SETTINGS,
      AllyConsoleTab.CRISIS_COPY,
      AllyConsoleTab.LIBRARY,
      AllyConsoleTab.ADVICE,
      AllyConsoleTab.CHAT_COURSES,
    ],
  },
];

const groupOf = (tab: string) =>
  TAB_GROUPS.find(g => (g.tabs as string[]).includes(tab)) ?? TAB_GROUPS[TAB_GROUPS.length - 1];

/**
 * The Ally Console: the Ally team's control room for the AI course companion.
 *
 * The route is gated on the `ally_guide` toggle AND the view permission (see RouteLayout); every
 * edit control inside narrows further on the edit permission, and transcripts and payloads on their
 * own per-person grant. The Playground calls the models and the server requires the edit grant for
 * it, so the tab is hidden without it (a link to it still explains why). The active tab lives in
 * the address (`?tab=`), so a link to "Releases" or to one conversation
 * (`?tab=conversations&thread=…`) opens exactly there.
 */
export const AllyConsole: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { canEdit } = useAllyGuideAccess();

  const tabItems = useMemo(
    () => ALL_TAB_ITEMS.filter(tab => canEdit || tab.id !== AllyConsoleTab.PLAYGROUND),
    [canEdit],
  );

  const activeTab = useMemo(() => {
    const requested = searchParams.get("tab");
    return requested && VALID_TABS.has(requested) ? requested : AllyConsoleTab.OVERVIEW;
  }, [searchParams]);

  const go = (tab: AllyConsoleTab) => setSearchParams({ tab });

  // The tab row shows only the active group's tabs. The Playground may be
  // filtered out above, so a group can be empty for some admins.
  const activeGroup = groupOf(activeTab);
  const groupItems = useMemo(
    () =>
      activeGroup.tabs
        .map(id => tabItems.find(item => item.id === id))
        .filter((item): item is (typeof tabItems)[number] => !!item),
    [activeGroup, tabItems],
  );
  const visibleGroups = TAB_GROUPS.filter(g => g.tabs.some(id => tabItems.some(i => i.id === id)));

  const renderTab = () => {
    switch (activeTab) {
      case AllyConsoleTab.CONVERSATIONS:
        return <ConversationsTab />;
      case AllyConsoleTab.RELEASES:
        return <ReleasesTab onOpenOverview={() => go(AllyConsoleTab.OVERVIEW)} />;
      case AllyConsoleTab.PLAYGROUND:
        return <PlaygroundTab />;
      case AllyConsoleTab.EVALS:
        return <EvalsTab />;
      case AllyConsoleTab.ALERTS:
        return <AlertsTab />;
      case AllyConsoleTab.CONFIGURATION:
        return <ConfigurationTab />;
      case AllyConsoleTab.LIBRARY:
        return <LibraryTab />;
      case AllyConsoleTab.ADVICE:
        return <AdviceTab />;
      case AllyConsoleTab.BASELINE:
        return <BaselineTab />;
      case AllyConsoleTab.SETTINGS:
        return <SettingsTab />;
      case AllyConsoleTab.CRISIS_COPY:
        return <CrisisCopyTab />;
      case AllyConsoleTab.CHAT_COURSES:
        return <ChatCourses />;
      case AllyConsoleTab.OVERVIEW:
      default:
        return (
          <OverviewTab
            onOpenReleases={() => go(AllyConsoleTab.RELEASES)}
            onOpenAlerts={() => go(AllyConsoleTab.ALERTS)}
          />
        );
    }
  };

  return (
    <div className="relative py-[2px] font-primary" data-testid="ally-console">
      <h1 className="font-secondary text-2xl text-typography-900">{en.allyConsole.title}</h1>
      <p className="max-w-3xl pb-4 pt-1 text-sm text-typography-700 md:pb-6">
        {en.allyConsole.intro}
      </p>
      <div
        role="group"
        aria-label={en.allyConsole.groups.label}
        className="mb-3 flex flex-wrap gap-2"
      >
        {visibleGroups.map(group => {
          const first = group.tabs.find(id => tabItems.some(i => i.id === id));
          const selected = group.id === activeGroup.id;
          return (
            <DsButton
              key={group.id}
              variant={selected ? "primary" : "secondary"}
              size="sm"
              data-testid={`group-${group.id}`}
              aria-pressed={selected}
              onClick={() => first && go(first)}
            >
              {group.label}
            </DsButton>
          );
        })}
      </div>
      <TabStrip
        label={en.allyConsole.title}
        idPrefix="tab"
        items={groupItems.map(item => ({ value: item.id, label: item.label }))}
        value={activeTab}
        onValueChange={id => setSearchParams({ tab: id })}
      />
      <div className="pt-6">{renderTab()}</div>
    </div>
  );
};

export default AllyConsole;

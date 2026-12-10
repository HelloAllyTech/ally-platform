import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Link, useParams, useSearchParams } from "react-router-dom";

import {
  useGetAssistantChecklistQuery,
  useGetAssistantCopilotThreadQuery,
  useGetAssistantHomeQuery,
  useGetBotPageQuery,
  useGetChatbotQuery,
  useGetInboxCountsQuery,
} from "@api";
import { HomeCopilotPanel } from "@components/assistant-workspace";
import { Button } from "@components/button";
import { copilotRequestFor } from "@components/knowledge-book";
import type { AskCopilot } from "@components/knowledge-book";
import { ButtonVariant } from "@components/types";
import { Toast } from "@components/v2";
import { ROUTES } from "@constants";
import { Chatbot, ChatbotStatus } from "@types";
import type { AssistantCopilotRequest } from "@types";

import { chatbotAccess } from "./access";
import { ChangePanel } from "./ChangePanel";
import { fill, HOME } from "./copy";
import { STRUCTURE } from "./copy/structure";
import { day } from "./dates";
import { EnginePanel } from "./EnginePanel";
import { isNoAccess, NoAccess } from "./NoAccess";
import { ReadOnlyContext } from "./readOnly";
import { PartId, SectionId, sectionFromUrl, visibleSections } from "./sections";
import { SettingsPanel } from "./SettingsPanel";
import { HomeSaves, HomeSavesContext, SaveState } from "./useHomeField";
import { COPY } from "../Onboarding/copy";
import { ChatbotContext } from "../WhatsAppBot/chatbotContext";
import { LoadError } from "../WhatsAppBot/shared";
import { UnsavedChangesContext } from "../WhatsAppBot/unsavedChanges";
import { CHECKLIST_COPY } from "./copy/checklist";
import { BuildSection } from "./sections/Build";
import { ChannelsSection } from "./sections/Channels";
import { ConversationsSection } from "./sections/Conversations";
import { KnowledgeSection } from "./sections/Knowledge";
import { OverviewSection } from "./sections/Overview";
import { SettingsSection } from "./sections/Settings";
import { TryIt } from "./TryIt";
import { AssistantAvatar, AssistantGreeting } from "./ui/AssistantFace";
import { AssistantSwitcher } from "./ui/AssistantSwitcher";
import { CHECKLIST_TARGET, ChecklistPill, NextStepCard, targetOf } from "./ui/ChecklistRail";
import { LiveState } from "./ui/LiveState";
import { MoreMenu } from "./ui/Menu";
import { Sheet } from "./ui/Sheet";
import { ResumeNow, TurnOnButton, TurnOnNow } from "./ui/TurnOnNow";
import { useRestoreAssistant } from "./ui/useRestoreAssistant";

import "./home.css";
import "./ui/scale.css";

const STATUS_LABEL: Record<ChatbotStatus, string> = {
  [ChatbotStatus.LIVE]: HOME.status.live,
  [ChatbotStatus.PAUSED]: HOME.status.paused,
  [ChatbotStatus.DRAFT]: HOME.status.draft,
};

type Panel = "try" | "engine" | "settings" | "change" | null;

/**
 * Wide enough for the panel to sit beside the section (chunk 20d-2). Below it, Change and Try it
 * open over the page with a scrim, so three columns are never squeezed together; on a wide screen
 * an editor sees "Change your assistant" open on the right (screenshot 03).
 */
const WIDE = "(min-width: 1600px)";
const PHONE = "(max-width: 959px)";

const useMedia = (query: string): boolean => {
  const [matches, setMatches] = useState(() => Boolean(window.matchMedia?.(query).matches));
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return undefined;
    const on = () => setMatches(list.matches);
    on();
    list.addEventListener?.("change", on);
    return () => list.removeEventListener?.("change", on);
  }, [query]);
  return matches;
};

/**
 * The assistant home (chunk 20d, screenshot 03-assistant-home): everything about one assistant,
 * in the v2 design. A section list on the left (a row of chips on phones), the section in the
 * middle, and a panel on the right for Try it (20a-2 docks "Change your assistant" there). Every
 * field saves on its own with the version it started from; there are no Save buttons and no
 * unsaved-changes prompt.
 */
export const AssistantHome: React.FC<{ readOnly?: boolean }> = ({ readOnly = false }) => {
  const { botId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const {
    data: bot,
    isLoading,
    isError,
    error,
    refetch,
  } = useGetChatbotQuery(botId, { skip: !botId });
  const home = useGetAssistantHomeQuery(botId, { skip: !botId });
  const { data: page } = useGetBotPageQuery(botId, { skip: !botId });
  // UX2 (§2): the checklist, the home's spine; refreshed while something is being read.
  const [checkPoll, setCheckPoll] = useState(0);
  const { data: checklist } = useGetAssistantChecklistQuery(botId, {
    skip: !botId || readOnly,
    pollingInterval: checkPoll,
  });
  useEffect(() => {
    setCheckPoll(checklist?.items.some(i => i.state === "busy") ? 6000 : 0);
  }, [checklist]);
  // Book plan P6: with the saved copilot on, "Change your assistant" becomes the copilot and the
  // one History. The thread read needs the build capability, so anyone else keeps the old panel.
  const copilotThread = useGetAssistantCopilotThreadQuery(botId, { skip: !botId || readOnly });
  const copilotOn = Boolean(copilotThread.data?.enabled);
  const { restore, restoring } = useRestoreAssistant();
  // UX2 (§6): the Inbox tab shows unread chats and a live dot while someone is chatting.
  const { data: inboxCounts } = useGetInboxCountsQuery(
    { chatbotId: botId },
    { skip: !botId || readOnly, pollingInterval: 30000 },
  );

  const fromUrl = sectionFromUrl(params);
  // A Responder-only member sees Conversations and nothing else: any other link lands there.
  const access = chatbotAccess(bot);
  // Staff looking in (readOnly) see Conversations too, but only as a read-only inbox, and only
  // while an owner's grant is live (`ConversationsSection` → `StaffConversations`).
  const shown = visibleSections(access.responderOnly);
  const section: SectionId = shown.includes(fromUrl.section) ? fromUrl.section : shown[0];
  const part: PartId | null =
    section === "build"
      ? ((fromUrl.part === "checkup" || fromUrl.part === "tune"
          ? fromUrl.part
          : "personality") as PartId)
      : section === "knowledge"
        ? ((fromUrl.part === "lists" || fromUrl.part === "media"
            ? fromUrl.part
            : "knows") as PartId)
        : section === "channels"
          ? ((fromUrl.part === "templates" ||
            fromUrl.part === "contacts" ||
            fromUrl.part === "campaigns"
              ? fromUrl.part
              : "reach") as PartId)
          : null;
  const [panel, setPanel] = useState<Panel>(fromUrl.tryIt && !readOnly ? "try" : null);
  const [tryQuestion, setTryQuestion] = useState<string | undefined>();
  const [copilotRequest, setCopilotRequest] = useState<AssistantCopilotRequest | null>(null);

  // The page's one save status and "Changed · Undo" toast, fed by every field.
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [undo, setUndo] = useState<{ run: () => void; key: number; message?: string } | null>(null);
  const saves = useMemo<HomeSaves>(
    () => ({
      changed: (run, message) => setUndo({ run, key: Date.now(), message }),
      status: setSaveState,
    }),
    [],
  );

  const mainRef = useRef<HTMLDivElement>(null);
  // UX3 (U8): the block a checklist item or NEXT button opens, scrolled to once it's drawn.
  const [pendingBlock, setPendingBlock] = useState<string | null>(null);
  const go = useCallback(
    (id: SectionId, next?: PartId, block?: string) => {
      setParams(id === "overview" ? {} : next ? { section: id, part: next } : { section: id });
      setPendingBlock(block ?? null);
      // Focus moves to the new section's heading, for keyboard and screen reader users.
      if (!block) {
        requestAnimationFrame(() =>
          mainRef.current?.querySelector<HTMLElement>("[data-section-heading]")?.focus(),
        );
      }
    },
    [setParams],
  );
  useEffect(() => {
    if (!pendingBlock) return undefined;
    // The block may wait for its data: look for it for a few seconds, then give up quietly.
    let tries = 0;
    let fade: number | undefined;
    const timer = window.setInterval(() => {
      const el = mainRef.current?.querySelector<HTMLElement>(`[data-block="${pendingBlock}"]`);
      if (!el && ++tries < 25) return;
      window.clearInterval(timer);
      setPendingBlock(null);
      if (!el) return;
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView?.({ behavior: still ? "auto" : "smooth", block: "start" });
      el.classList.add("ally-block--found");
      if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
      fade = window.setTimeout(() => el.classList.remove("ally-block--found"), 2400);
    }, 120);
    return () => {
      window.clearInterval(timer);
      if (fade) window.clearTimeout(fade);
    };
  }, [pendingBlock, section, part]);
  useEffect(() => {
    if (fromUrl.tryIt) setParams({});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // On a phone the section chips scroll sideways: keep the open one in view.
  useEffect(() => {
    document
      .querySelector<HTMLElement>('.ally-home__nav-item[aria-current="page"]')
      ?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [section]);

  const wide = useMedia(WIDE);
  const phone = useMedia(PHONE);
  // The inbox is two columns of its own: the panel never docks beside it.
  // Build is full width: the split carries its own test chatbot, so nothing docks beside it either.
  const docked = wide && section !== "conversations" && section !== "build";

  const editable = !readOnly && !!bot && !!home.data && access.build && home.data.canEdit;
  const opened = useRef(false);
  useEffect(() => {
    if (!editable || opened.current) return;
    opened.current = true;
    if (window.matchMedia?.(WIDE).matches && section !== "conversations" && section !== "build") {
      setPanel(p => p ?? "change");
    }
  }, [editable, section]);

  if (isLoading || home.isLoading) {
    // The header and section at their final size, so nothing moves when they arrive.
    return (
      <div className="ally-v2 ally-gb ally-home ally-home--loading" aria-busy="true">
        <div className="ally-home__top ally-home__top--skeleton">
          <span className="ally-skeleton ally-skeleton--title" />
        </div>
        <div className="ally-home__body">
          <span className="ally-home__nav ally-skeleton ally-skeleton--nav" />
          <span className="ally-skeleton ally-skeleton--card" />
        </div>
      </div>
    );
  }
  // Not on this assistant's team (404, which is also how a missing one answers) or not allowed
  // (403): say so, with the way back to their own assistants (A1). Anything else can be retried.
  if (isNoAccess(error) || isNoAccess(home.error)) {
    return <NoAccess />;
  }
  if (isError || !bot || home.isError || !home.data) {
    return (
      <LoadError
        title={HOME.loadFailed}
        onRetry={() => {
          void refetch();
          void home.refetch();
        }}
      />
    );
  }

  // A removed assistant, opened from the Archived list, is read-only.
  const archived = Boolean(bot.archivedAt);
  // The side column holds only the checklist; without one, the page uses the full width.
  const showChecklist = Boolean(checklist && !archived && !access.responderOnly);
  const canEdit = !readOnly && !archived && access.build && home.data.canEdit;
  const canManage = !readOnly && !archived && access.manage;
  const brand = (
    page?.settings as { brand?: { accent?: string; accentContrast?: string } } | undefined
  )?.brand;
  const orgColour = brand?.accentContrast ?? brand?.accent ?? null;
  const greeting = (home.data.fields as Record<string, { value?: unknown }>).introduction?.value as
    | string
    | undefined;
  const tryIt = (question?: string) => {
    setTryQuestion(question);
    setPanel("try");
  };
  const openItem = (id: keyof typeof CHECKLIST_TARGET) => {
    // 2 Dec: "Turn it on", when it's next, is done on the Home card, not deep in Fine-tune.
    if (
      id === "turn_on" &&
      checklist?.next === "turn_on" &&
      checklist.items.find(i => i.id === "turn_on")?.state === "todo" &&
      canEdit
    ) {
      go("overview", undefined, "next-step");
      return;
    }
    const target = targetOf(
      id,
      checklist?.items.find(i => i.id === id),
    );
    if (target === "try") {
      // FX2 R1: Try it spends the creator's free balance: editors and owners only.
      if (canEdit) tryIt();
      return;
    }
    go(target.section, target.part, target.block);
  };
  // The knowledge book's passage actions open the saved copilot with the passage attached.
  const askCopilot: AskCopilot | undefined =
    copilotOn && canEdit
      ? (chunk, ask) => {
          setCopilotRequest(copilotRequestFor(chunk, ask));
          setPanel("change");
        }
      : undefined;
  const props = {
    bot,
    home: home.data,
    canEdit,
    canManage,
    go,
    tryIt: canEdit ? tryIt : undefined,
    askCopilot,
  };

  const panelLabel =
    panel === "try"
      ? HOME.tryPanel.title
      : panel === "change"
        ? COPY.change.title
        : panel === "settings"
          ? HOME.more.settings
          : HOME.more.engine;

  const panelContent = readOnly ? null : panel === "change" && copilotOn ? (
    <HomeCopilotPanel
      chatbotId={bot.id}
      canEdit={canEdit}
      live={bot.status === ChatbotStatus.LIVE}
      screen={section}
      request={copilotRequest}
      onTryIt={canEdit ? question => tryIt(question) : undefined}
      onChanged={() => {
        void refetch();
        void home.refetch();
      }}
      header={
        <header className="ally-home__panel-head">
          <h2 className="ally-home__panel-title">{COPY.change.title}</h2>
          <Button variant={ButtonVariant.TERTIARY} type="button" onClick={() => setPanel(null)}>
            {HOME.tryPanel.close}
          </Button>
        </header>
      }
    />
  ) : panel === "change" ? (
    <ChangePanel
      botId={bot.id}
      canEdit={canEdit}
      onClose={() => setPanel(null)}
      onApplied={run => {
        void refetch();
        void home.refetch();
        saves.changed(run);
      }}
      onUndone={() => {
        void refetch();
        void home.refetch();
      }}
    />
  ) : panel === "try" && canEdit ? (
    <TryIt
      bot={bot}
      page={page ?? null}
      question={tryQuestion}
      onClose={() => {
        setPanel(null);
        setTryQuestion(undefined);
      }}
      // OX1 U8: "Improve this answer" opens the copilot with the reply; it proposes, Approve applies.
      onImprove={
        copilotOn
          ? request => {
              setCopilotRequest(request);
              setPanel("change");
            }
          : undefined
      }
    />
  ) : panel === "engine" ? (
    <EnginePanel bot={bot} onClose={() => setPanel(null)} onTry={() => setPanel("try")} />
  ) : panel === "settings" ? (
    <SettingsPanel bot={bot} onClose={() => setPanel(null)} />
  ) : null;

  const render = (id: SectionId) => {
    switch (id) {
      case "build":
        return (
          <BuildSection
            {...props}
            part={part === "checkup" || part === "tune" ? part : "personality"}
            onPart={next => go("build", next)}
          />
        );
      case "knowledge":
        return (
          <KnowledgeSection
            {...props}
            part={part === "lists" || part === "media" ? part : "knows"}
            onPart={next => go("knowledge", next)}
            openKey={fromUrl.tool}
          />
        );
      case "channels":
        return (
          <ChannelsSection
            {...props}
            part={
              part === "templates" || part === "contacts" || part === "campaigns" ? part : "reach"
            }
            onPart={next => go("channels", next)}
          />
        );
      case "settings":
        return <SettingsSection {...props} />;
      case "conversations":
        return <ConversationsSection {...props} />;
      case "overview":
      default:
        return (
          <OverviewSection
            {...props}
            openAllNumbers={params.get("tab") === "usage"}
            openChange={canEdit ? () => setPanel("change") : undefined}
          />
        );
    }
  };

  return (
    <ReadOnlyContext.Provider value={readOnly}>
      <HomeSavesContext.Provider value={saves}>
        <ChatbotContext.Provider value={bot.id} key={bot.id}>
          {/* The embedded classic pieces report unsaved edits; the home saves as it goes. */}
          <UnsavedChangesContext.Provider value={noop}>
            <div
              className="ally-v2 ally-gb ally-home"
              data-testid="assistant-home"
              data-section={section}
              data-part={part ?? undefined}
            >
              <header
                className="ally-home__top ally-home__top--face"
                style={
                  {
                    "--ally-org": orgColour ?? "var(--ally-accent)",
                  } as React.CSSProperties
                }
              >
                <nav className="ally-home__crumb ally-small" aria-label="Breadcrumb">
                  <Link
                    to={archived ? `${ROUTES.WHATSAPP_BOT}?archived=1` : ROUTES.WHATSAPP_BOT}
                    className="ally-link"
                  >
                    {archived ? HOME.archived.back : HOME.breadcrumb}
                  </Link>
                  <span aria-hidden="true"> / </span>
                  <span aria-current="page">{bot.name}</span>
                </nav>
                <div className="ally-home__title-row">
                  {/* UX2 (§7): the assistant's face: its initial in the organisation's colour,
                      its name and its greeting. */}
                  <div className="ally-home__identity">
                    <AssistantAvatar name={bot.name} colour={orgColour} />
                    <div className="ally-home__identity-text">
                      <h1 className="ally-home__title">{bot.name}</h1>
                      <AssistantGreeting text={greeting} />
                    </div>
                  </div>
                  {!readOnly && <AssistantSwitcher bot={bot} section={section} phone={phone} />}
                  <StatusPill bot={bot} />
                  {showChecklist && checklist && (
                    <ChecklistPill checklist={checklist} onOpen={openItem} />
                  )}
                  <span className="ally-small ally-home__saving" aria-live="polite">
                    {saveState === "saving"
                      ? HOME.saving.saving
                      : saveState === "failed"
                        ? HOME.saving.failed
                        : saveState === "saved"
                          ? HOME.saving.saved
                          : canEdit && bot.status !== "live"
                            ? HOME.saving.asYouGo
                            : ""}
                  </span>
                  {/* UX3 (U10): once it's on, changes are drafts until Publish changes: say so. */}
                  {!readOnly && !archived && bot.status === "live" && saveState !== "saving" && (
                    <LiveState botId={bot.id} canEdit={canEdit} />
                  )}
                  {!archived && !access.responderOnly && readOnly && page?.saved && (
                    <div className="ally-home__actions">
                      <a
                        className="ally-btn ally-btn--secondary ally-home__open-page"
                        href={page.link}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {HOME.openPage}
                      </a>
                    </div>
                  )}
                  {!archived && !access.responderOnly && !readOnly && (
                    <div className="ally-home__actions">
                      {canEdit && (
                        <Button
                          variant={ButtonVariant.TERTIARY}
                          type="button"
                          aria-pressed={panel === "change"}
                          onClick={() => setPanel(p => (p === "change" ? null : "change"))}
                        >
                          {COPY.change.title}
                        </Button>
                      )}
                      {page?.saved && (
                        <a
                          className="ally-btn ally-btn--secondary ally-home__open-page"
                          href={page.link}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {HOME.openPage}
                        </a>
                      )}
                      {/* 2 Dec: turning on in view, once the go-live check passes. */}
                      {canEdit && bot.status !== "live" && bot.status !== "paused" && (
                        <TurnOnButton botId={bot.id} />
                      )}
                      {canEdit && (
                        <Button
                          variant={ButtonVariant.PRIMARY}
                          type="button"
                          aria-pressed={panel === "try"}
                          onClick={() => setPanel(p => (p === "try" ? null : "try"))}
                        >
                          {HOME.tryIt}
                        </Button>
                      )}
                      <MoreMenu
                        label={HOME.more.more}
                        items={[
                          ...(page?.saved
                            ? [
                                {
                                  label: HOME.openPage,
                                  href: page.link,
                                  external: true,
                                  phoneOnly: true,
                                },
                              ]
                            : []),
                          // Owners only (A1; Ally staff before): how it answers, and its own settings.
                          ...(canManage
                            ? [
                                { label: HOME.more.engine, onSelect: () => setPanel("engine") },
                                { label: HOME.more.settings, onSelect: () => setPanel("settings") },
                              ]
                            : []),
                        ]}
                      />
                    </div>
                  )}
                </div>
                {archived && (
                  <div className="ally-home__archived" role="status">
                    <p className="ally-small">
                      {fill(HOME.archived.banner, { date: day(bot.archivedAt!) })}
                    </p>
                    {access.manage && (
                      <Button
                        variant={ButtonVariant.TERTIARY}
                        type="button"
                        disabled={restoring}
                        onClick={async () => {
                          if (await restore(bot)) {
                            void refetch();
                            void home.refetch();
                          }
                        }}
                      >
                        {HOME.archived.restore}
                      </Button>
                    )}
                  </div>
                )}
              </header>

              {/* The sections as tabs across the top, so they're always in view; the checklist has the
                  side column to itself. */}
              <nav
                className="ally-home__nav"
                aria-label={bot.name}
                hidden={shown.length < 2}
                data-testid="home-nav"
              >
                <ul>
                  {shown.map(id => (
                    <li key={id}>
                      <button
                        type="button"
                        className="ally-home__nav-item"
                        aria-current={id === section ? "page" : undefined}
                        onClick={() => go(id)}
                      >
                        {STRUCTURE.sections[id]}
                        {id === "knowledge" && bot.stats.openUnanswered > 0 && (
                          <span className="ally-home__count">{bot.stats.openUnanswered}</span>
                        )}
                        {id === "conversations" && (bot.waitingForPerson ?? 0) > 0 && (
                          <span className="ally-home__count" data-testid="waiting-count">
                            {bot.waitingForPerson}
                          </span>
                        )}
                        {id === "conversations" &&
                          !(bot.waitingForPerson ?? 0) &&
                          (inboxCounts?.unread ?? 0) > 0 && (
                            <span
                              className="ally-home__count ally-home__count--quiet"
                              data-testid="unread-count"
                              aria-label={fill(STRUCTURE.inboxTab.unread, {
                                n: inboxCounts?.unread ?? 0,
                              })}
                            >
                              {inboxCounts?.unread}
                            </span>
                          )}
                        {id === "conversations" && (inboxCounts?.people?.live ?? 0) > 0 && (
                          <span
                            className="ally-home__live"
                            data-testid="live-dot"
                            role="img"
                            aria-label={fill(STRUCTURE.inboxTab.live, {
                              n: inboxCounts?.people?.live ?? 0,
                            })}
                            title={fill(STRUCTURE.inboxTab.live, {
                              n: inboxCounts?.people?.live ?? 0,
                            })}
                          />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>

              <div
                className={`ally-home__body ally-home__body--no-left${
                  panel ? " ally-home__body--panel" : ""
                }`}
              >
                <main className="ally-home__main" ref={mainRef} data-testid={`section-${section}`}>
                  {section === "overview" && checklist && canEdit && (
                    <NextStepCard
                      checklist={checklist}
                      onOpen={openItem}
                      turnOn={
                        <TurnOnNow
                          botId={bot.id}
                          onFix={() => {
                            const t = CHECKLIST_TARGET.turn_on;
                            if (t !== "try") go(t.section, t.part, t.block);
                          }}
                          onAddPeople={() => openItem("who")}
                        />
                      }
                      resume={
                        <ResumeNow botId={bot.id} label={CHECKLIST_COPY.nextCard.action.turn_on} />
                      }
                    />
                  )}
                  {render(section)}
                </main>

                {panel && docked && (
                  <aside className="ally-home__panel" aria-label={panelLabel}>
                    {panelContent}
                  </aside>
                )}
              </div>

              {panel && !docked && (
                <Sheet
                  label={panelLabel}
                  onClose={() => setPanel(null)}
                  side={phone ? "bottom" : "right"}
                  testId="home-sheet"
                >
                  {panelContent}
                </Sheet>
              )}

              {undo && (
                <Toast
                  key={undo.key}
                  message={undo.message ?? COPY.look.changed}
                  actionLabel={COPY.look.undo}
                  onAction={undo.run}
                  onDone={() => setUndo(null)}
                />
              )}
            </div>
          </UnsavedChangesContext.Provider>
        </ChatbotContext.Provider>
      </HomeSavesContext.Provider>
    </ReadOnlyContext.Provider>
  );
};

const noop = () => undefined;

const StatusPill: React.FC<{ bot: Chatbot }> = ({ bot }) =>
  bot.archivedAt ? (
    <span className="ally-badge ally-badge--muted ally-home__status">{HOME.archived.badge}</span>
  ) : (
    <span className={`ally-badge ally-home__status ally-home__status--${bot.status}`}>
      {STATUS_LABEL[bot.status]}
    </span>
  );

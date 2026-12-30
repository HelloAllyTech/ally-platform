import React, { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useState } from "react";

import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useScrollFade } from "@ally-ui-mono/design-system";
import {
  useGetArchivedChatbotsQuery,
  useGetChatbotsQuery,
  useGetChecklistSummariesQuery,
  useGetTemplateCatalogueQuery,
} from "@api";
import type { AssistantChecklistSummary } from "@api";
import { EmptyState } from "@components";
import { ASSISTANT_HEADER_SLOT_ID } from "@components/assistant-only/headerSlot";
import { Input } from "@components/v2";
import { en, ROUTES } from "@constants";
import { Chatbot } from "@types";

import { isBlankDraft } from "./blank";
import { BUILDER_HOME } from "./copy";
import { EmptyChatbotsArt } from "./EmptyChatbotsArt";
import { TemplatePreview } from "./TemplatePreview";
import { chatbotAccess } from "../AssistantHome/access";
import { HOME } from "../AssistantHome/copy";
import { CHECKLIST_COPY } from "../AssistantHome/copy/checklist";
import { UX3_COPY } from "../AssistantHome/copy/ux3";
import { day } from "../AssistantHome/dates";
import { itemLine } from "../AssistantHome/ui/ChecklistRail";
import { MoreMenu } from "../AssistantHome/ui/Menu";
import { RemoveDialog } from "../AssistantHome/ui/RemoveDialog";
import { useRestoreAssistant } from "../AssistantHome/ui/useRestoreAssistant";
import { LowBudgetBanner } from "../Credits/LowBudgetBanner";
import { TemplateGallery } from "../Login/TemplateGallery";
import { SCRATCH } from "../Onboarding/flow/groups";
import { startPath } from "../Onboarding/flow/pendingStart";
import { groupOf, startTemplates } from "../Onboarding/flow/startList";
import { STATIC_TILES } from "../Onboarding/flow/staticTiles";
import { fill, LoadError } from "../WhatsAppBot/shared";

import type { LandingTab, LandingTile } from "../Onboarding/flow/staticTiles";

import "../../components/v2/core/tokens.css";
import "../AssistantHome/ui/scale.css";
import "../Login/landing.css";
import "../Onboarding/flow/flow.css";
import "../WhatsAppBot/list-page.css";

// The credits content (and its charts) loads only when the Credits tab is first opened.
const CreditsPanel = lazy(() =>
  import("../Credits/MyCredits").then(m => ({ default: m.MyCreditsPanel })),
);

const t = en.whatsappBot.bots;
const c = BUILDER_HOME;

/**
 * Where a card opens: always its home, with the checklist (UX3, U12). The setup's working copy
 * stays "active" after setup, so "an unfinished setup" could never be told from a finished one,
 * and the old one-page setup reopened for assistants that were long set up.
 */
export const botTarget = (bot: Chatbot): string => ROUTES.CHATBOT_DETAIL.replace(":botId", bot.id);

/** UX3 (U13, U26): the card's words, one set everywhere, with plurals. */
const cardMessages = (n: number) =>
  n === 1 ? UX3_COPY.card.messagesOne : fill(UX3_COPY.card.messages, { n });
const canUse = (n: number) =>
  n === 0
    ? UX3_COPY.card.nobodyCanUse
    : n === 1
      ? UX3_COPY.card.canUseOne
      : fill(UX3_COPY.card.canUse, { n });

/**
 * The builder's home: three tabs (`?tab=`). Create new bot shows every template (picking one opens
 * the setup with it chosen); Manage your bots lists the chatbots to open, in Active / Drafts / Archived
 * views (`?view=`), with a count of conversations waiting for a person on the cards of people who
 * can respond, edit or own; Credits is the credits page's content. The title is drawn in the
 * shell's slim top bar (`ASSISTANT_HEADER_SLOT_ID`), or inline when there is none.
 * Inbox, Connectors, Defaults and Library are gone from here (Defaults, Library and Connectors
 * are the staff page, `ROUTES.ASSISTANT_DEFAULTS`).
 *
 * Gated like every page here: the `whatsapp_bot` sidebar entry, and open to anyone signed in on
 * the route (it lists only the chatbots they're on).
 */
export const BuilderHome: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetChatbotsQuery();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = viewFromParams(params);
  const [query, setQuery] = useState("");
  const canCreate = Boolean(data?.canCreate);
  // While the list loads we do not yet know, so the full row shows rather than jumping in.
  const canSeeAll = canCreate || isLoading;
  // FIX-14DEC 8 (UI12): someone with bots comes back to act on them: Manage your bots first.
  const hasBots = (data?.chatbots ?? []).some(bot => !isBlankDraft(bot));
  const tab = tabFromParams(params, canSeeAll, hasBots);
  // With no `?tab=`, whether this is the Create tab or the only tab waits on the list (can they make
  // bots?), so the panel holds a skeleton rather than flashing the template gallery.
  const tabUndecided =
    isLoading && !params.has("tab") && !params.has("view") && !params.has("archived");
  // UX3 Part 2: the new onboarding works on a phone and makes nothing until the first answer,
  // so New assistant opens it at any width (the old 1280px floor is gone).

  // Blank, untouched drafts are left out of the grid and the counts.
  // UX2 (§1): newest first, so the one just made is at the top, not after 49 others.
  const bots = (data?.chatbots ?? [])
    .filter(bot => !isBlankDraft(bot))
    .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));

  // On exactly one chatbot with no right to create another: open it straight (here, not in
  // DefaultRedirect, and with `replace`, so Back never bounces off this page into it again).
  const openStraight =
    !isLoading &&
    !isError &&
    !canCreate &&
    !params.has("view") &&
    !params.has("archived") &&
    !params.has("tab")
      ? bots.length === 1
      : false;
  useEffect(() => {
    if (openStraight) navigate(botTarget(bots[0]), { replace: true });
  }, [openStraight]); // eslint-disable-line react-hooks/exhaustive-deps

  // The title lives in the shell's slim top bar when it has a slot for it.
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setHeaderSlot(document.getElementById(ASSISTANT_HEADER_SLOT_ID));
  }, []);

  // The top tabs and the Manage your bots views are `?tab=` and `?view=`. Create new bot is the
  // default tab (no param) and All the default view; a view is only ever set on the bots tab, so
  // it keeps `tab=bots`.
  const setTab = (next: BuilderTab) =>
    setParams(next === defaultTab(hasBots) ? {} : { tab: next }, { replace: true });
  const setView = (next: BuilderView) =>
    setParams(
      next === "all"
        ? defaultTab(hasBots) === "bots"
          ? {}
          : { tab: "bots" }
        : { tab: "bots", view: next },
      { replace: true },
    );
  const create = () => setTab("create");
  // Archived chatbots are fetched only for the views that show them (and count them).
  const archived = useGetArchivedChatbotsQuery(undefined, {
    skip: tab !== "bots" || (view !== "archived" && view !== "all"),
  });
  // The search box narrows every view and every count, as the template gallery's does.
  const found = bots.filter(bot => botMatches(bot, query));
  const archivedBots = (archived.data?.chatbots ?? []).filter(bot => botMatches(bot, query));

  return (
    <div className="ally-v2 ally-gb ally-list-page" data-testid="builder-home">
      {headerSlot ? (
        createPortal(
          <>
            {/* The logo beside it already says "Good Bots", so the title is kept for screen readers only. */}
            <h1 className="sr-only">{c.title}</h1>
          </>,
          headerSlot,
        )
      ) : (
        <header className="ally-list-page__head">
          <div className="ally-list-page__title">
            <h1 className="ally-display">{c.title}</h1>
          </div>
        </header>
      )}
      <div className="ally-list-page__body">
        {/* FX2: the creator hears when an assistant's budget runs low, before customers are cut off.
            Only the creator can read their credits; for anyone else the banner draws nothing. */}
        <LowBudgetBanner />

        {/* FIX-14DEC 8 (UI12): the pitch is for a first visit; with bots it took half the screen
            every time. While the list loads it stays out, so it never flashes. */}
        {!isLoading && !hasBots && (
          <div className="ally-gb-hero">
            <h2 className="ally-gb-hero__headline">
              {c.headline.before} <em>{c.headline.em}</em>
            </h2>
            <p className="ally-gb-hero__sub">{c.subline}</p>
          </div>
        )}

        <section data-testid="choice-open">
          <div className="ally-list-page__tabbar">
            <TabStrip
              items={tabItems(canSeeAll)}
              value={tab}
              onChange={setTab}
              label={c.tabs.label}
              idPrefix={TAB_ID}
              panelId={TAB_PANEL_ID}
            />
          </div>
          <div role="tabpanel" id={TAB_PANEL_ID} aria-labelledby={`${TAB_ID}-${tab}`}>
            {tabUndecided ? <ListSkeleton /> : tab === "create" && <CreateTab />}
            {tab === "credits" && (
              <div className="ally-gb corner-drawer__plan" data-testid="builder-credits">
                <Suspense fallback={<p className="ally-small">{c.creditsLoading}</p>}>
                  <CreditsPanel />
                </Suspense>
              </div>
            )}
            {!tabUndecided && tab === "bots" && (
              <>
                <Input
                  type="search"
                  className="ally-flow__search ally-landing__search"
                  aria-label={c.search}
                  placeholder={c.search}
                  value={query}
                  data-testid="bots-search"
                  onChange={e => setQuery(e.target.value)}
                />
                <TabStrip
                  items={VIEWS.map(id => ({
                    id,
                    label: c.views[id],
                    // RX1 K18: no count until the bots are in; "All 0 · Live 0" read as none.
                    count:
                      id === "archived"
                        ? archived.data
                          ? archivedBots.length
                          : undefined
                        : isLoading || !data
                          ? undefined
                          : id === "all"
                            ? found.length + (archived.data ? archivedBots.length : 0)
                            : found.filter(bot => (bot.status === "draft") === (id === "drafts"))
                                .length,
                  }))}
                  value={view}
                  onChange={setView}
                  label={c.views.label}
                  idPrefix={VIEW_TAB_ID}
                  panelId={VIEW_PANEL_ID}
                  sub
                />
                <div role="tabpanel" id={VIEW_PANEL_ID} aria-labelledby={`${VIEW_TAB_ID}-${view}`}>
                  <ChatbotList
                    view={view}
                    query={query}
                    loading={
                      view === "archived"
                        ? archived.isLoading
                        : isLoading || openStraight || (view === "all" && archived.isLoading)
                    }
                    error={view !== "archived" && isError}
                    onRetry={() => void refetch()}
                    bots={found}
                    archivedBots={archivedBots}
                    archivedError={archived.isError}
                    onRetryArchived={() => void archived.refetch()}
                    canCreate={canCreate}
                    onCreate={create}
                  />
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

type BuilderTab = "create" | "bots" | "credits";
type BuilderView = "all" | "active" | "drafts" | "archived";

const VIEWS: BuilderView[] = ["all", "active", "drafts", "archived"];
const TAB_ID = "builder-tab";
const TAB_PANEL_ID = "builder-tab-panel";
const VIEW_TAB_ID = "builder-view-tab";
const VIEW_PANEL_ID = "builder-view-panel";

/** People who cannot make bots see Manage your bots alone: nothing to create, and no credits of their own. */
const tabItems = (canCreate: boolean): { id: BuilderTab; label: string }[] =>
  canCreate
    ? [
        { id: "create", label: c.tabs.create },
        { id: "bots", label: c.tabs.bots },
        { id: "credits", label: c.tabs.credits },
      ]
    : [{ id: "bots", label: c.tabs.bots }];

/** FIX-14DEC 8: the tab with no `?tab=`: their bots once they have some, else Create new bot. */
const defaultTab = (hasBots: boolean): BuilderTab => (hasBots ? "bots" : "create");

/**
 * Opens on Manage your bots for someone with bots, Create new bot for someone without (FIX-14DEC
 * 8). People who cannot make bots only have Manage your bots. An older link with no `?tab=` but a
 * `?view=` or `?archived=1` is a link to the list, so it stays there.
 */
const tabFromParams = (
  params: URLSearchParams,
  canCreate: boolean,
  hasBots = false,
): BuilderTab => {
  if (!canCreate) return "bots";
  const tab = params.get("tab");
  if (tab === "create" || tab === "bots" || tab === "credits") return tab;
  return params.has("view") || params.has("archived") ? "bots" : defaultTab(hasBots);
};

/** `?view=` picks the view; the old `?archived=1` link (from a chatbot's page) lands on Archived. */
const viewFromParams = (params: URLSearchParams): BuilderView => {
  const view = params.get("view");
  if (view === "drafts" || view === "archived") return view;
  if (view === "active") return view;
  return params.get("archived") === "1" ? "archived" : "all";
};

/** A row of tabs with arrow-key movement; `sub` is the smaller row inside a tab. */
function TabStrip<T extends string>({
  items,
  value,
  onChange,
  label,
  idPrefix,
  panelId,
  sub = false,
}: {
  items: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (next: T) => void;
  label: string;
  idPrefix: string;
  panelId: string;
  sub?: boolean;
}) {
  // At phone width the row scrolls sideways: fade the end that has more, so it never reads as cut off.
  const fade = useScrollFade<HTMLDivElement>();
  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = items.findIndex(item => item.id === value);
    const next = items[(at + step + items.length) % items.length].id;
    onChange(next);
    document.getElementById(`${idPrefix}-${next}`)?.focus();
  };
  // The second row wears the template gallery's category tabs (label, count, accent underline).
  const row = (
    <div
      ref={fade.ref}
      onScroll={fade.onScroll}
      style={fade.style}
      className={sub ? "ally-landing__tabs" : "ally-list-page__tabs"}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {items.map(item => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={`${idPrefix}-${item.id}`}
          aria-selected={value === item.id}
          aria-controls={panelId}
          tabIndex={value === item.id ? 0 : -1}
          className={sub ? "ally-landing__tab" : "ally-list-page__tab"}
          onClick={() => onChange(item.id)}
        >
          {item.label}
          {sub && item.count !== undefined && (
            <span className="ally-landing__count">{item.count}</span>
          )}
        </button>
      ))}
    </div>
  );
  return sub ? (
    <div className="ally-landing__bar" style={{ marginBottom: 20 }}>
      {row}
    </div>
  ) : (
    row
  );
}

/** A template the signed-out list has no row for still gets a tab: the one its group belongs to. */
const tabOf = (group: string): LandingTab =>
  group === "support" || group === "sessions" || group === "services" || group === "supporters"
    ? group
    : "team";

/**
 * Every template the account can start from, as the landing page's tiles: the catalogue decides
 * which exist, and the landing page's list supplies each one's tab, popularity and date.
 */
const galleryTiles = (catalogue: Parameters<typeof startTemplates>[0]): LandingTile[] => {
  if (!catalogue) return STATIC_TILES;
  return startTemplates(catalogue).map(t => {
    const known = STATIC_TILES.find(tile => tile.id === t.id);
    return {
      id: t.id,
      name: t.name,
      line: t.one_liner,
      group: t.group,
      tab: known?.tab ?? tabOf(groupOf(t.id, t.group)),
      added: known?.added ?? "0000-00-00",
      installs: known?.installs ?? 0,
    };
  });
};

/** The landing page's template gallery (search, a tab per use case, sort); a pick opens the setup. */
const CreateTab: React.FC = () => {
  const navigate = useNavigate();
  const catalogue = useGetTemplateCatalogueQuery();
  const tiles = useMemo(() => galleryTiles(catalogue.data), [catalogue.data]);
  // FIX-14DEC (UI4): a template opens "What you get" first; Start blank goes straight in.
  const [previewing, setPreviewing] = useState<string | null>(null);
  const start = (id: string) => navigate(startPath(ROUTES.CHATBOT_NEW, id));
  const shown = previewing ? tiles.find(t => t.id === previewing) : null;
  return (
    <div data-testid="builder-create">
      <TemplateGallery
        tiles={tiles}
        onChoose={id => (id === SCRATCH ? start(id) : setPreviewing(id))}
      />
      {previewing && (
        <TemplatePreview
          templateId={previewing}
          name={shown?.name ?? ""}
          onUse={() => start(previewing)}
          onClose={() => setPreviewing(null)}
        />
      )}
    </div>
  );
};

/** The search box: every word typed is in the bot's name, description or persona name. */
const botMatches = (bot: Chatbot, query: string): boolean => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text =
    `${bot.name} ${bot.description ?? ""} ${bot.persona?.displayName ?? ""}`.toLowerCase();
  return words.every(word => text.includes(word));
};

const ListSkeleton: React.FC = () => (
  <div className="ally-list-page__grid" aria-busy="true">
    {[0, 1, 2].map(n => (
      <span key={n} className="ally-card ally-list-page__card ally-list-page__card--skeleton" />
    ))}
  </div>
);

/** What the open view shows. */
const ChatbotList: React.FC<{
  view: BuilderView;
  query: string;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  bots: Chatbot[];
  archivedBots: Chatbot[];
  archivedError: boolean;
  onRetryArchived: () => void;
  canCreate: boolean;
  onCreate: () => void;
}> = ({
  view,
  query,
  loading,
  error,
  onRetry,
  bots,
  archivedBots,
  archivedError,
  onRetryArchived,
  canCreate,
  onCreate,
}) => {
  if (loading) return <ListSkeleton />;
  if (error) return <LoadError title={c.open.loadFailed} onRetry={onRetry} />;

  const searching = query.trim() !== "";
  const noMatch = (
    <p className="ally-small" role="status" data-testid="bots-none">
      {fill(c.noMatch, { query: query.trim() })}
    </p>
  );
  if (view === "archived") {
    if (searching && !archivedBots.length && !archivedError) return noMatch;
    return archivedError ? (
      <LoadError title={c.archivedLoadFailed} onRetry={onRetryArchived} />
    ) : archivedBots.length ? (
      <ArchivedCards bots={archivedBots} />
    ) : (
      <p className="ally-small" data-testid="archived-empty">
        {t.archived.empty}. {t.archived.emptyHint}
      </p>
    );
  }
  if (view === "all") {
    // Every good bot: the active and draft ones, then the archived ones.
    if (!bots.length && !archivedBots.length && !archivedError) {
      return searching ? (
        noMatch
      ) : (
        <ChatbotGrid bots={bots} canCreate={canCreate} onCreate={onCreate} />
      );
    }
    return (
      <>
        {bots.length > 0 && <ChatbotGrid bots={bots} canCreate={canCreate} onCreate={onCreate} />}
        {(archivedBots.length > 0 || archivedError) && (
          <div style={bots.length ? { marginTop: 16 } : undefined}>
            {archivedError ? (
              <LoadError title={c.archivedLoadFailed} onRetry={onRetryArchived} />
            ) : (
              <ArchivedCards bots={archivedBots} />
            )}
          </div>
        )}
      </>
    );
  }
  // Drafts are the bots still being set up; Active is every other one (live or paused).
  const shown = bots.filter(bot => (bot.status === "draft") === (view === "drafts"));
  if (!shown.length) {
    if (searching) return noMatch;
    if (bots.length) {
      return (
        <p className="ally-small" data-testid={`${view}-empty`}>
          {c.empty[view]}
        </p>
      );
    }
  }
  return <ChatbotGrid bots={shown} canCreate={canCreate} onCreate={onCreate} />;
};

/** Removed chatbots, most recent first. Opening one shows its page read-only. */
const ArchivedCards: React.FC<{ bots: Chatbot[] }> = ({ bots }) => {
  const navigate = useNavigate();
  const { restore, restoring } = useRestoreAssistant();
  return (
    <div className="ally-list-page__grid" data-testid="archived-grid">
      {bots.map(bot => {
        const owner = chatbotAccess(bot).manage;
        return (
          <div
            key={bot.id}
            className={`ally-list-page__card-wrap${owner ? " ally-list-page__card-wrap--menu" : ""}`}
          >
            <button
              type="button"
              onClick={() => navigate(ROUTES.CHATBOT_DETAIL.replace(":botId", bot.id))}
              className="ally-card ally-list-page__card ally-list-page__card--archived"
            >
              <span className="ally-list-page__card-top">
                <span className="ally-list-page__name">
                  <span className="ally-list-page__bot">{bot.name}</span>
                </span>
                {bot.archivedAt && (
                  <span className="ally-badge ally-badge--muted ally-list-page__status">
                    {fill(t.archived.removed, { date: day(bot.archivedAt) })}
                  </span>
                )}
              </span>
              <span className="ally-list-page__stats ally-small">
                <span>{cardMessages(bot.stats.messages)}</span>
              </span>
            </button>
            {owner && (
              <div className="ally-list-page__menu">
                <MoreMenu
                  label={fill(HOME.overview.moreFor, { name: bot.name })}
                  items={[
                    {
                      label: HOME.archived.restore,
                      onSelect: () => {
                        if (!restoring) void restore(bot);
                      },
                    },
                  ]}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

/**
 * UX3 (U12, U14): "3 of 13 done · Open", the home's own count, and the checklist's first problem
 * in its words ("! A file couldn't be read"). Nothing until the summary arrives.
 */
const CardProgress: React.FC<{
  summary: AssistantChecklistSummary | undefined;
  /** FIX-14DEC 8 (UI12): a live bot's card says Live, not "8 of 13 done"; a problem still shows. */
  live?: boolean;
}> = ({ summary, live = false }) => {
  if (!summary) return null;
  const line = summary.problem ? itemLine(summary.problem) : null;
  if (live && !(summary.problem && line)) return null;
  return (
    <span className="ally-list-page__progress" data-testid="card-progress">
      {!live && (
        <span className="ally-small">
          {fill(UX3_COPY.card.progress, { done: summary.done, total: summary.total })} ·{" "}
          <span className="ally-link">{UX3_COPY.card.open}</span>
        </span>
      )}
      {summary.problem && line && (
        <span className="ally-small ally-list-page__problem" data-testid="card-problem">
          ! {CHECKLIST_COPY.items[summary.problem.id]}: {line}
        </span>
      )}
    </span>
  );
};

const ChatbotGrid: React.FC<{ bots: Chatbot[]; canCreate: boolean; onCreate: () => void }> = ({
  bots,
  canCreate,
  onCreate,
}) => {
  const navigate = useNavigate();
  // Owners can remove a chatbot they no longer want, finished or not, without opening it.
  const [removing, setRemoving] = useState<Chatbot | null>(null);
  // UX3 (U12, U14): each card's checklist count and first problem, in one call.
  const { data: summaries } = useGetChecklistSummariesQuery(
    bots.slice(0, 50).map(b => b.id),
    { skip: !bots.length },
  );
  const summaryOf = (id: string) => summaries?.find(s => s.id === id);
  if (!bots.length) {
    return (
      <EmptyState
        title={c.open.emptyTitle}
        subtitle={canCreate ? c.open.emptyCreate : c.open.emptyMember}
        actionLabel={c.open.emptyAction}
        onAction={onCreate}
        illustration={<EmptyChatbotsArt />}
        hideActionButton={!canCreate}
      />
    );
  }
  return (
    <div className="ally-list-page__grid">
      {bots.map(bot => {
        const access = chatbotAccess(bot);
        const waiting = access.converse ? (bot.waitingForPerson ?? 0) : 0;
        return (
          <div
            key={bot.id}
            className={`ally-list-page__card-wrap${
              access.manage ? " ally-list-page__card-wrap--menu" : ""
            }`}
          >
            <button
              type="button"
              onClick={() => navigate(botTarget(bot))}
              className="ally-card ally-list-page__card"
            >
              <span className="ally-list-page__card-top">
                <span className="ally-list-page__name">
                  <span className="ally-list-page__bot">{bot.name}</span>
                  {bot.persona.displayName && bot.persona.displayName !== bot.name && (
                    <span className="ally-small">{bot.persona.displayName}</span>
                  )}
                </span>
                <span className="ally-list-page__badges">
                  {/* FIX-14DEC 8 (UI12): people waiting are the first thing to see, in red,
                      beside the one status; it was a small grey tag further down. */}
                  {waiting > 0 && (
                    <span
                      className="ally-badge ally-list-page__waiting"
                      data-testid={`waiting-${bot.id}`}
                    >
                      {fill(c.waiting, { count: waiting })}
                    </span>
                  )}
                  <span
                    className={`ally-badge ally-list-page__status ally-list-page__status--${bot.status}`}
                  >
                    {UX3_COPY.status[bot.status]}
                  </span>
                </span>
              </span>
              {bot.description && (
                <span className="ally-small ally-list-page__desc">{bot.description}</span>
              )}
              <CardProgress summary={summaryOf(bot.id)} live={bot.status === "live"} />
              <span className="ally-list-page__channels">
                {bot.connectors.length ? (
                  bot.connectors.map(connector => (
                    <span key={connector.id} className="ally-badge ally-badge--muted">
                      {connector.typeLabel} {connector.summary?.address ?? ""}
                    </span>
                  ))
                ) : (
                  <span className="ally-small">{t.noConnector}</span>
                )}
              </span>
              <span className="ally-list-page__stats ally-small">
                <span>{cardMessages(bot.stats.messages)}</span>
                {/* UX3 (U14): who can use it, the checklist's count; not who chatted. */}
                <span>
                  {/* SV3-15 (E-28): an open page is not "nobody". */}
                  {bot.pageOpen && !bot.audienceCount
                    ? UX3_COPY.card.openCanUse
                    : canUse(bot.audienceCount ?? 0)}
                </span>
                <span className="ally-list-page__role">
                  {access.roles.map(role => t.role[role]).join(" · ")}
                </span>
              </span>
            </button>
            {access.manage && (
              <div className="ally-list-page__menu">
                <MoreMenu
                  label={fill(HOME.overview.moreFor, { name: bot.name })}
                  items={[
                    { label: HOME.overview.remove, danger: true, onSelect: () => setRemoving(bot) },
                  ]}
                />
              </div>
            )}
          </div>
        );
      })}
      {removing && <RemoveDialog bot={removing} onClose={() => setRemoving(null)} />}
    </div>
  );
};

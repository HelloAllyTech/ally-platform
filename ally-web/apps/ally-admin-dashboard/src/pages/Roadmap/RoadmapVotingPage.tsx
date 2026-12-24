import React, { useState } from "react";

import { Link, useNavigate } from "react-router-dom";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { SidePanel } from "@ally-ui-mono/ui-shared";
import {
  useGetNextRoadmapPairQuery,
  usePickRoadmapPairMutation,
  useSkipRoadmapPairMutation,
} from "@api";
import { Button } from "@components";
import { getButtonStyles } from "@components/button/buttonStyles";
import { InlineLoading } from "@components/design-system-v2/adapters/Controls";
import { ButtonVariant } from "@components/types";
import { ROUTES, en } from "@constants";
import type { RoadmapPairIdea, RoadmapVotingPair } from "@types";

import { IdeaView } from "./components/IdeaView";
import { VOTING_TAB_ID, QueueTabRow } from "./components/QueueLeadTabs";
import { RoadmapBottomBar } from "./components/RoadmapBottomBar";
import {
  ListBarFilter,
  ListBarSort,
  QuickSearchButton,
  RoadmapListBar,
} from "./components/RoadmapListBar";
import { RoadmapTopNav } from "./components/RoadmapTopNav";
import { hasReadingPane, useRoadmapBreakpoint } from "./hooks/useRoadmapBreakpoint";
import { useKeyboardInset } from "./hooks/useVisualViewport";

const copy = () => en.roadmapVoting;

/** "Medium · Learning": the size and the product goal an idea is filed under. */
const metaOf = (idea: RoadmapPairIdea): string => {
  const size = idea.effort ? en.roadmapPick.sizes[idea.effort] : null;
  return [size, idea.productGoal].filter(Boolean).join(" · ");
};

/** How much room a card has: a row of the board, a whole pair on a tablet, or a phone's two. */
type Density = "row" | "full" | "phone";

interface IdeaCardProps {
  idea: RoadmapPairIdea;
  /** 1 or 2: the left or right card of its pair. */
  position: number;
  /** Which pair of the board, 1-based; absent when there is only ever one pair. */
  pairNumber?: number;
  disabled: boolean;
  saving: boolean;
  /**
   * `row`: one of five pairs on a laptop's board, so the text is clamped and "Open idea" reads the
   * rest. `phone`: both cards have to fit on one screen, so the card is tight too. `full`: a tablet's
   * single pair, where a long idea scrolls inside its card.
   */
  density: Density;
  onChoose: () => void;
  /** Given, "Open idea" opens the idea beside the board instead of in a new tab. */
  onOpen?: () => void;
}

/** One of the two ideas: its text, and the button that chooses it. */
const IdeaCard: React.FC<IdeaCardProps> = ({
  idea,
  position,
  pairNumber,
  disabled,
  saving,
  density,
  onChoose,
  onOpen,
}) => {
  const meta = metaOf(idea);
  const tight = density !== "full";
  const buttonSize = tight ? "sm" : undefined;
  const linkClass = `${getButtonStyles(ButtonVariant.TERTIARY)} inline-flex items-center justify-center no-underline ${
    tight ? "h-8 px-3 py-1 text-sm" : "h-10 px-4 py-2 text-base"
  }`;
  return (
    <article
      aria-label={copy().cardLabel(position, pairNumber)}
      className={`flex min-w-0 flex-col border border-t-4 border-border-light border-t-primary-500 bg-white ${
        tight ? "gap-1.5 p-3" : "gap-3 p-5"
      }`}
      data-testid={`voting-card-${pairNumber ?? 1}-${position}`}
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-xs tabular-nums tracking-wide text-primary-700">
          {idea.displayCode}
        </span>
        {tight && meta && <span className="text-xs italic text-typography-secondary">{meta}</span>}
      </div>
      <h2
        title={idea.title}
        className={`m-0 break-words font-semibold leading-snug text-typography-primary ${
          density === "phone"
            ? "line-clamp-3 text-base"
            : density === "row"
              ? "line-clamp-2 text-base"
              : "text-xl"
        }`}
      >
        {idea.title}
      </h2>
      {!tight && meta && <p className="m-0 text-sm italic text-typography-secondary">{meta}</p>}
      {idea.body &&
        (tight ? (
          <p
            className={`m-0 break-words text-sm leading-snug text-typography-secondary ${
              density === "row" ? "line-clamp-3" : "line-clamp-2"
            }`}
          >
            {idea.body}
          </p>
        ) : (
          // A long idea scrolls inside its card, so the two cards stay level and Choose stays in view.
          <p
            tabIndex={0}
            className="m-0 max-h-[40vh] overflow-y-auto whitespace-pre-line break-words text-base leading-relaxed text-typography-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500"
          >
            {idea.body}
          </p>
        ))}
      <div className={`mt-auto flex flex-wrap items-center ${tight ? "gap-2 pt-1" : "gap-3 pt-2"}`}>
        <Button
          variant={ButtonVariant.PRIMARY}
          size={buttonSize}
          disabled={disabled}
          onClick={onChoose}
          data-voting-choose
        >
          {saving ? copy().saving : copy().choose(idea.displayCode)}
        </Button>
        {onOpen ? (
          <DsButton
            variant="link"
            size="sm"
            aria-label={copy().openIdeaPanelLabel(idea.displayCode)}
            onClick={onOpen}
          >
            {copy().openIdea}
          </DsButton>
        ) : (
          <Link
            to={ROUTES.ROADMAP_IDEA(idea.code)}
            target="_blank"
            rel="noreferrer"
            aria-label={copy().openIdeaLabel(idea.displayCode)}
            className={linkClass}
          >
            {copy().openIdea}
          </Link>
        )}
      </div>
    </article>
  );
};

/** What is being saved for a pair: a pick of one idea, or a skip. */
interface Answer {
  kind: "pick" | "skip";
  ideaId?: string;
}

/** An idea opened beside the board. */
interface OpenIdea {
  code: string;
  displayCode: string;
  title: string;
}

const without = <T,>(record: Record<string, T>, key: string): Record<string, T> => {
  const rest = { ...record };
  delete rest[key];
  return rest;
};

/** The most pairs a laptop or desktop board shows at once. */
const BOARD_SIZE = 5;

/**
 * `/roadmap/voting` — the Queue row's second tab: pairs of ideas to prioritize.
 *
 * A laptop or desktop shows a board of up to five pairs, one per row, each its own unit with its own
 * Skip; answering a pair takes it off the board and the server fills the board back up from the
 * queue. A tablet or phone shows one pair at a time. Either way the pairs are today's unanswered
 * ones from the email, else fresh ones the server makes on the spot (only when fewer than two ideas
 * are open for votes is there none). Choose either card, or Skip; the answer is saved, then the pair
 * is replaced. A choice is the same pick the email's cards record. A skip records nothing about the
 * ideas. "Open idea" reads an idea in a drawer on the right, so the board keeps its place.
 */
export const RoadmapVotingPage: React.FC = () => {
  const navigate = useNavigate();
  const breakpoint = useRoadmapBreakpoint();
  const isPhone = breakpoint === "phone";
  const touch = isPhone || breakpoint === "tablet";
  const board = hasReadingPane(breakpoint);
  const keyboardInset = useKeyboardInset();

  // Re-read on every visit: pairs may have been answered from the email since.
  const { data, isLoading, isFetching, isError, refetch } = useGetNextRoadmapPairQuery(
    { count: board ? BOARD_SIZE : 1 },
    { refetchOnMountOrArgChange: true },
  );
  const [pick] = usePickRoadmapPairMutation();
  const [skip] = useSkipRoadmapPairMutation();
  // Per pair, so answering one never locks the others: what is being saved, what failed, and the
  // pairs already answered (hidden at once, before the server's refill arrives).
  const [pending, setPending] = useState<Record<string, Answer>>({});
  const [failures, setFailures] = useState<Record<string, Answer["kind"]>>({});
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const [opened, setOpened] = useState<OpenIdea | null>(null);

  const all = data?.pairs ?? (data?.pair ? [data.pair] : []);
  const pairs = all.filter(pair => !done.has(pair.pickId)).slice(0, board ? BOARD_SIZE : 1);

  const answer = async (pair: RoadmapVotingPair, how: Answer) => {
    if (pending[pair.pickId]) return;
    setFailures(current => without(current, pair.pickId));
    setPending(current => ({ ...current, [pair.pickId]: how }));
    try {
      if (how.kind === "pick" && how.ideaId) {
        await pick({ pickId: pair.pickId, opportunityId: how.ideaId }).unwrap();
      } else {
        await skip({ pickId: pair.pickId }).unwrap();
      }
      setDone(current => new Set(current).add(pair.pickId));
      // The answered pair unmounts, which would drop focus to the page: when it did, hand it to the
      // next pair's first Choose so a keyboard or screen-reader user carries on from there.
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if (!active || active === document.body) {
          document.querySelector<HTMLElement>("[data-voting-choose]")?.focus();
        }
      });
    } catch {
      setFailures(current => ({ ...current, [pair.pickId]: how.kind }));
    } finally {
      setPending(current => without(current, pair.pickId));
    }
  };

  const density: Density = isPhone ? "phone" : board ? "row" : "full";

  let content: React.ReactNode;
  if (isLoading || (isFetching && pairs.length === 0)) {
    content = (
      <div className="flex min-h-[40vh] items-center justify-center" data-testid="voting-loading">
        <InlineLoading description={copy().loading} />
      </div>
    );
  } else if (isError && pairs.length === 0) {
    content = (
      <div
        className="flex flex-col items-start gap-4 border border-border-light bg-white px-5 py-6"
        data-testid="voting-error"
      >
        <p className="m-0 text-base text-typography-primary">{copy().loadFailed}</p>
        <Button variant={ButtonVariant.PRIMARY} onClick={() => void refetch()}>
          {copy().retry}
        </Button>
      </div>
    );
  } else if (pairs.length === 0) {
    content = (
      <p
        className="m-0 border border-border-light bg-neutral-50 px-5 py-6 text-base text-typography-secondary"
        data-testid="voting-empty"
      >
        {copy().empty}
      </p>
    );
  } else {
    content = (
      <div className={`flex flex-col ${isPhone ? "gap-2" : "gap-4"}`}>
        {pairs.map((pair, index) => {
          const number = index + 1;
          const saving = pending[pair.pickId];
          const failure = failures[pair.pickId];
          const open = (idea: RoadmapPairIdea): OpenIdea => ({
            code: idea.code,
            displayCode: idea.displayCode,
            title: idea.title,
          });
          return (
            // Keyed by the pair, so a replacement starts fresh instead of inheriting scroll or focus.
            <section
              key={pair.pickId}
              aria-label={board ? copy().pairLabel(number) : undefined}
              aria-busy={!!saving}
              data-testid={`voting-pair-${number}`}
              className="flex flex-col gap-2"
            >
              <div
                className={`grid ${
                  board ? "md:grid-cols-[1fr_1fr_auto] md:items-stretch" : "md:grid-cols-2"
                } ${isPhone ? "gap-2" : "gap-4"}`}
              >
                {[pair.a, pair.b].map((idea, position) => (
                  <IdeaCard
                    key={idea.id}
                    idea={idea}
                    position={position + 1}
                    pairNumber={board ? number : undefined}
                    density={density}
                    disabled={!!saving}
                    saving={saving?.kind === "pick" && saving.ideaId === idea.id}
                    onChoose={() => void answer(pair, { kind: "pick", ideaId: idea.id })}
                    onOpen={board ? () => setOpened(open(idea)) : undefined}
                  />
                ))}
                {board && (
                  // Each pair is its own unit: Skip passes on this pair alone.
                  <div className="flex items-center">
                    <Button
                      variant={ButtonVariant.TERTIARY}
                      size="sm"
                      disabled={!!saving}
                      aria-label={copy().skipLabel(number)}
                      onClick={() => void answer(pair, { kind: "skip" })}
                    >
                      {saving?.kind === "skip" ? copy().saving : copy().skip}
                    </Button>
                  </div>
                )}
              </div>
              {failure && (
                <p
                  role="alert"
                  data-testid="voting-failure"
                  className="m-0 border-l-4 border-red-600 bg-red-50 px-4 py-3 text-sm text-typography-primary"
                >
                  {failure === "pick" ? copy().pickFailed : copy().skipFailed}
                </p>
              )}
              {!board && (
                <div className={`flex flex-col items-center gap-2 ${isPhone ? "" : "pt-2"}`}>
                  <Button
                    variant={ButtonVariant.TERTIARY}
                    size={isPhone ? "sm" : undefined}
                    disabled={!!saving}
                    onClick={() => void answer(pair, { kind: "skip" })}
                  >
                    {saving?.kind === "skip" ? copy().saving : copy().skip}
                  </Button>
                  {/* The intro already says Skip is for "can't decide": a phone has no room to say it twice. */}
                  {!isPhone && (
                    <p className="m-0 text-center text-sm text-typography-secondary">
                      {copy().skipHelp}
                    </p>
                  )}
                </div>
              )}
            </section>
          );
        })}
        {board && (
          <p className="m-0 text-center text-sm text-typography-secondary">{copy().skipHelp}</p>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {isPhone && <RoadmapTopNav phone />}

      {/* Prioritize is the second tab of the Queue's row; the other tabs go back to the Queue. */}
      <QueueTabRow
        active={VOTING_TAB_ID}
        scroll={touch}
        // The same Filter / Sort / Search row as every tab. The pairs are picked for you, so Filter
        // and Sort are greyed; Search works. On a phone the row is left out: both cards must fit.
        toolbar={
          isPhone ? undefined : (
            <RoadmapListBar
              filter={
                <ListBarFilter
                  sections={[]}
                  value={{}}
                  onChange={() => undefined}
                  disabledHint={copy().barHint}
                />
              }
              sort={
                <ListBarSort
                  id="roadmap-prioritize-sort"
                  label={en.roadmapV2.sort.label}
                  value="picked"
                  options={[{ value: "picked", label: copy().sortPicked }]}
                  onChange={() => undefined}
                  disabled
                  title={copy().barHint}
                />
              }
              search={<QuickSearchButton />}
            />
          )
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={`mx-auto flex w-full max-w-5xl flex-col ${
            isPhone ? "gap-2 px-3 py-3" : "gap-4 px-4 py-6"
          }`}
        >
          <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <div className="min-w-0">
              <h1
                className={`m-0 font-semibold text-typography-primary ${
                  isPhone ? "text-lg" : "text-2xl"
                }`}
              >
                {copy().title}
              </h1>
              {/* On a phone the intro is for screen readers only: the cards need the room. */}
              <p className={isPhone ? "sr-only" : "m-0 mt-1 text-sm text-typography-secondary"}>
                {copy().intro}
              </p>
            </div>
            {/* A polite status, always mounted so a changed count is announced after each answer. */}
            <p
              role="status"
              className="m-0 text-sm tabular-nums text-typography-secondary"
              data-testid={data?.answeredToday ? "voting-count" : undefined}
            >
              {data?.answeredToday ? copy().answeredToday(data.answeredToday) : ""}
            </p>
          </header>
          {content}
        </div>
        {isPhone && <div className="h-20" aria-hidden />}
      </div>

      {isPhone && <RoadmapBottomBar hidden={keyboardInset > 0} />}

      {/* An idea opened from the board: the whole card in a drawer on the right, so the board and
          every pair on it stay as they were. */}
      <SidePanel
        open={opened !== null}
        onClose={() => setOpened(null)}
        title={
          // The idea's own header (code, title) is right below, so the drawer's bar only names it
          // for a screen reader and carries the close button.
          <h2 className="sr-only">{opened ? `${opened.displayCode} · ${opened.title}` : ""}</h2>
        }
        closeLabel={copy().closeIdea}
        className="w-[min(48rem,100vw)]"
        bodyClassName="!p-0"
      >
        {opened && (
          <div className="flex h-full min-h-0 flex-col">
            <IdeaView
              key={opened.code}
              code={opened.code}
              mode="pane"
              breakpoint={breakpoint}
              onOpenFull={() => {
                setOpened(null);
                navigate(ROUTES.ROADMAP_IDEA(opened.code));
              }}
            />
          </div>
        )}
      </SidePanel>
    </div>
  );
};

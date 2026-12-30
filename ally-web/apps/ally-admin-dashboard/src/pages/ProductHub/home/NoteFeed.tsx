import React, { useEffect, useMemo, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button, Input } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  FEED_MORE,
  type HubNoteSort,
  useGetHubNotesFeedInfiniteQuery,
  useWithdrawHubNoteMutation,
} from "@api/productHubNotes";
import { RoadmapDropdown } from "@pages/ProductHub/components/RoadmapDropdown";

import { homeCopy, writtenOn as day } from "../copy";
import { hubPath } from "../hubRoutes";
import {
  FILTER_ALL,
  FILTER_MINE,
  FILTER_OLD,
  feedQuery,
  feedWords,
  isPlan,
  personFilter,
  planTitle,
} from "./noteFeedView";
import { NoteStatusTag } from "./NoteStatusTag";

const c = homeCopy.noteFeed;

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

const SORTS: { value: HubNoteSort; label: string }[] = [
  { value: "newest", label: c.sorts.newest },
  { value: "oldest", label: c.sorts.oldest },
  { value: "author", label: c.sorts.author },
];

/**
 * The shared feed under Home's box: every note anyone with the Hub has posted, the newest five
 * first and ten more at a time (owner, 12-28). Search (words, person or old Roadmap number), a
 * filter (everyone, mine, the old Roadmap, or one person) and a sort (newest, oldest, person A to
 * Z) work over every note, on the server. A long note shows three lines; its page has the rest. Notes are rough raw material for Opportunities; they are never edited,
 * and their author may withdraw one only until the agent has read it. A plan saved from Claude Code
 * (12-23) is a note too: its row shows the plan's title, marked as a plan, and opens its summary.
 */
export const NoteFeed = () => {
  const [search, setSearch] = useState("");
  // Asked for once you stop typing; what is on screen stays until the answer is in.
  const [words, setWords] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setWords(search), 300);
    return () => clearTimeout(t);
  }, [search]);
  const [filter, setFilter] = useState(FILTER_ALL);
  const [sort, setSort] = useState<HubNoteSort>("newest");
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useGetHubNotesFeedInfiniteQuery(feedQuery(words, filter, sort));
  const [withdraw, { isLoading: withdrawing }] = useWithdrawHubNoteMutation();

  // One posted between two pages moves the rest down by one: the row met twice is shown once.
  const notes = useMemo(
    () => [...new Map(data?.pages.flatMap(p => p.items).map(n => [n.id, n]) ?? []).values()],
    [data],
  );
  const latest = data?.pages[data.pages.length - 1];
  const total = latest?.total ?? 0;
  const filters = useMemo(
    () => [
      { value: FILTER_ALL, label: c.everyone },
      { value: FILTER_MINE, label: c.mine },
      ...(latest?.oldRoadmap ? [{ value: FILTER_OLD, label: c.oldRoadmap }] : []),
      ...(latest?.people ?? []).flatMap(p =>
        p.name ? [{ value: personFilter(p.userId), label: p.name }] : [],
      ),
    ],
    [latest],
  );

  if (isLoading || (isError && !data)) return null;
  if (!latest?.people.length)
    return (
      <p data-testid="note-feed-empty" className="m-0 text-sm text-typography-700">
        {c.empty}
      </p>
    );

  const onWithdraw = async (id: string) => {
    try {
      await withdraw(id).unwrap();
    } catch (error) {
      toast.error(hubErrorMessage(error, c.withdrawFailed));
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <div
        className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap sm:gap-3"
        data-testid="note-feed-controls"
      >
        <div className="col-span-2 min-w-0 sm:min-w-[14rem] sm:flex-1">
          <Input
            id="note-feed-search"
            type="search"
            aria-label={c.search}
            value={search}
            placeholder={c.searchPlaceholder}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <RoadmapDropdown
          id="note-feed-filter"
          labelText={c.filter}
          hideLabel
          size="sm"
          value={filter}
          options={filters}
          onChange={setFilter}
          className="min-w-0 sm:min-w-[12rem]"
        />
        <RoadmapDropdown
          id="note-feed-sort"
          labelText={c.sort}
          hideLabel
          size="sm"
          value={sort}
          options={SORTS}
          onChange={v => setSort(v as HubNoteSort)}
          className="min-w-0 sm:min-w-[12rem]"
        />
        <span
          className="col-span-2 text-xs text-typography-700 sm:col-span-1 sm:pb-1.5"
          data-testid="note-feed-count"
        >
          {c.count(notes.length, total)}
        </span>
      </div>
      {notes.length === 0 ? (
        <p data-testid="note-feed-no-match" className="m-0 text-sm text-typography-700">
          {c.noMatch}
        </p>
      ) : (
        <ul data-testid="note-feed" className="m-0 flex list-none flex-col gap-2 p-0">
          {notes.map(note => (
            <li
              key={note.id}
              className="relative border border-border-200 bg-white px-4 py-3 hover:bg-gray-50"
            >
              <p className="m-0 line-clamp-3 whitespace-pre-wrap break-words text-sm text-typography-900">
                {/* The link covers the card, so all of it opens the note; Withdraw sits above it. */}
                <Link
                  to={note.kind === "interview" ? hubPath.idea(note.id) : hubPath.note(note.id)}
                  className={`no-underline after:absolute after:inset-0 after:content-[''] hover:underline ${
                    note.kind === "interview" ? "text-primary-500" : "text-typography-900"
                  }`}
                >
                  {/* A saved plan shows its title; its summary is on its page. */}
                  {isPlan(note) ? planTitle(note.body) : feedWords(note.body)}
                </Link>
              </p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-typography-700">
                <span>
                  {note.mine ? c.you : (note.authorName ?? c.someone)} ·{" "}
                  {note.oldRoadmapCode ? day(note.at) : when(note.at)}
                  {note.kind === "interview" && ` · ${c.detailed}`}
                  {isPlan(note) && ` · ${c.plan}`}
                  {note.oldRoadmapCode && ` · ${c.oldRoadmap} ${note.oldRoadmapCode}`}
                </span>
                <span className="flex items-center gap-2">
                  {note.canWithdraw && (
                    <span className="relative z-10">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={withdrawing}
                        onClick={() => void onWithdraw(note.id)}
                      >
                        {c.withdraw}
                      </Button>
                    </span>
                  )}
                  {note.status && <NoteStatusTag status={note.status} />}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {hasNextPage && (
        <div>
          <Button
            variant="ghost"
            size="sm"
            disabled={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
          >
            {c.more(Math.min(FEED_MORE, total - notes.length))}
          </Button>
        </div>
      )}
    </section>
  );
};

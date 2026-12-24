import React, { useMemo, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { useGetHubNotesFeedInfiniteQuery, useWithdrawHubNoteMutation } from "@api/productHubNotes";
import { RoadmapDropdown } from "@pages/Roadmap/components/RoadmapDropdown";

import { homeCopy } from "../copy";
import { Button } from "../HubButton";
import { TextInput } from "../HubControls";
import { hubPath } from "../hubRoutes";
import {
  FILTER_ALL,
  FILTER_MINE,
  type NoteSort,
  authorsOf,
  isPlan,
  personFilter,
  planTitle,
  viewNotes,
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

const SORTS: { value: NoteSort; label: string }[] = [
  { value: "newest", label: c.sorts.newest },
  { value: "oldest", label: c.sorts.oldest },
  { value: "author", label: c.sorts.author },
];

/**
 * The shared feed under Home's box: every note anyone with the Hub has posted. Search (words or
 * person), a filter (everyone, mine, or one person) and a sort (newest, oldest, person A to Z)
 * work on what was loaded. Notes are rough raw material for Opportunities; they are never edited,
 * and their author may withdraw one only until the agent has read it. A plan saved from Claude Code
 * (12-23) is a note too: its row shows the plan's title, marked as a plan, and opens its summary.
 */
export const NoteFeed = () => {
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useGetHubNotesFeedInfiniteQuery({});
  const [withdraw, { isLoading: withdrawing }] = useWithdrawHubNoteMutation();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(FILTER_ALL);
  const [sort, setSort] = useState<NoteSort>("newest");

  const notes = useMemo(() => data?.pages.flatMap(p => p.items ?? []) ?? [], [data]);
  const shown = useMemo(
    () => viewNotes(notes, { query, filter, sort }),
    [notes, query, filter, sort],
  );
  const filters = useMemo(
    () => [
      { value: FILTER_ALL, label: c.everyone },
      { value: FILTER_MINE, label: c.mine },
      ...authorsOf(notes).map(name => ({ value: personFilter(name), label: name })),
    ],
    [notes],
  );

  if (isLoading || isError) return null;
  if (notes.length === 0)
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
          <TextInput
            id="note-feed-search"
            type="search"
            labelText={c.search}
            hideLabel
            size="sm"
            value={query}
            placeholder={c.searchPlaceholder}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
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
          onChange={v => setSort(v as NoteSort)}
          className="min-w-0 sm:min-w-[12rem]"
        />
        <span
          className="col-span-2 text-xs text-typography-700 sm:col-span-1 sm:pb-1.5"
          data-testid="note-feed-count"
        >
          {c.count(shown.length, notes.length)}
        </span>
      </div>
      {shown.length === 0 ? (
        <p data-testid="note-feed-no-match" className="m-0 text-sm text-typography-700">
          {c.noMatch}
        </p>
      ) : (
        <ul data-testid="note-feed" className="m-0 flex list-none flex-col gap-2 p-0">
          {shown.map(note => (
            <li
              key={note.id}
              className="relative border border-border-200 bg-white px-4 py-3 hover:bg-gray-50"
            >
              <p className="m-0 whitespace-pre-wrap break-words text-sm text-typography-900">
                {/* The link covers the card, so all of it opens the note; Withdraw sits above it. */}
                <Link
                  to={note.kind === "interview" ? hubPath.idea(note.id) : hubPath.note(note.id)}
                  className={`no-underline after:absolute after:inset-0 after:content-[''] hover:underline ${
                    note.kind === "interview" ? "text-primary-500" : "text-typography-900"
                  }`}
                >
                  {/* A saved plan shows its title; its summary is on its page. */}
                  {isPlan(note) ? planTitle(note.body) : note.body}
                </Link>
              </p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-typography-700">
                <span>
                  {note.mine ? c.you : (note.authorName ?? c.someone)} · {when(note.at)}
                  {note.kind === "interview" && ` · ${c.detailed}`}
                  {isPlan(note) && ` · ${c.plan}`}
                </span>
                <span className="flex items-center gap-2">
                  {note.canWithdraw && (
                    <span className="relative z-10">
                      <Button
                        kind="ghost"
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
            kind="ghost"
            size="sm"
            disabled={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
          >
            {c.more}
          </Button>
        </div>
      )}
    </section>
  );
};

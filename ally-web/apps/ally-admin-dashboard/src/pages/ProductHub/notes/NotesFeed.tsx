import React, { useLayoutEffect, useRef, useState } from "react";

import { Link, useSearchParams } from "react-router-dom";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  type HubFeedItem,
  type HubFeedPerson,
  useGetHubNotesFeedInfiniteQuery,
} from "@api/productHubNotes";

import { shortTime } from "../copy";
import { Button } from "../HubButton";
import { Select } from "../HubControls";
import { HubLoadFailed, HubLoadingLine, hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { initialsOf, useHubSignedIn } from "../useHubSignedIn";
import { feedDays, NOTES_FROM_PARAM, personIn } from "./feedModel";
import { notesCopy as c } from "./notesCopy";

const linkCls = "text-primary-500 no-underline hover:underline";

/** Where a row opens: a note's own page, or the interview behind a detailed note. */
const hrefOf = (item: HubFeedItem) =>
  item.kind === "interview" ? hubPath.idea(item.id) : hubPath.note(item.id);

/** The words, cut at three lines with "Show more" only when they run longer. */
const Words: React.FC<{ children: string }> = ({ children }) => {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return undefined;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [children, open]);
  return (
    <>
      <p
        ref={ref}
        className={`m-0 whitespace-pre-wrap break-words text-base leading-relaxed text-typography-900 ${
          open ? "" : "line-clamp-3"
        }`}
      >
        {children}
      </p>
      {long && (
        <div className="-ml-4">
          <Button kind="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(o => !o)}>
            {open ? c.less : c.more}
          </Button>
        </div>
      )}
    </>
  );
};

const Row: React.FC<{ item: HubFeedItem; from: string }> = ({ item, from }) => {
  const who = item.mine ? c.you : personIn(item.authorName);
  const tag = item.kind === "interview" ? c.detailed : item.input === "spoken" ? c.spoken : null;
  const time = shortTime(item.at) ?? "";
  return (
    <article
      data-testid="hub-feed-row"
      className="flex gap-3 border-0 border-t border-solid border-border-light px-4 py-3.5 first:border-t-0 md:gap-3.5 md:px-6 md:py-[18px]"
    >
      <span
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-50 text-xs font-semibold text-primary-600 md:size-8"
      >
        {item.mine ? c.you : initialsOf(who)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-h-6 items-center gap-2 text-sm">
          <span className="min-w-0 truncate font-semibold text-typography-900">{who}</span>
          {tag && (
            <span className="shrink-0 whitespace-nowrap bg-background-tertiary px-[7px] py-0.5 text-xs text-typography-900">
              {tag}
            </span>
          )}
          <span className="flex-1" />
          <Link
            to={hrefOf(item)}
            state={{ notesFrom: from }}
            aria-label={c.openLabel(who, time)}
            className="shrink-0 text-sm text-typography-700 no-underline hover:underline"
          >
            {time}
          </Link>
        </div>
        <Words>{item.body}</Words>
      </div>
    </article>
  );
};

const WriteLink: React.FC = () => (
  <Link
    to={hubPath.home()}
    className="inline-flex h-11 shrink-0 items-center whitespace-nowrap bg-primary-500 px-4 text-sm text-white no-underline hover:bg-primary-600 md:h-10"
  >
    {c.write}
  </Link>
);

const FromFilter: React.FC<{
  people: HubFeedPerson[];
  value: string;
  onChange: (value: string) => void;
}> = ({ people, value, onChange }) => {
  const { userId } = useHubSignedIn();
  const mine = people.filter(p => p.userId === userId);
  const others = people.filter(p => p.userId !== userId);
  const all = people.reduce((n, p) => n + p.count, 0);
  // Someone whose last note was withdrawn while they were picked keeps their place in the list.
  const gone = value && !people.some(p => String(p.userId) === value);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 text-sm text-typography-700 md:flex-none">
      <span aria-hidden className="max-md:hidden">
        {c.from}
      </span>
      <div className="min-w-0 flex-1 md:w-[190px] md:flex-none">
        <Select
          id="hub-notes-from"
          labelText={c.fromLabel}
          hideLabel
          value={value}
          onChange={e => onChange(e.target.value)}
        >
          <SelectItem value="" text={c.option(c.everyone, all)} />
          {mine.map(p => (
            <SelectItem key={p.userId} value={String(p.userId)} text={c.option(c.you, p.count)} />
          ))}
          {others.map(p => (
            <SelectItem
              key={p.userId}
              value={String(p.userId)}
              text={c.option(personIn(p.name), p.count)}
            />
          ))}
          {gone && <SelectItem value={value} text={c.option(c.someone, 0)} />}
        </Select>
      </div>
    </div>
  );
};

/**
 * Notes (12-22, canvas "Product Hub · design" › Notes feed): what everyone in the Hub wrote, newest
 * first and grouped by day, with a filter by person kept in the address (`?from=`). Finished
 * interviews sit among the notes as "Detailed note". Writing stays on Home, so there is one box.
 */
export const NotesFeed: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const raw = params.get(NOTES_FROM_PARAM) ?? "";
  const from = /^[1-9]\d*$/.test(raw) ? raw : "";
  const feed = useGetHubNotesFeedInfiniteQuery(
    { author: from ? Number(from) : undefined },
    hubWatch(true, 120_000),
  );
  // `currentData`: while a newly picked person loads, never the last person's notes.
  const pages = feed.currentData?.pages;
  const people = (pages ?? feed.data?.pages)?.[0]?.people ?? [];
  const days = feedDays((pages ?? []).flatMap(p => p.items));
  const empty = pages && !days.length;
  const [olderFailed, setOlderFailed] = useState(false);
  const showOlder = async () => {
    setOlderFailed(false);
    const result = await feed.fetchNextPage();
    setOlderFailed(result.isError);
  };

  return (
    <main
      data-testid="hub-notes-feed"
      className="min-h-full bg-background-secondary px-4 pb-8 pt-4 md:px-6 md:pb-12 md:pt-8"
    >
      <div className="mx-auto flex w-full max-w-[860px] flex-col gap-5 md:gap-6">
        <div className="flex items-center gap-3 md:gap-4">
          <h2 className="m-0 flex-1 text-2xl font-normal text-typography-900 max-md:hidden">
            {c.title}
          </h2>
          {people.length > 0 && (
            <>
              <FromFilter
                people={people}
                value={from}
                onChange={v => setParams(v ? { [NOTES_FROM_PARAM]: v } : {}, { replace: true })}
              />
              <WriteLink />
            </>
          )}
        </div>
        {!pages && feed.isError ? (
          <HubLoadFailed label={c.loadFailed} onRetry={() => void feed.refetch()} />
        ) : !pages ? (
          <HubLoadingLine label={c.loading} />
        ) : empty && from ? (
          <p className="m-0 text-base text-typography-700">
            {c.nobody}{" "}
            <Link to={hubPath.notes()} replace className={linkCls}>
              {c.showEveryone}
            </Link>
          </p>
        ) : empty ? (
          <section className="flex flex-col items-center gap-4 border border-solid border-border-light bg-white px-6 py-12 text-center">
            <h3 className="m-0 text-xl font-normal text-typography-900">{c.emptyTitle}</h3>
            <p className="m-0 max-w-[440px] text-base leading-relaxed text-typography-700">
              {c.emptyBody}
            </p>
            <WriteLink />
          </section>
        ) : (
          days.map(day => (
            <section key={day.key} aria-label={day.label} className="flex flex-col gap-2">
              <h3 className="m-0 text-sm font-semibold text-typography-700">{day.label}</h3>
              <div className="border border-solid border-border-light bg-white">
                {day.items.map(item => (
                  <Row key={`${item.kind}-${item.id}`} item={item} from={from} />
                ))}
              </div>
            </section>
          ))
        )}
        {olderFailed && (
          <p role="alert" className="m-0 text-sm text-destructive-500">
            {c.olderFailed}
          </p>
        )}
        {feed.hasNextPage && (
          <Button
            kind="tertiary"
            size="md"
            disabled={feed.isFetchingNextPage}
            onClick={() => void showOlder()}
            className="self-center"
          >
            {feed.isFetchingNextPage ? c.olderLoading : c.older}
          </Button>
        )}
      </div>
    </main>
  );
};

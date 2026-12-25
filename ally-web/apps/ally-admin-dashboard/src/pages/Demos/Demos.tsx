import React, { useEffect, useMemo, useRef, useState } from "react";

import { Button, Tabs } from "@ally-ui-mono/design-system";
import { useEnterDemoMutation, useGetDemosQuery, useMakeDemoMutation } from "@api";
import type { DemoRow } from "@api";
import { Input } from "@components/v2";

import { ChoiceDropdown } from "../Contacts/ChoiceDropdown";

import "../../components/v2/core/tokens.css";
import "./demos.css";

const ALL = "all";
const GENERAL = "General";

type Sort = "name" | "live" | "audience";
type Status = "any" | "live" | "todo";

const SORTS = [
  { value: "name", label: "Name, A to Z" },
  { value: "live", label: "Live demos first" },
  { value: "audience", label: "Who it's for" },
];
const STATUSES = [
  { value: "any", label: "All demos" },
  { value: "live", label: "Live now" },
  { value: "todo", label: "Not made yet" },
];

const categoryOf = (d: DemoRow) => d.pack ?? GENERAL;
const pageUrl = (publicId: string) =>
  `${window.location.origin}/chat/${encodeURIComponent(publicId)}`;

/** Who it is for: the template's catalogue group ("For organisations", "Self-help sessions", …). */
const audienceOf = (d: DemoRow) => d.group;

/**
 * Good Bots → Demos: every template as a published web bot, to show builders what a template is
 * like. One account sees it (the header button hides for everyone else). Demos that do not exist
 * yet are made one at a time in the background, so a visit never fires many safety checks at once.
 */
export const Demos: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetDemosQuery();
  const [make] = useMakeDemoMutation();
  const [enter] = useEnterDemoMutation();

  // You are signed in and the page's one invitee, so it opens without an emailed code. A full page
  // in its own tab: inside a frame the bot page signs in separately, and a prospect sees it standalone.
  const openInTab = (d: DemoRow) => {
    if (!d.demo?.publicId) return;
    const tab = window.open("", "_blank");
    const url = pageUrl(d.demo.publicId);
    enter(d.demo.publicId).finally(() => {
      if (tab) tab.location.href = url;
    });
  };
  const demos = useMemo(() => data?.demos ?? [], [data]);

  const [tab, setTab] = useState(ALL);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [status, setStatus] = useState<Status>("any");
  const [audience, setAudience] = useState(ALL);

  // The background maker: one template at a time, never retrying one that failed this visit.
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const working = useRef(false);
  // Three in a row failing means something shared is wrong (credits, a check): stop, don't churn.
  const streak = useRef(0);
  // Ids already tried this visit, so a demo that still is not live afterwards is not retried forever.
  const [tried, setTried] = useState<Record<string, true>>({});
  // A demo made earlier that never went live is carried on too: the server resumes its own draft.
  const nextTodo = demos.find(d => !d.demo?.live && !failed[d.id] && !tried[d.id]);
  useEffect(() => {
    if (paused || working.current || !nextTodo) return;
    working.current = true;
    setBusy(nextTodo.id);
    setTried(t => ({ ...t, [nextTodo.id]: true }));
    make(nextTodo.id)
      .unwrap()
      .then(() => {
        streak.current = 0;
      })
      .catch((e: { data?: { message?: string } }) => {
        streak.current += 1;
        if (streak.current >= 3) setPaused(true);
        setFailed(f => ({ ...f, [nextTodo.id]: e?.data?.message ?? "It could not be made." }));
      })
      .finally(() => {
        working.current = false;
        setBusy(null);
      });
  }, [paused, nextTodo, make]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    demos.forEach(d => counts.set(categoryOf(d), (counts.get(categoryOf(d)) ?? 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [demos]);

  const audiences = useMemo(() => [...new Set(demos.map(audienceOf))].sort(), [demos]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = demos.filter(d => {
      if (tab !== ALL && categoryOf(d) !== tab) return false;
      if (audience !== ALL && audienceOf(d) !== audience) return false;
      if (status === "live" && !d.demo?.live) return false;
      if (status === "todo" && d.demo?.live) return false;
      return (
        !q || `${d.name} ${d.oneLiner} ${d.forWhom} ${categoryOf(d)}`.toLowerCase().includes(q)
      );
    });
    const byName = (a: DemoRow, b: DemoRow) => a.name.localeCompare(b.name);
    if (sort === "live")
      return rows.sort(
        (a, b) => Number(Boolean(b.demo?.live)) - Number(Boolean(a.demo?.live)) || byName(a, b),
      );
    if (sort === "audience")
      return rows.sort((a, b) => audienceOf(a).localeCompare(audienceOf(b)) || byName(a, b));
    return rows.sort(byName);
  }, [demos, tab, query, sort, status, audience]);

  const liveCount = demos.filter(d => d.demo?.live).length;

  if (isLoading)
    return (
      <p className="demos__note ds-type-body" data-testid="demos-loading">
        Loading demos…
      </p>
    );
  if (isError)
    return (
      <div className="demos__note ds-type-body" data-testid="demos-error">
        <p>Demos could not load.</p>
        <Button variant="secondary" onClick={() => refetch()}>
          Try again
        </Button>
      </div>
    );

  const panel = (
    <>
      <div className="demos__tools">
        <div className="demos__search">
          <label htmlFor="demos-search" className="demos__label ds-type-caption">
            Search
          </label>
          <Input
            id="demos-search"
            type="search"
            placeholder="Search by name or what it does"
            value={query}
            onChange={e => setQuery(e.target.value)}
            data-testid="demos-search"
          />
        </div>
        <ChoiceDropdown
          id="demos-audience"
          label="Who it's for"
          choices={[
            { value: ALL, label: "Everyone" },
            ...audiences.map(a => ({ value: a, label: a })),
          ]}
          value={audience}
          onChange={setAudience}
        />
        <ChoiceDropdown
          id="demos-status"
          label="Show"
          choices={STATUSES}
          value={status}
          onChange={v => setStatus(v as Status)}
        />
        <ChoiceDropdown
          id="demos-sort"
          label="Sort by"
          choices={SORTS}
          value={sort}
          onChange={v => setSort(v as Sort)}
        />
      </div>

      {!shown.length ? (
        <p className="demos__note ds-type-body" data-testid="demos-empty">
          No demos match. Clear the search or pick another category.
        </p>
      ) : (
        <ul className="demos__grid" data-testid="demos-grid">
          {shown.map(d => (
            <li key={d.id} className="demos__card" data-testid={`demo-${d.id}`}>
              <div className="demos__cardtop">
                <span className="demos__icon ds-type-h1" aria-hidden="true">
                  {d.icon || "🤖"}
                </span>
                <span className="demos__tag ds-type-caption">{categoryOf(d)}</span>
              </div>
              <h2 className="demos__name ds-type-h3">{d.name}</h2>
              <p className="demos__line ds-type-body-compact">{d.oneLiner}</p>
              <p className="demos__for ds-type-caption">For {d.forWhom}</p>
              <div className="demos__actions">
                {d.demo?.live && d.demo.publicId ? (
                  <Button data-testid={`demo-open-${d.id}`} onClick={() => openInTab(d)}>
                    Try the demo
                  </Button>
                ) : (
                  <span className="demos__state ds-type-caption" data-testid={`demo-state-${d.id}`}>
                    {failed[d.id]
                      ? failed[d.id]
                      : busy === d.id
                        ? "Making this demo…"
                        : d.demo
                          ? "Made, not live yet"
                          : "Waiting to be made"}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );

  return (
    <main className="ally-v2 ally-gb demos" data-testid="demos-page">
      <header className="demos__head">
        <div>
          <h1 className="demos__title ds-type-h1">Demos</h1>
          <p className="demos__sub ds-type-body">
            Every template as a real, published web bot. Open one to chat with it the way a visitor
            would.
          </p>
        </div>
        <p className="demos__count ds-type-body-compact" data-testid="demos-count">
          {liveCount} of {demos.length} live
        </p>
      </header>

      {(nextTodo || busy) && (
        <div
          className="demos__progress ds-type-body-compact"
          role="status"
          data-testid="demos-progress"
        >
          <span>
            {paused
              ? "Making demos is paused."
              : busy
                ? `Making “${demos.find(d => d.id === busy)?.name ?? "a demo"}”… ${demos.filter(d => !d.demo?.live && (!tried[d.id] || d.id === busy)).length} to go.`
                : "Getting ready…"}
          </span>
          <Button variant="secondary" onClick={() => setPaused(p => !p)}>
            {paused ? "Resume" : "Pause"}
          </Button>
        </div>
      )}

      <Tabs
        label="Categories"
        value={tab}
        onValueChange={setTab}
        items={[[ALL, demos.length] as [string, number], ...categories].map(([name, count]) => ({
          value: name,
          label: `${name === ALL ? "All" : name} ${count}`,
          content: panel,
        }))}
      />
    </main>
  );
};

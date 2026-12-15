import React, { useEffect, useId, useState } from "react";

import { useNavigate } from "react-router-dom";

import { type HubSearchResult, useSearchHubQuery } from "@api/productHubFrontDoor";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";

import { canSeeHubBugs } from "./bugs/bugModel";
import { searchCopy as c } from "./copy";
import { hubPath } from "./hubRoutes";

const OPP_CODE = /^\s*OPP-\d+\s*$/i;
const DEBOUNCE_MS = 250;

/**
 * Where a result opens: built here from its id, never from a path the server sent. A bug report
 * opens the Hub's bug page, and only for someone who may open Bugs (anyone else would land on "not
 * open"), so for them it has no link: null.
 */
const pathOf = (r: HubSearchResult, bugsOpen: boolean): string | null => {
  if (r.bugReportId) return bugsOpen ? hubPath.bugReport(r.bugReportId) : null;
  return r.kind === "opportunity" && r.code ? hubPath.opportunity(r.code) : hubPath.idea(r.ideaId);
};

const kindLabel = (r: HubSearchResult): string =>
  r.bugReportId ? c.bug : r.kind === "opportunity" ? c.opportunity : c.idea;

/**
 * The top-bar search (chunk 10c): ideas and Opportunities the person may see, by title, OPP code
 * or words. Enter on an exact OPP code jumps straight to it; otherwise Enter opens the first
 * result. Arrow keys move through the list; Escape closes it.
 *
 * 12-15 (owner, canvas "Product Hub · design"): it sits at the right end of the Roadmap's filter
 * bar, and nowhere else. On a phone (`phone`) it is a full-width field under the filters; `focus`
 * puts the cursor in it straight away.
 */
export const HubSearch: React.FC<{ phone?: boolean; focus?: boolean; className?: string }> = ({
  phone = false,
  focus = phone,
  className,
}) => {
  const navigate = useNavigate();
  const { permissions, features } = useRoadmapAccess();
  const bugsOpen = canSeeHubBugs(permissions, features);
  const listId = useId();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const id = window.setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [text]);

  const skip = query.length < 2;
  const { currentData, isFetching, isError } = useSearchHubQuery(query, { skip });
  // While the words change, or the search for them runs, the last words' hits aren't shown, and
  // Enter doesn't open one (audit 12-10 #23).
  const pending = query !== text.trim() || (isFetching && !currentData);
  const results = skip || pending ? [] : (currentData?.results ?? []).slice(0, 8);

  const go = (path: string) => {
    setOpen(false);
    setText("");
    navigate(path);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!results.length) return;
      setOpen(true);
      setActive(i => (i + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (OPP_CODE.test(text)) {
        const code = text.trim().toUpperCase();
        // An old Roadmap bug report's code is not an Opportunity: open (or don't) as its row does.
        const bug = results.find(r => r.bugReportId && r.code?.toUpperCase() === code);
        if (!bug) return go(hubPath.opportunity(code));
        const to = pathOf(bug, bugsOpen);
        if (to) go(to);
        return;
      }
      const pick = results[active];
      const to = pick ? pathOf(pick, bugsOpen) : null;
      if (to) go(to);
    }
  };

  const showList = open && text.trim().length >= 2;

  return (
    <div
      className={
        className ?? (phone ? "relative w-full" : "relative hidden w-[min(360px,32vw)] md:block")
      }
      data-testid={phone ? "hub-search-phone" : "hub-search"}
    >
      <label htmlFor={`${listId}-input`} className="sr-only">
        {c.label}
      </label>
      <input
        id={`${listId}-input`}
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        // Opened on purpose from the phone's search button: straight in.
        autoFocus={focus}
        value={text}
        placeholder={c.placeholder}
        onChange={event => {
          setText(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
        className="h-9 w-full border-0 border-b border-solid border-border-dark bg-background-secondary px-3 text-base text-typography-900 outline-none placeholder:text-typography-500 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-primary-500"
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label={c.label}
          className="absolute left-0 right-0 top-10 z-30 m-0 list-none border border-border-light bg-white p-0 text-typography-900 shadow-lg"
        >
          {isError ? (
            <li className="px-3 py-2 text-sm text-typography-700">{c.failed}</li>
          ) : results.length ? (
            results.map((r, i) => {
              const to = pathOf(r, bugsOpen);
              return (
                <li
                  key={`${r.kind}:${r.id}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  aria-disabled={to ? undefined : true}
                  title={to ? undefined : c.bugNotOpen}
                  onMouseDown={event => {
                    event.preventDefault();
                    if (to) go(to);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={`flex items-center gap-2 px-3 py-2 text-sm ${
                    to ? "cursor-pointer" : "cursor-default text-typography-700"
                  } ${i === active ? "bg-gray-100" : ""}`}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {r.code ? `${r.code} ` : ""}
                    {r.title}
                  </span>
                  <span className="text-xs text-typography-700">{kindLabel(r)}</span>
                </li>
              );
            })
          ) : (
            <li className="px-3 py-2 text-sm text-typography-700">
              {pending ? c.searching : c.none}
            </li>
          )}
        </ul>
      )}
    </div>
  );
};

import React, { useMemo, useState } from "react";

import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { CardIcon } from "./CardIcon";
import { FLOW_COPY } from "./copy";
import { SCRATCH } from "./groups";
import { iconOf, matches } from "./startList";

import type { StartTile } from "./startList";

import "./flow.css";

/** How many templates show at first, and how many more each "Show more" adds. */
const PAGE = 8;

/**
 * Step 1's tiles: Start from scratch, then every template, with a search box and "Show more". One
 * component so the signed-out landing page and the screen inside the app can never drift apart.
 */
export const StartGrid: React.FC<{
  tiles: readonly StartTile[];
  /** The tile picked: a template id or `SCRATCH`; none on the landing page. */
  chosen?: string | null;
  onChoose: (id: string) => void;
}> = ({ tiles, chosen = null, onChoose }) => {
  const C = FLOW_COPY.helpWith;
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const found = useMemo(() => tiles.filter(t => matches(t, query)), [tiles, query]);
  // A pick that is further down (carried in from the landing page) is always on screen.
  const pickedAt = found.findIndex(t => t.id === chosen);
  const count = Math.max(shown, pickedAt + 1);
  const visible = found.slice(0, count);
  const left = found.length - visible.length;
  const searching = query.trim() !== "";

  return (
    <div className="ally-flow__start" data-testid="flow-start">
      <input
        type="search"
        className="ally-flow__search"
        aria-label={C.search}
        placeholder={C.search}
        value={query}
        data-testid="flow-search"
        onChange={e => {
          setQuery(e.target.value);
          setShown(PAGE);
        }}
      />
      <div className="ally-flow__cards" role="group" aria-label={C.title}>
        {!searching && (
          <Button
            variant={ButtonVariant.TERTIARY}
            type="button"
            className="ally-flow__card"
            aria-pressed={chosen === SCRATCH}
            data-testid="flow-scratch"
            onClick={() => onChoose(SCRATCH)}
          >
            <CardIcon id={SCRATCH} />
            <span className="ally-flow__card-title">{C.scratchTitle}</span>
            <span className="ally-flow__card-line">{C.scratchQuestion}</span>
          </Button>
        )}
        {visible.map(t => (
          <Button
            key={t.id}
            variant={ButtonVariant.TERTIARY}
            type="button"
            className="ally-flow__card"
            aria-pressed={chosen === t.id}
            data-testid={`flow-template-${t.id}`}
            onClick={() => onChoose(t.id)}
          >
            <CardIcon id={iconOf(t.id, t.group)} />
            <span className="ally-flow__card-title">{t.name}</span>
            <span className="ally-flow__card-line">{t.line}</span>
          </Button>
        ))}
      </div>
      {found.length === 0 && (
        <p className="ally-small" role="status" data-testid="flow-none">
          {C.none}
        </p>
      )}
      {left > 0 && (
        <Button
          variant={ButtonVariant.SECONDARY}
          size="sm"
          type="button"
          className="ally-flow__more"
          data-testid="flow-more"
          onClick={() => setShown(count + PAGE)}
        >
          {C.more.replace("{n}", String(left))}
        </Button>
      )}
    </div>
  );
};

import React, { useState } from "react";

import { Button } from "@components/v2";

import "./parts.css";

import { PL1_COPY as C, fill } from "./copy";
import { CHECKLIST_COPY } from "../../../pages/AssistantHome/copy/checklist";
import { MESH5_COPY } from "../../../pages/AssistantHome/copy/mesh5";

import type { BotWidePlace, PartMark, PartRow, PartRowId } from "./partList";

/**
 * PL1: the part list, left of the open part. It is "N left to do": the checklist rail is merged
 * into it, so the header count is the checklist's own count and each row's ✓ / ! is its share.
 * On a phone the list folds under the header count, which opens it.
 */
export interface PartListProps {
  rows: PartRow[];
  /** The Settings button's and Preview's marks: the checklist items that are no part's. */
  places: Record<BotWidePlace, { mark: PartMark; left: number }>;
  left: number;
  selected: PartRowId | BotWidePlace | null;
  onSelect: (id: PartRowId | BotWidePlace) => void;
  /** Phone: the list can be folded under its count (it starts open). */
  foldable?: boolean;
  /** Preview (Try it) is offered: editors only. */
  preview?: boolean;
  /**
   * MESH5: "+ Add from shelf", under the parts. Left out while the shelf is off, or for someone
   * who can't edit; `waiting` counts the parts waiting for Publish.
   */
  shelf?: { onOpen: () => void; waiting: number };
}

const P = CHECKLIST_COPY.pill;

export const leftLabel = (left: number): string =>
  left === 0 ? C.list.allDone : left === 1 ? P.leftOne : fill(P.left, { n: left });

const rowLabel = (row: PartRow): string => {
  const name = C.rows[row.id];
  // Lists and Sessions count their parts: one per list, one per session.
  return row.id === "lists" || row.id === "sessions" ? fill(name, { n: row.parts.length }) : name;
};

/**
 * FX21 TA-27: a row's name, said in full: its label, then its state. Set as the button's
 * `aria-label` (and its label as `title`), so a row keeps its name however narrow the column.
 */
export const rowName = (label: string, mark: PartMark, locked = false): string =>
  [label, mark === "done" ? C.list.done : mark ? C.list.needs : null, locked ? C.list.locked : null]
    .filter(Boolean)
    .join(", ");

const Mark: React.FC<{ mark: PartMark; locked?: boolean }> = ({ mark, locked }) => (
  <span className="ally-parts__mark" data-mark={mark ?? "none"}>
    {mark && (
      <>
        <span aria-hidden="true">{mark === "done" ? "✓" : "!"}</span>
        <span className="ally-sr-only">{mark === "done" ? C.list.done : C.list.needs}</span>
      </>
    )}
    {locked && (
      <>
        <span aria-hidden="true">🔒</span>
        <span className="ally-sr-only">{C.list.locked}</span>
      </>
    )}
  </span>
);

export const PartList: React.FC<PartListProps> = ({
  rows,
  places,
  left,
  selected,
  onSelect,
  foldable = false,
  preview = true,
  shelf,
}) => {
  // FX20 I (T20-8): open on the phone too. Folded, its only way in was the "N left to do" count,
  // which reads as text, so every part looked unreachable behind the old Section picker.
  const [open, setOpen] = useState(true);
  const shown = !foldable || open;

  const item = (
    id: PartRowId | BotWidePlace,
    label: string,
    mark: PartMark,
    locked = false,
    extra = "",
  ) => (
    <li key={id}>
      <Button
        variant="bare"
        type="button"
        className={`ally-parts__row${extra}`}
        aria-label={rowName(label, mark, locked)}
        title={label}
        aria-current={selected === id ? "page" : undefined}
        data-testid={`part-row-${id}`}
        data-mark={mark ?? "none"}
        onClick={() => {
          onSelect(id);
          if (foldable) setOpen(false);
        }}
      >
        <span className="ally-parts__label">{label}</span>
        <Mark mark={mark} locked={locked} />
      </Button>
    </li>
  );

  return (
    <nav className="ally-parts" aria-label={C.list.title} data-testid="part-list">
      <div className="ally-parts__head">
        <h2 className="ally-heading ally-parts__title">{C.list.title}</h2>
        {foldable ? (
          <Button
            variant="bare"
            type="button"
            className="ally-parts__count"
            aria-expanded={open}
            aria-controls="ally-parts-rows"
            onClick={() => setOpen(o => !o)}
            data-testid="part-list-count"
          >
            {leftLabel(left)}
          </Button>
        ) : (
          <p className="ally-parts__count" data-testid="part-list-count">
            {leftLabel(left)}
          </p>
        )}
      </div>
      {shown && (
        <>
          <ul className="ally-parts__rows" id="ally-parts-rows">
            {rows.map(r => item(r.id, rowLabel(r), r.mark, r.locked))}
          </ul>
          {shelf && (
            <div className="ally-parts__shelf">
              <Button
                variant="bare"
                type="button"
                className="ally-parts__row ally-parts__row--shelf"
                data-testid="part-row-shelf"
                onClick={() => {
                  shelf.onOpen();
                  if (foldable) setOpen(false);
                }}
              >
                <span className="ally-parts__label">{MESH5_COPY.slot.add}</span>
              </Button>
              {shelf.waiting > 0 && (
                <p className="ally-small ally-parts__waiting" data-testid="part-shelf-waiting">
                  {fill(MESH5_COPY.slot.waiting, { n: shelf.waiting })}
                </p>
              )}
            </div>
          )}
          <ul className="ally-parts__rows ally-parts__rows--botwide">
            {item(
              "settings",
              C.list.settings,
              places.settings.mark,
              false,
              " ally-parts__row--botwide",
            )}
            {preview &&
              item(
                "preview",
                C.list.preview,
                places.preview.mark,
                false,
                " ally-parts__row--botwide",
              )}
          </ul>
        </>
      )}
    </nav>
  );
};

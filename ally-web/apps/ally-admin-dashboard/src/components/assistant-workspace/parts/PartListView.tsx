import React, { useState } from "react";

import { Button, ListNav } from "@ally-ui-mono/design-system";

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

const Mark: React.FC<{ mark: PartMark; locked?: boolean }> = ({ mark, locked }) => (
  <span className="ds-type-caption ally-parts__mark" data-mark={mark ?? "none"}>
    {mark && (
      <>
        <span aria-hidden="true">{mark === "done" ? "✓" : "!"}</span>
        <span className="sr-only">{mark === "done" ? C.list.done : C.list.needs}</span>
      </>
    )}
    {locked && (
      <>
        <span aria-hidden="true">🔒</span>
        <span className="sr-only">{C.list.locked}</span>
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

  // A row says its state in words too (the mark's screen-reader text), so it keeps its full name
  // however narrow the column (FX21 TA-27).
  const item = (id: PartRowId | BotWidePlace, label: string, mark: PartMark, locked = false) => ({
    id,
    label,
    mark: <Mark mark={mark} locked={locked} />,
    testId: `part-row-${id}`,
  });
  const choose = (id: string) => {
    onSelect(id as PartRowId | BotWidePlace);
    if (foldable) setOpen(false);
  };

  return (
    <div className="ally-parts" data-testid="part-list">
      <div className="ally-parts__head">
        <h2 className="ds-type-h4 ally-parts__title">{C.list.title}</h2>
        {foldable ? (
          <Button
            variant="ghost"
            size="sm"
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
          <div id="ally-parts-rows">
            <ListNav
              label={C.list.title}
              current={selected}
              onSelect={choose}
              items={rows.map(r => item(r.id, rowLabel(r), r.mark, r.locked))}
            />
          </div>
          {shelf && (
            <div className="ally-parts__shelf">
              <Button
                variant="ghost"
                data-testid="part-row-shelf"
                onClick={() => {
                  shelf.onOpen();
                  if (foldable) setOpen(false);
                }}
              >
                {MESH5_COPY.slot.add}
              </Button>
              {shelf.waiting > 0 && (
                <p
                  className="ds-type-body-compact text-ds-muted ally-parts__waiting"
                  data-testid="part-shelf-waiting"
                >
                  {fill(MESH5_COPY.slot.waiting, { n: shelf.waiting })}
                </p>
              )}
            </div>
          )}
          <div className="ally-parts__botwide">
            <ListNav
              label={C.list.botWide}
              current={selected}
              onSelect={choose}
              items={[
                item("settings", C.list.settings, places.settings.mark),
                ...(preview ? [item("preview", C.list.preview, places.preview.mark)] : []),
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
};

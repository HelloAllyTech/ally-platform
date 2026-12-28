import React from "react";

import { RowButton } from "@ally-ui-mono/design-system";
import type { PmCard } from "@types";

import { copy } from "./copy";
import { isNeedsYou } from "./format";

export interface QueueRailProps {
  cards: PmCard[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * The queue: one row per card with a kind icon and a word for its status. Rows are buttons, so
 * nothing interactive (Carbon Tag renders a button) is nested inside them.
 */
export const QueueRail: React.FC<QueueRailProps> = ({ cards, selectedId, onSelect }) => (
  <nav aria-label={copy.queueLabel}>
    <ul className="flex flex-col gap-1">
      {cards.map(card => {
        const needs = isNeedsYou(card);
        const selected = card.id === selectedId;
        return (
          <li key={card.id}>
            <div
              className={`rounded-ds-control border ${
                selected
                  ? "border-ds-accent bg-ds-accent-soft"
                  : "border-ds-line-strong bg-ds-surface"
              }`}
            >
              <RowButton
                aria-current={selected ? "true" : undefined}
                onClick={() => onSelect(card.id)}
              >
                <span className="flex min-h-11 w-full items-start gap-2 text-sm">
                  <span aria-hidden="true" className="mt-0.5 w-4 shrink-0">
                    {needs ? "⚠" : card.kind === "question" ? "?" : "◆"}
                  </span>
                  <span className="flex flex-col">
                    <span className="font-medium">{card.title}</span>
                    <span className="text-xs text-typography-600">
                      {needs ? copy.needsYouTag : copy.kind[card.kind]}
                    </span>
                  </span>
                </span>
              </RowButton>
            </div>
          </li>
        );
      })}
    </ul>
  </nav>
);

import React, { useMemo } from "react";

import type { HandbookNode } from "@api";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

import { shortDate } from "../handbookRun";

/**
 * The outline as an accessible nested list (sections › subsections › chapters), in reading order.
 * Each chapter row is a button that opens it, and says its level, reading time, last change and
 * whether readers can see it. A hidden section hides everything under it, so its chapters say so.
 * (`data-chapter-hidden`, not `data-hidden`: a global stylesheet hides every `[data-hidden]`.)
 */
export const OutlineTree: React.FC<{ nodes: HandbookNode[]; onOpen: (id: string) => void }> = ({
  nodes,
  onOpen,
}) => {
  const children = useMemo(() => {
    const map = new Map<string | null, HandbookNode[]>();
    for (const node of nodes) map.set(node.parentId, [...(map.get(node.parentId) ?? []), node]);
    return map;
  }, [nodes]);

  const render = (parent: string | null, depth: number, hiddenAbove: boolean): React.ReactNode => {
    const list = children.get(parent) ?? [];
    if (list.length === 0) return null;
    return (
      <ul
        className={
          depth === 0 ? "flex flex-col gap-4" : "flex flex-col border-l border-neutral-200 pl-4"
        }
        aria-label={depth === 0 ? en.handbook.outline.treeLabel : undefined}
      >
        {list.map(node =>
          node.type === "chapter" ? (
            <li key={node.id}>
              <ChapterRow node={node} hiddenAbove={hiddenAbove} onOpen={() => onOpen(node.id)} />
            </li>
          ) : (
            <li key={node.id} className="flex flex-col gap-1" data-testid="handbook-outline-group">
              <span
                className={`flex flex-wrap items-center gap-2 ${
                  node.type === "section"
                    ? "text-base text-typography-900"
                    : "pt-2 text-sm text-typography-800"
                }`}
              >
                {node.title}
                {node.hidden && (
                  <Tag type="gray" size="sm">
                    {en.handbook.outline.hiddenWithin}
                  </Tag>
                )}
              </span>
              {render(node.id, depth + 1, hiddenAbove || node.hidden)}
            </li>
          ),
        )}
      </ul>
    );
  };

  return <nav data-testid="handbook-outline">{render(null, 0, false)}</nav>;
};

const ChapterRow: React.FC<{ node: HandbookNode; hiddenAbove: boolean; onOpen: () => void }> = ({
  node,
  hiddenAbove,
  onOpen,
}) => {
  const copy = en.handbook.outline;
  const level = node.level ? (copy.levels[node.level] ?? node.level) : null;
  const change = node.lastChange
    ? `${en.handbook.grades[node.lastChange.grade] ?? node.lastChange.grade} · ${shortDate(node.lastChange.at)}`
    : copy.notWritten;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={copy.openChapter(node.title)}
      className="flex w-full flex-col gap-1 px-2 py-2 text-left hover:bg-neutral-50 focus:outline focus:outline-2 focus:outline-offset-[-2px] sm:flex-row sm:items-center sm:justify-between"
      data-testid="handbook-outline-chapter"
      data-chapter-hidden={node.hidden || hiddenAbove ? "true" : "false"}
    >
      <span className="flex flex-wrap items-center gap-2 text-sm text-typography-900">
        {node.title}
        {(node.hidden || hiddenAbove) && (
          <Tag type="gray" size="sm">
            {copy.hidden}
          </Tag>
        )}
      </span>
      <span className="flex flex-wrap gap-x-3 text-xs text-typography-600">
        {level && <span>{level}</span>}
        {node.readingMinutes ? <span>{copy.minutes(node.readingMinutes)}</span> : null}
        <span>{change}</span>
      </span>
    </button>
  );
};

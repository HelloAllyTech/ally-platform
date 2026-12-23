import React, { useState } from "react";

import { toast } from "sonner";

import { Switch } from "@ally-ui-mono/ui-shared";
import {
  useGetHandbookFlagsQuery,
  useSetHandbookChapterHiddenMutation,
  useSetHandbookFlagStatusMutation,
  type HandbookFlag,
  type HandbookFlagStatus,
  type HandbookNode,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { ContentSwitcher, Tooltip } from "@components/design-system-v2/adapters/Controls";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";

import { shortDate } from "../handbookRun";

const FILTERS: HandbookFlagStatus[] = ["new", "seen", "resolved"];

interface FlagsInboxProps {
  slug: string;
  /** The outline, to know which chapters are already hidden. */
  nodes: HandbookNode[];
  onOpenChapter: (nodeId: string) => void;
}

/**
 * Reader flags (PLAN §10.5): what readers said about a chapter, newest first, filtered new / seen /
 * resolved, each with Mark seen · Resolve · Hide chapter. A flag's text is the reader's own words:
 * it is shown here and nowhere else, and never logged or sent to analytics.
 */
export const FlagsInbox: React.FC<FlagsInboxProps> = ({ slug, nodes, onOpenChapter }) => {
  const copy = en.handbook.flags;
  const [status, setStatus] = useState<HandbookFlagStatus>("new");
  const [failed, setFailed] = useState(false);
  const query = useGetHandbookFlagsQuery({ slug, status });
  const [setFlag, flagState] = useSetHandbookFlagStatusMutation();
  const [setHidden, hiddenState] = useSetHandbookChapterHiddenMutation();

  const hidden = new Set(nodes.filter(n => n.hidden).map(n => n.id));
  const flags = query.data?.flags ?? [];

  const mark = (flag: HandbookFlag, next: "seen" | "resolved") => {
    setFailed(false);
    setFlag({ slug, id: flag.id, status: next })
      .unwrap()
      .catch(() => setFailed(true));
  };

  const hide = (flag: HandbookFlag) => {
    setFailed(false);
    setHidden({ slug, nodeId: flag.nodeId, hidden: true })
      .unwrap()
      .then(() => toast.success(en.handbook.chapter.hiddenToast))
      .catch(() => setFailed(true));
  };

  return (
    <div className="flex flex-col gap-4" data-testid="handbook-flags">
      <div className="max-w-[24rem]">
        <ContentSwitcher
          size="sm"
          selectedIndex={FILTERS.indexOf(status)}
          onChange={({ name }: { name?: string | number }) =>
            setStatus(
              FILTERS.includes(name as HandbookFlagStatus) ? (name as HandbookFlagStatus) : "new",
            )
          }
          aria-label={copy.filterLabel}
        >
          {FILTERS.map(f => (
            <Switch key={f} name={f} text={copy.filters[f]} />
          ))}
        </ContentSwitcher>
      </div>
      <p className="text-xs text-typography-600">{copy.privacy}</p>

      {failed && (
        <p role="alert" className="text-sm text-typography-900">
          {copy.failed}
        </p>
      )}

      {query.isLoading ? (
        <SkeletonText paragraph lineCount={4} />
      ) : query.isError ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-sm text-typography-900">{copy.loadFailed}</p>
          <Button kind="tertiary" size="sm" onClick={() => void query.refetch()}>
            {en.handbook.chapter.retry}
          </Button>
        </div>
      ) : flags.length === 0 ? (
        <p className="text-sm text-typography-700" data-testid="handbook-flags-empty">
          {copy.empty[status]}
        </p>
      ) : (
        <ul className="flex flex-col" aria-label={copy.listLabel}>
          {flags.map(flag => (
            <li
              key={flag.id}
              className="flex flex-col gap-2 border-b border-neutral-200 py-3"
              data-testid="handbook-flag"
              data-status={flag.status}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Tag type={flag.kind === "wrong" ? "red" : "cool-gray"} size="sm">
                  {copy.kinds[flag.kind] ?? copy.kinds.other}
                </Tag>
                <button
                  type="button"
                  className="text-left text-sm text-typography-900 underline"
                  onClick={() => onOpenChapter(flag.nodeId)}
                >
                  {flag.chapterTitle}
                </button>
                <span className="text-xs text-typography-600">
                  {copy.meta(flag.revision, shortDate(flag.at))}
                </span>
              </div>
              {/* The reader's own words: kept out of any capture tool. */}
              <p
                className="ph-no-capture text-sm text-typography-800"
                data-ph-no-capture="true"
                data-testid="handbook-flag-text"
              >
                {flag.text || copy.noText}
              </p>
              <div className="flex flex-wrap gap-2">
                {flag.status === "new" && (
                  <Button
                    kind="ghost"
                    size="sm"
                    disabled={flagState.isLoading}
                    onClick={() => mark(flag, "seen")}
                  >
                    {copy.markSeen}
                  </Button>
                )}
                {flag.status !== "resolved" && (
                  <Button
                    kind="tertiary"
                    size="sm"
                    disabled={flagState.isLoading}
                    onClick={() => mark(flag, "resolved")}
                  >
                    {copy.resolve}
                  </Button>
                )}
                {hidden.has(flag.nodeId) ? (
                  <span className="self-center text-xs text-typography-700">
                    {copy.chapterHidden}
                  </span>
                ) : (
                  <Tooltip description={en.handbook.chapter.hideTip} align="top">
                    <span className="inline-flex">
                      <Button
                        kind="danger--ghost"
                        size="sm"
                        disabled={hiddenState.isLoading}
                        onClick={() => hide(flag)}
                      >
                        {copy.hideChapter}
                      </Button>
                    </span>
                  </Tooltip>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

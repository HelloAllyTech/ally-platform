import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { Button, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import {
  useResumeHandbookUpdateMutation,
  useSetHandbookChapterHiddenMutation,
  type HandbookIssue,
  type HandbookRun,
} from "@api";
import { en } from "@constants";

import { gateSentence, limitUsedUp, usd } from "../handbookRun";

interface IssuesPanelProps {
  slug: string;
  run: HandbookRun;
  issues: HandbookIssue[];
  /** Opens a chapter on the Handbook tab. */
  onOpenChapter: (nodeId: string) => void;
  /** The limit is already used up: continuing needs a higher one first. */
  onRaise: () => void;
  onClose: () => void;
}

/**
 * A held update's issues (PLAN §10.2 "Review issues"): each problem in one plain sentence, under the
 * chapter it is in, with the two ways forward. Rewriting asks the engine to write those chapters
 * once more and check again (it costs a little, under the same limit). Hiding a chapter is instant
 * and takes it out of the check, so the rest can go live; it can be shown again later.
 */
export const IssuesPanel: React.FC<IssuesPanelProps> = ({
  slug,
  run,
  issues,
  onOpenChapter,
  onRaise,
  onClose,
}) => {
  const copy = en.handbook.issues;
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<string | null>(null);
  const [hide, hideState] = useSetHandbookChapterHiddenMutation();
  const [resume, resumeState] = useResumeHandbookUpdateMutation();

  // One group per chapter, then the problems that belong to the whole book.
  const groups = useMemo(() => {
    const byNode = new Map<string, { title: string; codes: string[] }>();
    const book: string[] = [];
    for (const issue of issues) {
      if (!issue.nodeId) {
        book.push(issue.code);
        continue;
      }
      const group = byNode.get(issue.nodeId) ?? { title: issue.title ?? "", codes: [] };
      if (!group.codes.includes(issue.code)) group.codes.push(issue.code);
      byNode.set(issue.nodeId, group);
    }
    return { chapters: [...byNode.entries()], book: [...new Set(book)] };
  }, [issues]);

  return (
    <section
      className="flex w-full flex-col gap-4 border border-neutral-300 bg-white p-5"
      aria-label={copy.heading}
      data-testid="handbook-issues"
    >
      <h3 className="text-lg text-typography-900">{copy.heading}</h3>
      <ul className="flex flex-col gap-3">
        {groups.chapters.map(([nodeId, group]) => (
          <li
            key={nodeId}
            className="flex flex-col gap-2 border-b border-neutral-200 pb-3"
            data-testid="handbook-issue"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-typography-900">{group.title}</span>
              <span className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => onOpenChapter(nodeId)}>
                  {copy.openChapter}
                </Button>
                {hidden.has(nodeId) ? (
                  <span className="self-center text-xs text-typography-700">{copy.hidden}</span>
                ) : (
                  <TooltipProvider>
                    <Tooltip label={en.handbook.chapter.hideTip}>
                      <span className="inline-flex">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={hideState.isLoading}
                          onClick={() => {
                            setFailed(null);
                            hide({ slug, nodeId, hidden: true })
                              .unwrap()
                              .then(() => {
                                setHidden(prev => new Set(prev).add(nodeId));
                                toast.success(en.handbook.chapter.hiddenToast);
                              })
                              .catch(() => setFailed(en.handbook.chapter.hideFailed));
                          }}
                        >
                          {copy.hideChapter}
                        </Button>
                      </span>
                    </Tooltip>
                  </TooltipProvider>
                )}
              </span>
            </div>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-typography-800">
              {group.codes.map(code => (
                <li key={code}>{gateSentence(code)}</li>
              ))}
            </ul>
          </li>
        ))}
        {groups.book.length > 0 && (
          <li className="flex flex-col gap-2" data-testid="handbook-issue">
            <span className="text-sm text-typography-900">{copy.wholeBook}</span>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-typography-800">
              {groups.book.map(code => (
                <li key={code}>{gateSentence(code)}</li>
              ))}
            </ul>
          </li>
        )}
      </ul>
      <div className="flex flex-col gap-1 text-sm text-typography-700">
        <p>{copy.rewriteExplain(run.capUsd === null ? usd(run.spentUsd) : usd(run.capUsd))}</p>
        {groups.chapters.length > 0 && <p>{copy.hideExplain}</p>}
      </div>
      {failed && (
        <p role="alert" className="text-sm text-typography-900">
          {failed}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          {copy.close}
        </Button>
        <Button
          variant="primary"
          disabled={resumeState.isLoading}
          onClick={() => {
            setFailed(null);
            if (limitUsedUp(run)) {
              onRaise();
              return;
            }
            resume({ slug, id: run.id })
              .unwrap()
              .catch(() => setFailed(en.handbook.raise.failed));
          }}
          data-testid="handbook-rewrite"
        >
          {copy.rewrite}
        </Button>
      </div>
    </section>
  );
};

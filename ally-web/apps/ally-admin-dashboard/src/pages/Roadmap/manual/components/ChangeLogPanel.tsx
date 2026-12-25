import React, { useState } from "react";

import { MoreVertical } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button as DsButton, Dialog, Menu, SidePanel } from "@ally-ui-mono/design-system";
import { useGetManualChangesQuery, useRevertManualPageMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";
import type { ManualChangeRow } from "@types";
import { formatDate, formatRelativeTime } from "@utils";

import { useManualHref } from "../hooks/useManualData";

const ChangeList: React.FC<{
  slug?: string;
  onRestore?: (change: ManualChangeRow) => void;
}> = ({ slug, onRestore }) => {
  const hrefFor = useManualHref();
  const copy = en.productManual.changes;
  const { data, isLoading, isError, refetch } = useGetManualChangesQuery({ slug, limit: 30 });
  if (isLoading) return <SkeletonText paragraph lineCount={6} />;
  if (isError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="m-0 text-sm text-typography-800">{copy.loadFailed}</p>
        <Button kind="tertiary" size="sm" onClick={() => refetch()}>
          {en.productManual.retry}
        </Button>
      </div>
    );
  }
  const changes = data ?? [];
  if (changes.length === 0) return <p className="m-0 text-sm text-typography-600">{copy.empty}</p>;
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {changes.map((change, index) => (
        <li
          key={change.id}
          className="flex items-start gap-3 border-b border-border-light py-3 last:border-b-0"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {!slug && (
              <Link
                to={hrefFor(change.slug)}
                className="text-sm font-semibold text-typography-900 hover:underline"
              >
                {change.pageTitle}
              </Link>
            )}
            <p className="m-0 text-sm text-typography-800">{change.reason || copy.noReason}</p>
            <p className="m-0 flex flex-wrap items-center gap-2 text-xs text-typography-600">
              <span title={formatDate(change.at)}>{formatRelativeTime(change.at)}</span>
              <span aria-hidden>·</span>
              <span>{change.authorLabel}</span>
              {change.revertOf && (
                <Tag type="purple" size="sm" className="!m-0">
                  {copy.reverted}
                </Tag>
              )}
              {slug && index === 0 && (
                <Tag type="gray" size="sm" className="!m-0">
                  {copy.current}
                </Tag>
              )}
            </p>
          </div>
          {onRestore && slug && index > 0 && (
            <Menu
              trigger={
                <DsButton
                  variant="ghost"
                  size="sm"
                  iconOnly
                  aria-label={copy.actions}
                  icon={<MoreVertical aria-hidden />}
                />
              }
              items={[{ id: "restore", label: copy.restore, onSelect: () => onRestore(change) }]}
            />
          )}
        </li>
      ))}
    </ol>
  );
};

/**
 * What changed: one page's revisions (with Restore this version), or — with no slug — the recent
 * changes across the whole manual. Authors are named by `authorLabel`; a revert says so.
 */
export const ChangeLogPanel: React.FC<{
  open: boolean;
  slug?: string | null;
  pageTitle?: string | null;
  onClose: () => void;
}> = ({ open, slug, pageTitle, onClose }) => {
  const copy = en.productManual.changes;
  const [restoring, setRestoring] = useState<ManualChangeRow | null>(null);
  const [revert, { isLoading }] = useRevertManualPageMutation();

  const restore = async () => {
    if (!restoring || !slug) return;
    try {
      await revert({ slug, revisionId: restoring.id }).unwrap();
      toast.success(copy.restored);
    } catch {
      toast.error(copy.restoreFailed);
    } finally {
      setRestoring(null);
    }
  };

  return (
    <>
      <SidePanel
        open={open}
        onOpenChange={next => {
          if (!next) onClose();
        }}
        size="sm"
        title={slug ? copy.title(pageTitle ?? slug) : copy.recentTitle}
      >
        <div className="ally-v2 px-1">
          {open && (
            <ChangeList key={slug ?? "all"} slug={slug ?? undefined} onRestore={setRestoring} />
          )}
        </div>
      </SidePanel>
      <Dialog
        open={!!restoring}
        size="sm"
        title={copy.confirmTitle}
        onOpenChange={next => {
          if (!next) setRestoring(null);
        }}
        footer={
          <>
            <DsButton variant="secondary" onClick={() => setRestoring(null)}>
              {copy.cancel}
            </DsButton>
            <DsButton variant="primary" disabled={isLoading} onClick={() => void restore()}>
              {copy.confirm}
            </DsButton>
          </>
        }
      >
        <p className="text-sm text-typography-800">
          {restoring ? copy.confirmBody(formatRelativeTime(restoring.at)) : ""}
        </p>
      </Dialog>
    </>
  );
};

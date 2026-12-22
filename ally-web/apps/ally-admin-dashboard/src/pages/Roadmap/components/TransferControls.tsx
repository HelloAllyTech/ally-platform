import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { OverflowMenuItem } from "@ally-ui-mono/ui-shared";
import { Button } from "@components/design-system-v2/adapters/Button";
import { OverflowMenu, Tag } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import type { RoadmapTransfer } from "@types";

import { RoadmapDialog } from "./RoadmapDialog";
import { RoadmapDropdown } from "./RoadmapDropdown";
import {
  useDecideRoadmapTransferMutation,
  useGetRoadmapPeopleQuery,
  useGetRoadmapTransfersQuery,
  useRequestRoadmapTransferMutation,
} from "../../../api/roadmapTransfers";
import { useRoadmapBreakpoint } from "../hooks/useRoadmapBreakpoint";

const errorMessage = (error: unknown): string | undefined => {
  const data = (error as { data?: { message?: unknown } } | undefined)?.data;
  return typeof data?.message === "string" ? data.message : undefined;
};

/** Accept / decline / cancel one request, with the toast each deserves. */
const useDecide = () => {
  const [decide, { isLoading }] = useDecideRoadmapTransferMutation();
  const copy = en.roadmapV2.transfer;
  const run = async (transfer: RoadmapTransfer, decision: "accept" | "decline" | "cancel") => {
    try {
      await decide({ transfer, decision }).unwrap();
      toast.success(
        decision === "accept"
          ? copy.accepted
          : decision === "decline"
            ? copy.declined
            : copy.cancelled,
      );
    } catch (error) {
      toast.error(errorMessage(error) ?? copy.decideFailed);
    }
  };
  return { run, isLoading };
};

/**
 * The ⋯ on a card or draft: only its holder (a card's builder, a draft's author) sees Hand over,
 * which changes hands at once; nobody can claim. The asker of an older waiting request can still
 * cancel it. No menu at all for anyone else.
 */
export const TransferMenu: React.FC<{
  subject: "card" | "draft";
  code: string;
  title: string;
  /** The current holder: a card's builder, a draft's author; null when a card has none. */
  holderId: number | null;
  pending?: RoadmapTransfer;
  currentUserId?: number;
}> = ({ subject, code, title, holderId, pending, currentUserId }) => {
  const copy = en.roadmapV2.transfer;
  const { run: decide } = useDecide();
  const [pickerOpen, setPickerOpen] = useState(false);
  const isHolder = currentUserId != null && holderId === currentUserId;
  const myRequest = !!pending && pending.requestedBy.id === currentUserId;

  // Never an OverflowMenu with no items: Carbon throws on an empty one.
  const items: React.ReactElement[] = [];
  if (!pending && isHolder) {
    items.push(
      <OverflowMenuItem
        key="handover"
        itemText={copy.handover}
        onClick={() => setPickerOpen(true)}
      />,
    );
  }
  if (pending && myRequest) {
    items.push(
      <OverflowMenuItem
        key="cancel"
        itemText={copy.cancel}
        onClick={() => void decide(pending, "cancel")}
      />,
    );
  }

  return (
    <>
      {items.length > 0 && (
        <OverflowMenu
          aria-label={copy.menu(title)}
          iconDescription={copy.menu(title)}
          flipped
          size="sm"
          menuOptionsClass="!z-[9100] !w-56 [&_.cds--overflow-menu-options\_\_btn]:!max-w-none"
        >
          {items}
        </OverflowMenu>
      )}
      <HandoverDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        subject={subject}
        code={code}
        excludeIds={[holderId, currentUserId].filter((id): id is number => id != null)}
      />
    </>
  );
};

/** Pick who to hand it to: anyone in the team with the Idea role or above, but not you (its holder). */
const HandoverDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  subject: "card" | "draft";
  code: string;
  excludeIds: number[];
}> = ({ open, onClose, subject, code, excludeIds }) => {
  const copy = en.roadmapV2.transfer;
  const breakpoint = useRoadmapBreakpoint();
  const { data } = useGetRoadmapPeopleQuery(undefined, { skip: !open });
  const [request, { isLoading }] = useRequestRoadmapTransferMutation();
  const [toUserId, setToUserId] = useState("");
  const options = useMemo(() => {
    const people = (data?.people ?? []).filter(p => !excludeIds.includes(p.id));
    // Two people can share a name (two accounts, one person): add the email, or the id as a last
    // resort, only where names collide, so the list stays clean for everyone else.
    const count = new Map<string, number>();
    people.forEach(p => count.set(p.name, (count.get(p.name) ?? 0) + 1));
    return people
      .map(p => ({
        value: String(p.id),
        label: (count.get(p.name) ?? 0) > 1 ? `${p.name} · ${p.email || `#${p.id}`}` : p.name,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [data, excludeIds]);
  const send = async () => {
    const id = Number(toUserId);
    if (!id) return;
    try {
      const result = await request({ subject, code, kind: "handover", toUserId: id }).unwrap();
      toast.success(copy.handoverSent(result.to.name));
      setToUserId("");
      onClose();
    } catch (error) {
      toast.error(errorMessage(error) ?? copy.failed);
    }
  };
  return (
    <RoadmapDialog
      open={open}
      onClose={onClose}
      title={copy.pickerTitle}
      primaryText={copy.send}
      primaryDisabled={!toUserId || isLoading}
      onPrimary={() => void send()}
      secondaryText={copy.pickerCancel}
      closeLabel={copy.pickerCancel}
      sheet={breakpoint === "phone" || breakpoint === "tablet"}
    >
      <RoadmapDropdown
        id={`handover-${code}`}
        labelText={copy.pickerLabel}
        placeholder={copy.pickerPlaceholder}
        options={options}
        value={toUserId}
        onChange={setToUserId}
        autoAlign
      />
    </RoadmapDialog>
  );
};

/**
 * An older hand-over still waiting on a card or draft, said plainly; its recipient gets Accept and
 * Decline right there. New hand-overs apply at once. Nothing when there is none.
 */
export const TransferPending: React.FC<{ pending?: RoadmapTransfer; currentUserId?: number }> = ({
  pending,
  currentUserId,
}) => {
  const copy = en.roadmapV2.transfer;
  const { run, isLoading } = useDecide();
  if (!pending || pending.status !== "pending") return null;
  const mine = pending.recipient?.id != null && pending.recipient.id === currentUserId;
  const label = copy.pendingHandover(pending.to.name);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Tag type="warm-gray" size="sm" className="!m-0">
        {label}
      </Tag>
      {mine && (
        <>
          <Button
            kind="primary"
            size="sm"
            disabled={isLoading}
            onClick={() => void run(pending, "accept")}
          >
            {copy.accept}
          </Button>
          <Button
            kind="ghost"
            size="sm"
            disabled={isLoading}
            onClick={() => void run(pending, "decline")}
          >
            {copy.decline}
          </Button>
        </>
      )}
    </span>
  );
};

/**
 * Older hand-overs still waiting for you, at the top of Opportunities and Drafts, each with Accept
 * and Decline. Nothing when there are none.
 */
export const TransferInbox: React.FC<{ subject?: "card" | "draft" }> = ({ subject }) => {
  const copy = en.roadmapV2.transfer;
  const { data } = useGetRoadmapTransfersQuery(undefined, { pollingInterval: 60_000 });
  const { run, isLoading } = useDecide();
  const incoming = (data?.incoming ?? []).filter(t => !subject || t.subject === subject);
  if (!incoming.length) return null;
  return (
    <section
      aria-label={copy.inboxTitle(incoming.length)}
      className="border-b border-warning-200 bg-warning-50 px-4 py-2"
    >
      <h2 className="m-0 mb-1 text-sm font-semibold text-typography-900">
        {copy.inboxTitle(incoming.length)}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {incoming.map(t => (
          <li key={t.id} className="flex flex-wrap items-center gap-2 text-sm text-typography-900">
            <span className="min-w-0 flex-1">
              {copy.inboxHandover(t.requestedBy.name, t.title)}
            </span>
            <Button
              kind="primary"
              size="sm"
              disabled={isLoading}
              onClick={() => void run(t, "accept")}
            >
              {copy.accept}
            </Button>
            <Button
              kind="ghost"
              size="sm"
              disabled={isLoading}
              onClick={() => void run(t, "decline")}
            >
              {copy.decline}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
};

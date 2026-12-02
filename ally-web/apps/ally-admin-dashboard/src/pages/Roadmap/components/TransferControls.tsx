import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { Button, OverflowMenu, OverflowMenuItem, Tag } from "@ally-ui-mono/ui-shared";
import { en } from "@constants";
import type { RoadmapTransfer } from "@types";

import { RoadmapDialog } from "./RoadmapDialog";
import { RoadmapDropdown } from "./RoadmapDropdown";
import { useRoadmapBreakpoint } from "../hooks/useRoadmapBreakpoint";
import {
  useDecideRoadmapTransferMutation,
  useGetRoadmapPeopleQuery,
  useGetRoadmapTransfersQuery,
  useRequestRoadmapTransferMutation,
} from "../../../api/roadmapTransfers";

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
 * The ⋯ on a card or draft: Claim it from whoever holds it, Hand it over to someone in the team, or
 * cancel your own waiting request. Every one is a request the recipient accepts (a claim on a card
 * with no builder applies at once). Shown to anyone with the Idea role or above.
 */
export const TransferMenu: React.FC<{
  subject: "card" | "draft";
  code: string;
  title: string;
  /** The current holder: a card's builder, a draft's author; null when a card has none. */
  holderId: number | null;
  holderName?: string;
  pending?: RoadmapTransfer;
  currentUserId?: number;
}> = ({ subject, code, title, holderId, holderName, pending, currentUserId }) => {
  const copy = en.roadmapV2.transfer;
  const [request, { isLoading }] = useRequestRoadmapTransferMutation();
  const { run: decide } = useDecide();
  const [pickerOpen, setPickerOpen] = useState(false);
  const isHolder = currentUserId != null && holderId === currentUserId;
  const myRequest = !!pending && pending.requestedBy.id === currentUserId;

  const claim = async () => {
    try {
      const result = await request({ subject, code, kind: "claim" }).unwrap();
      toast.success(
        result.status === "accepted"
          ? copy.claimedNow
          : copy.claimSent(result.recipient?.name ?? holderName ?? ""),
      );
    } catch (error) {
      toast.error(errorMessage(error) ?? copy.failed);
    }
  };

  // Never an OverflowMenu with no items: Carbon throws on an empty one.
  const items: React.ReactElement[] = [];
  if (!pending && !isHolder) {
    items.push(
      <OverflowMenuItem
        key="claim"
        itemText={copy.claim}
        disabled={isLoading}
        onClick={() => void claim()}
      />,
    );
  }
  if (!pending) {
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

/** Pick who to hand it to: anyone in the team with the Idea role or above, but not its holder or you. */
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
  const options = useMemo(
    () =>
      (data?.people ?? [])
        .filter(p => !excludeIds.includes(p.id))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(p => ({ value: String(p.id), label: p.name })),
    [data, excludeIds],
  );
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
      secondaryText={en.roadmapV2.draft.submitCancel}
      closeLabel={en.roadmapV2.draft.submitCancel}
      sheet={breakpoint === "phone" || breakpoint === "tablet"}
    >
      <RoadmapDropdown
        id={`handover-${code}`}
        labelText={copy.pickerLabel}
        options={[{ value: "", label: copy.pickerPlaceholder }, ...options]}
        value={toUserId}
        onChange={setToUserId}
      />
    </RoadmapDialog>
  );
};

/**
 * A waiting request on a card or draft, said plainly; its recipient gets Accept and Decline right
 * there. Nothing when there is none.
 */
export const TransferPending: React.FC<{ pending?: RoadmapTransfer; currentUserId?: number }> = ({
  pending,
  currentUserId,
}) => {
  const copy = en.roadmapV2.transfer;
  const { run, isLoading } = useDecide();
  if (!pending || pending.status !== "pending") return null;
  const mine = pending.recipient?.id != null && pending.recipient.id === currentUserId;
  const label =
    pending.kind === "handover"
      ? copy.pendingHandover(pending.to.name)
      : copy.pendingClaim(pending.requestedBy.name);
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
 * Requests waiting for you, at the top of Opportunities and Drafts: who wants to hand you what, or
 * take what over from you, each with Accept and Decline. Nothing when there are none.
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
              {t.kind === "handover"
                ? copy.inboxHandover(t.requestedBy.name, t.title)
                : copy.inboxClaim(t.requestedBy.name, t.title)}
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

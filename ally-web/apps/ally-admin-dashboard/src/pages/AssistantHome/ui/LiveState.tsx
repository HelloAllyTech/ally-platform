import React, { useState } from "react";

import {
  useApplyWorkingCopyMutation,
  useGetChatbotWorkingCopyQuery,
  useGetPendingChangesQuery,
} from "@api";
import { WORKSPACE_COPY } from "@components/assistant-workspace";
import { Button } from "@components/v2";

import { CHANGE_CONTROLS } from "../copy/change";
import { UX3_COPY } from "../copy/ux3";

const H = UX3_COPY.header;

/** RX1 K10: a pending field in plain words. */
const fieldLabel = (field: string): string =>
  (CHANGE_CONTROLS.fields as Record<string, string>)[field] ?? H.fields[field] ?? H.otherField;

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

/**
 * UX3 (U10): the header of a live assistant says whether what people see is what's here.
 * "Everything's published", or "1 change not published yet · [Publish changes]", counted from the
 * working copy's own pending list (one per field changed), then "Published. People see your changes
 * now." Publishing stays in the header, so it finishes in view wherever the owner is on the home.
 */
export const LiveState: React.FC<{ botId: string; canEdit: boolean }> = ({ botId, canEdit }) => {
  const { data: wc } = useGetChatbotWorkingCopyQuery(botId);
  const draftId = wc?.live ? wc.draftId : null;
  const { data: pending } = useGetPendingChangesQuery(draftId ?? "", { skip: !draftId });
  const [apply, { isLoading: publishing }] = useApplyWorkingCopyMutation();
  const [said, setSaid] = useState<"done" | "failed" | null>(null);
  // RX1 F3: why it wasn't published, each change's own reason or the server's words.
  const [reasons, setReasons] = useState<string[]>([]);
  // RX1 K10: Publish changes asks first ("Publish 2 changes?", naming them); never on one click.
  const [confirming, setConfirming] = useState(false);
  if (!draftId || !pending) return null;
  // MM1: the media library is one pending field, but each file's change counts as one.
  const n = pending.changes.reduce(
    (sum, change) =>
      sum +
      (change.field === "media" && Array.isArray(change.working)
        ? Math.max(1, change.working.length)
        : 1),
    0,
  );

  const publish = async () => {
    setConfirming(false);
    setSaid(null);
    setReasons([]);
    try {
      const out = await apply({ id: draftId }).unwrap();
      setSaid(out.notApplied.length ? "failed" : "done");
      setReasons(out.notApplied.map(n => WORKSPACE_COPY.waiting.notApplied(n.field, n.errorCode)));
    } catch (error) {
      setSaid("failed");
      const message = (error as { data?: { message?: unknown } })?.data?.message;
      if (typeof message === "string" && message.trim()) setReasons([message]);
    }
  };

  if (publishing) {
    return (
      <span className="ally-small ally-home__live-state" role="status">
        {H.publishing}
      </span>
    );
  }
  // FIX-14DEC 4 (P21, UI7): with nothing waiting it says nothing ("Everything's published" beside
  // LIVE was a third signal); it still says so right after a publish.
  if (n === 0) {
    if (said !== "done") return null;
    return (
      <span className="ally-small ally-home__live-state" role="status" data-testid="live-state">
        {said === "done" ? H.done : H.published}
      </span>
    );
  }
  return (
    <span className="ally-small ally-home__live-state" role="status" data-testid="live-state">
      {said === "failed" ? H.failed : n === 1 ? H.pendingOne : fill(H.pending, { n })}
      {said === "failed" && reasons.length > 0 && (
        <span className="ally-home__live-reasons" data-testid="live-reasons">
          {reasons.map(reason => (
            <span key={reason} className="ally-small">
              {reason}
            </span>
          ))}
        </span>
      )}
      {canEdit && !confirming && (
        <Button
          variant="bare"
          type="button"
          className="ally-link ally-home__publish"
          onClick={() => setConfirming(true)}
        >
          {H.publish}
        </Button>
      )}
      {canEdit && confirming && (
        <span className="ally-home__publish-confirm" data-testid="publish-confirm">
          <span>{n === 1 ? H.confirmOne : fill(H.confirmMany, { n })}</span>
          <span className="ally-home__publish-what">
            {[...new Set(pending.changes.map(c => fieldLabel(c.field)))].join(", ")}
          </span>
          <Button
            variant="bare"
            type="button"
            className="ally-link ally-home__publish"
            onClick={() => void publish()}
          >
            {H.confirm}
          </Button>
          <Button
            variant="bare"
            type="button"
            className="ally-link"
            onClick={() => setConfirming(false)}
          >
            {H.cancel}
          </Button>
        </span>
      )}
    </span>
  );
};

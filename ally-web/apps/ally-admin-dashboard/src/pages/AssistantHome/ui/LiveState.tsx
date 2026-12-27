import React, { useState } from "react";

import {
  useApplyAssistantWaitingChangesMutation,
  useApplyWorkingCopyMutation,
  useGetAssistantWaitingChangesQuery,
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
export const LiveState: React.FC<{
  botId: string;
  canEdit: boolean;
  /** SV3-4 (E-29): opens the place to change a field Publish refused. */
  onEdit?: (field: string) => void;
}> = ({ botId, canEdit, onEdit }) => {
  const { data: wc } = useGetChatbotWorkingCopyQuery(botId);
  const draftId = wc?.live ? wc.draftId : null;
  const { data: pending } = useGetPendingChangesQuery(draftId ?? "", { skip: !draftId });
  // FX21 TA-4: settings held outside the working copy (who can chat, fixed messages …) wait in the
  // change history, not in the working copy's pending list, so Publish changes never offered them
  // and they stayed waiting for ever. They are counted, named and published here too.
  const { data: waiting } = useGetAssistantWaitingChangesQuery(botId, { skip: !draftId });
  const held = (waiting ?? []).filter(row => row.held);
  const [apply, { isLoading: applyingCopy }] = useApplyWorkingCopyMutation();
  const [applyHeld, { isLoading: applyingHeld }] = useApplyAssistantWaitingChangesMutation();
  const publishing = applyingCopy || applyingHeld;
  const [said, setSaid] = useState<"done" | "failed" | null>(null);
  // RX1 F3: why it wasn't published, each change's own reason or the server's words.
  const [reasons, setReasons] = useState<string[]>([]);
  // SV3-4 (E-29): the change the safety check refused, named, with its reason and an Edit button.
  const [refused, setRefused] = useState<{ field: string; why: string } | null>(null);
  // RX1 K10: Publish changes asks first ("Publish 2 changes?", naming them); never on one click.
  const [confirming, setConfirming] = useState(false);
  if (!draftId || !pending) return null;
  // MM1: the media library is one pending field, but each file's change counts as one.
  const n =
    pending.changes.reduce(
      (sum, change) =>
        sum +
        (change.field === "media" && Array.isArray(change.working)
          ? Math.max(1, change.working.length)
          : 1),
      0,
    ) + held.length;
  const names = [
    ...new Set([
      ...pending.changes.map(c => fieldLabel(c.field)),
      ...held.map(row => row.label ?? fieldLabel(row.field ?? "")),
    ]),
  ];

  const publish = async () => {
    setConfirming(false);
    setSaid(null);
    setReasons([]);
    setRefused(null);
    try {
      const notApplied: { field: string; errorCode: string }[] = [];
      if (pending.changes.length) {
        notApplied.push(...(await apply({ id: draftId }).unwrap()).notApplied);
      }
      // FX21 TA-4: then the held settings, through the change history's own Apply.
      if (held.length) {
        const out = await applyHeld({ chatbotId: botId, ids: held.map(row => row.id) }).unwrap();
        notApplied.push(...out.notApplied);
      }
      setSaid(notApplied.length ? "failed" : "done");
      setReasons(notApplied.map(n => WORKSPACE_COPY.waiting.notApplied(n.field, n.errorCode)));
    } catch (error) {
      setSaid("failed");
      const data = (error as { data?: { message?: unknown; details?: { field?: unknown } } })?.data;
      const message = data?.message;
      const field = data?.details?.field;
      if (typeof message === "string" && message.trim()) {
        if (typeof field === "string" && field) setRefused({ field, why: message.trim() });
        else setReasons([message]);
      }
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
      {said === "failed"
        ? refused
          ? H.refused
          : H.failed
        : n === 1
          ? H.pendingOne
          : fill(H.pending, { n })}
      {said === "failed" && refused && (
        <span className="ally-home__live-reasons" data-testid="live-refused">
          <span className="ally-small">
            {fill(H.refusedChange, { field: fieldLabel(refused.field), why: refused.why })}
          </span>
          {canEdit && onEdit && (
            <Button
              variant="bare"
              type="button"
              className="ally-link"
              onClick={() => onEdit(refused.field)}
            >
              {H.edit}
            </Button>
          )}
        </span>
      )}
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
          <span className="ally-home__publish-what">{names.join(", ")}</span>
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

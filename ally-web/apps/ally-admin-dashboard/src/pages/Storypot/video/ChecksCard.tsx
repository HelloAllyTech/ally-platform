import React, { useState } from "react";

import { CircleAlert, CircleCheck } from "lucide-react";
import { toast } from "sonner";

import {
  Button,
  Card,
  Dialog,
  Field,
  InlineMessage,
  Skeleton,
  Tag,
  Textarea,
} from "@ally-ui-mono/design-system";
import {
  useApproveStorypotVideoMutation,
  useAskStorypotChangesMutation,
  useConfirmStorypotClaimMutation,
  useGetStorypotChecksQuery,
  useRunStorypotChecksMutation,
  type StorypotMe,
  type StorypotVideo,
} from "@api";

import { PAGES_COPY } from "../copy";
import { apiMessage } from "./scenes";

const COPY = PAGES_COPY.video.checks;

/**
 * The checks a video must pass, the facts someone must confirm, what it costs, and the two
 * decisions: ask for changes, or approve and make the video. The lock is ally-be's: this
 * card only shows it. The button is off while a check fails or a fact is unanswered.
 */
export const ChecksCard: React.FC<{
  video: StorypotVideo;
  me: StorypotMe;
  /** Unsaved edits on screen: checks run on what is saved. */
  dirty: boolean;
}> = ({ video, me, dirty }) => {
  const { data, isLoading, isError, refetch } = useGetStorypotChecksQuery(video.id);
  const [run, running] = useRunStorypotChecksMutation();
  const [confirm, confirming] = useConfirmStorypotClaimMutation();
  const [ask, asking] = useAskStorypotChangesMutation();
  const [approve, approving] = useApproveStorypotVideoMutation();
  const [error, setError] = useState<string | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [note, setNote] = useState("");

  const onRun = async () => {
    setError(null);
    try {
      await run(video.id).unwrap();
    } catch (e) {
      setError(apiMessage(e, COPY.runFailed));
    }
  };
  const onConfirm = async (claimId: string) => {
    setError(null);
    try {
      await confirm({ id: video.id, claimId }).unwrap();
    } catch (e) {
      setError(apiMessage(e, COPY.confirmFailed));
    }
  };
  const onAsk = async () => {
    try {
      await ask({ id: video.id, note }).unwrap();
      setAskOpen(false);
      setNote("");
      toast.success(COPY.asked);
    } catch (e) {
      toast.error(apiMessage(e, COPY.askFailed));
    }
  };
  const onApprove = async () => {
    setError(null);
    try {
      const result = await approve({ id: video.id, baseVersion: video.currentVersion }).unwrap();
      if (result.finalError) setError(COPY.approvedButNotStarted(result.finalError));
      else toast.success(COPY.approved);
    } catch (e) {
      setError(apiMessage(e, COPY.approveFailed));
    }
  };

  const approved = video.status === "approved" && video.approvedVersion === video.currentVersion;

  return (
    <Card>
      <div className="flex flex-col gap-ds-3" data-testid="storypot-checks">
        <div className="flex flex-col gap-ds-1">
          <h2 className="ds-type-h4 text-ds-ink">{COPY.title}</h2>
          <p className="ds-type-caption text-ds-muted">{COPY.note}</p>
        </div>

        {isLoading && <Skeleton lines={5} />}
        {isError && (
          <InlineMessage tone="danger">
            {COPY.loadError}{" "}
            <Button variant="link" size="sm" onClick={() => void refetch()}>
              {PAGES_COPY.video.tryAgain}
            </Button>
          </InlineMessage>
        )}

        {data && (
          <>
            {data.changesAsked && (
              <InlineMessage tone="warning">
                <span className="ds-type-label">{COPY.changesAsked(data.changesAsked.by)}</span>
                <br />
                {data.changesAsked.note}
              </InlineMessage>
            )}

            <ul className="flex flex-col">
              {data.checks.map(check => (
                <li
                  key={check.id}
                  className="flex items-start gap-ds-2 border-t border-ds-line py-ds-2"
                >
                  <span className={check.passed ? "text-ds-success" : "text-ds-danger"} aria-hidden>
                    {check.passed ? <CircleCheck /> : <CircleAlert />}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="ds-type-label text-ds-ink">
                      {check.title}
                      <span className="sr-only"> ({check.passed ? COPY.passed : COPY.failed})</span>
                    </span>
                    <span className="ds-type-caption text-ds-muted">
                      {check.detail}
                      {check.scenes?.length ? ` ${COPY.scenes(check.scenes)}.` : ""}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            {!data.checked && me.can.runChecks && (
              <div className="flex flex-col gap-ds-1">
                <div>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={running.isLoading}
                    disabled={dirty}
                    onClick={() => void onRun()}
                  >
                    {COPY.run}
                  </Button>
                </div>
                <p className="ds-type-caption text-ds-muted">{COPY.runNote}</p>
              </div>
            )}

            {data.claims.length > 0 && (
              <div className="flex flex-col gap-ds-2">
                <h3 className="ds-type-label text-ds-ink">{COPY.facts}</h3>
                {data.claims.map(claim => (
                  <div
                    key={claim.id}
                    className="flex flex-col gap-ds-1 rounded-ds-control bg-ds-sunken p-ds-3"
                  >
                    <p className="ds-type-body text-ds-ink">{claim.text}</p>
                    {claim.status === "waiting" ? (
                      <div className="flex flex-wrap items-center gap-ds-2">
                        <Tag tone="warning">{COPY.waiting}</Tag>
                        {me.can.approve ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={
                              confirming.isLoading && confirming.originalArgs?.claimId === claim.id
                            }
                            onClick={() => void onConfirm(claim.id)}
                          >
                            {COPY.confirm}
                          </Button>
                        ) : (
                          <span className="ds-type-caption text-ds-muted">
                            {COPY.needsApprover}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="ds-type-caption text-ds-muted">
                        {claim.status === "confirmed"
                          ? COPY.confirmedBy(claim.confirmedBy)
                          : COPY.supportedBy(claim.supportedBy)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-ds-1 rounded-ds-control bg-ds-sunken p-ds-3">
              <span className="ds-type-label text-ds-ink">{COPY.cost(video.finalCost)}</span>
              <span className="ds-type-caption text-ds-muted">{COPY.costNote}</span>
            </div>

            {error && <InlineMessage tone="danger">{error}</InlineMessage>}

            {approved ? (
              <InlineMessage tone="success">{COPY.isApproved(video.currentVersion)}</InlineMessage>
            ) : me.can.approve ? (
              <>
                <div className="flex flex-wrap justify-between gap-ds-2">
                  <Button variant="secondary" disabled={dirty} onClick={() => setAskOpen(true)}>
                    {COPY.askForChanges}
                  </Button>
                  <Button
                    variant="primary"
                    loading={approving.isLoading}
                    disabled={dirty || !data.canApprove}
                    onClick={() => void onApprove()}
                  >
                    {COPY.approve}
                  </Button>
                </div>
                {dirty ? (
                  <p className="ds-type-caption text-ds-muted">{COPY.saveFirst}</p>
                ) : (
                  !data.canApprove && <p className="ds-type-caption text-ds-muted">{COPY.locked}</p>
                )}
              </>
            ) : (
              <p className="ds-type-caption text-ds-muted">{COPY.onlyApprover}</p>
            )}
          </>
        )}
      </div>

      <Dialog
        open={askOpen}
        onOpenChange={setAskOpen}
        title={COPY.askTitle}
        description={COPY.askBody}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAskOpen(false)}>
              {COPY.cancel}
            </Button>
            <Button
              variant="primary"
              loading={asking.isLoading}
              disabled={!note.trim()}
              onClick={() => void onAsk()}
            >
              {COPY.askSend}
            </Button>
          </>
        }
      >
        <Field label={COPY.askLabel}>
          <Textarea
            rows={4}
            maxLength={700}
            value={note}
            onChange={event => setNote(event.target.value)}
          />
        </Field>
      </Dialog>
    </Card>
  );
};

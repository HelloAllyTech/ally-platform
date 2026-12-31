import React, { useState } from "react";

import { Download, Mic } from "lucide-react";
import { toast } from "sonner";

import { Button, Card, InlineMessage, Progress, Tag } from "@ally-ui-mono/design-system";
import {
  storypotApi,
  useAddStorypotVoiceMutation,
  useMakeStorypotFinalVideoMutation,
  type StorypotMe,
  type StorypotVideo,
} from "@api";
import { store } from "@store";

import { PAGES_COPY } from "../copy";
import { apiMessage } from "./scenes";

const COPY = PAGES_COPY.video.final;

/**
 * The voice and the final video. Shows what the video costs before anyone asks for it, what
 * is happening while it is made, and the download once it exists. Only someone who may
 * approve can ask for the final video; anyone on the team can download it.
 */
export const FinalVideoCard: React.FC<{
  video: StorypotVideo;
  me: StorypotMe;
  /** Unsaved edits on screen: the voice and the video are made from what is saved. */
  dirty: boolean;
}> = ({ video, me, dirty }) => {
  const [addVoice, addingVoice] = useAddStorypotVoiceMutation();
  const [makeFinal, asking] = useMakeStorypotFinalVideoMutation();
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const final = video.final;
  const active = final?.status === "waiting" || final?.status === "working";
  // Approving starts the video. This button is only for starting it again: the approved
  // version has no video yet (it failed, or could not be started when it was approved).
  const canRetry =
    me.can.approve &&
    !active &&
    video.status === "approved" &&
    video.approvedVersion === video.currentVersion &&
    !video.lastMade?.isCurrent;

  const onVoice = async () => {
    setError(null);
    try {
      await addVoice(video.id).unwrap();
      toast.success(video.voice.mode === "sample" ? COPY.voiceAddedSample : COPY.voiceAdded);
    } catch (e) {
      setError(apiMessage(e, COPY.voiceFailed));
    }
  };

  const onMake = async () => {
    setError(null);
    try {
      await makeFinal({ id: video.id, baseVersion: video.currentVersion }).unwrap();
    } catch (e) {
      setError(apiMessage(e, COPY.askFailed));
    }
  };

  const onDownload = async () => {
    setError(null);
    setDownloading(true);
    const request = store.dispatch(
      storypotApi.endpoints.getStorypotFinalVideoUrl.initiate(video.id, { forceRefetch: true }),
    );
    try {
      const result = await request;
      if (typeof result.data !== "string") throw new Error("no file");
      const link = document.createElement("a");
      link.href = result.data;
      link.download = COPY.fileName(video.title, video.lastMade?.version ?? video.currentVersion);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(result.data as string), 60_000);
    } catch {
      setError(COPY.downloadFailed);
    } finally {
      request.unsubscribe();
      setDownloading(false);
    }
  };

  return (
    <Card>
      <div className="flex flex-col gap-ds-3" data-testid="storypot-final">
        <div className="flex flex-col gap-ds-1">
          <h2 className="ds-type-h4 text-ds-ink">{COPY.voiceTitle}</h2>
          <p className="ds-type-caption text-ds-muted">
            {video.voice.ready
              ? video.voice.mode === "sample"
                ? COPY.voiceReadySample
                : COPY.voiceReady
              : COPY.voiceMissing(video.voice.missingScenes)}
          </p>
        </div>
        {!video.voice.ready && me.can.editVideos && (
          <div>
            <Button
              variant="secondary"
              size="sm"
              icon={<Mic aria-hidden />}
              loading={addingVoice.isLoading}
              disabled={dirty}
              onClick={() => void onVoice()}
            >
              {COPY.addVoice}
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-ds-1 border-t border-ds-line pt-ds-3">
          <div className="flex flex-wrap items-center gap-ds-2">
            <h2 className="ds-type-h4 text-ds-ink">{COPY.title}</h2>
            {final?.status === "done" && final.isCurrent && <Tag tone="success">{COPY.ready}</Tag>}
            {video.lastMade?.sampleVoice && <Tag tone="warning">{COPY.sampleTag}</Tag>}
          </div>
          <p className="ds-type-caption text-ds-muted">{COPY.cost(video.finalCost)}</p>
        </div>

        {active && final && (
          <div className="flex flex-col gap-ds-1" role="status">
            <Progress
              value={final.status === "waiting" ? 0 : final.progress}
              label={final.status === "waiting" ? COPY.waiting : COPY.making}
            />
            <p className="ds-type-caption text-ds-muted">{COPY.makingNote}</p>
          </div>
        )}
        {final?.status === "failed" && <InlineMessage tone="danger">{COPY.failed}</InlineMessage>}
        {video.lastMade && !video.lastMade.isCurrent && !active && (
          <InlineMessage tone="info">{COPY.older(video.lastMade.version)}</InlineMessage>
        )}
        {error && <InlineMessage tone="danger">{error}</InlineMessage>}

        <div className="flex flex-wrap gap-ds-2">
          {video.lastMade && (
            <Button
              variant={video.lastMade.isCurrent ? "primary" : "secondary"}
              icon={<Download aria-hidden />}
              loading={downloading}
              onClick={() => void onDownload()}
            >
              {COPY.download}
            </Button>
          )}
          {canRetry && (
            <Button
              variant={video.lastMade ? "secondary" : "primary"}
              loading={asking.isLoading}
              disabled={dirty}
              onClick={() => void onMake()}
            >
              {final?.status === "failed" ? COPY.tryAgain : COPY.make}
            </Button>
          )}
        </div>
        {!video.lastMade && !active && !canRetry && (
          <p className="ds-type-caption text-ds-muted">{COPY.needsApproval}</p>
        )}
      </div>
    </Card>
  );
};

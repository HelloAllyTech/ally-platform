import React, { useEffect, useState } from "react";

import {
  Button,
  Card,
  ChatMessage,
  ChatThread,
  Field,
  InlineMessage,
  Textarea,
} from "@ally-ui-mono/design-system";
import {
  useChatStorypotVideoMutation,
  useSaveStorypotStoryboardMutation,
  useUndoStorypotVideoMutation,
  type StorypotChatAnswer,
  type StorypotMe,
  type StorypotVideo,
} from "@api";

import { PAGES_COPY } from "../copy";
import { apiMessage } from "./scenes";

const COPY = PAGES_COPY.video.chat;

interface Turn {
  id: number;
  role: "user" | "assistant";
  text: string;
  proposal?: StorypotChatAnswer["proposal"];
  /** What the person asked, kept with the proposal for the version's note. */
  asked?: string;
  state?: "open" | "applied" | "declined";
  /** The version an applied change made, so Undo is offered only while it is the newest. */
  madeVersion?: number;
}

/**
 * Changing a video by chat. The agent proposes; the person sees every change before and
 * after and says yes or no; a yes is saved by the same call the form's Save button makes,
 * and can be undone. The chat is this visit's only: it is not kept.
 */
export const ChatPanel: React.FC<{
  video: StorypotVideo;
  me: StorypotMe;
  /** Unsaved edits in the form: a proposal would be made from what is saved, not from them. */
  dirty: boolean;
}> = ({ video, me, dirty }) => {
  const [ask, asking] = useChatStorypotVideoMutation();
  const [save, saving] = useSaveStorypotStoryboardMutation();
  const [undo, undoing] = useUndoStorypotVideoMutation();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  // A chat belongs to one video.
  useEffect(() => {
    setTurns([]);
    setError(null);
  }, [video.id]);

  const add = (turn: Omit<Turn, "id">) =>
    setTurns(previous => [...previous, { ...turn, id: previous.length + 1 }]);
  const patch = (id: number, change: Partial<Turn>) =>
    setTurns(previous => previous.map(turn => (turn.id === id ? { ...turn, ...change } : turn)));

  const canEdit = me.can.editVideos;
  const approved = video.status === "approved";

  const onAsk = async () => {
    const text = message.trim();
    if (!text) return;
    setError(null);
    add({ role: "user", text });
    setMessage("");
    try {
      const answer = await ask({
        id: video.id,
        message: text,
        baseVersion: video.currentVersion,
      }).unwrap();
      add({
        role: "assistant",
        text: answer.reply,
        proposal: answer.proposal,
        asked: text,
        state: answer.proposal ? "open" : undefined,
      });
    } catch (e) {
      // What they typed goes back in the box.
      setMessage(text);
      setError(apiMessage(e, COPY.failed));
    }
  };

  const onApply = async (turn: Turn) => {
    if (!turn.proposal) return;
    setError(null);
    try {
      const saved = await save({
        id: video.id,
        storyboard: turn.proposal.storyboard,
        baseVersion: turn.proposal.baseVersion,
        note: COPY.note_(turn.asked ?? "").slice(0, 300),
        via: "chat",
      }).unwrap();
      patch(turn.id, { state: "applied", madeVersion: saved.currentVersion });
    } catch (e) {
      setError(apiMessage(e, COPY.applyFailed));
    }
  };

  const onUndo = async (turn: Turn) => {
    setError(null);
    try {
      await undo(video.id).unwrap();
      patch(turn.id, { madeVersion: undefined });
      add({ role: "assistant", text: COPY.undone });
    } catch (e) {
      setError(apiMessage(e, COPY.applyFailed));
    }
  };

  return (
    <Card>
      <div className="flex flex-col gap-ds-3" data-testid="storypot-chat">
        <div className="flex flex-col gap-ds-1">
          <h2 className="ds-type-h4 text-ds-ink">{COPY.title}</h2>
          <p className="ds-type-caption text-ds-muted">
            {me.sample.ai ? COPY.noteSample : COPY.note}
          </p>
        </div>

        {turns.length > 0 && (
          <ChatThread label={COPY.threadLabel}>
            {turns.map(turn => {
              const outdated =
                turn.state === "open" && turn.proposal?.baseVersion !== video.currentVersion;
              return (
                <ChatMessage key={turn.id} role={turn.role}>
                  <div className="flex flex-col gap-ds-2">
                    <span>{turn.text}</span>
                    {turn.proposal && (
                      <ul className="flex flex-col gap-ds-2">
                        {turn.proposal.lines.map(line => (
                          <li
                            key={`${line.where}-${line.what}`}
                            className="flex flex-col gap-ds-1 rounded-ds-control bg-ds-sunken p-ds-2"
                          >
                            <span className="ds-type-label text-ds-ink">
                              {line.where}: {line.what}
                            </span>
                            <span className="ds-type-caption text-ds-muted">
                              {COPY.before}:{" "}
                              <span className="text-ds-ink-2">{line.before ?? COPY.nothing}</span>
                            </span>
                            <span className="ds-type-caption text-ds-muted">
                              {COPY.after}:{" "}
                              <span className="text-ds-ink">{line.after ?? COPY.nothing}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {turn.state === "open" &&
                      (outdated ? (
                        <span className="ds-type-caption text-ds-muted">{COPY.outdated}</span>
                      ) : (
                        <>
                          {approved && (
                            <span className="ds-type-caption text-ds-muted">
                              {COPY.approvedWarning}
                            </span>
                          )}
                          <div className="flex flex-wrap gap-ds-2">
                            <Button
                              variant="primary"
                              size="sm"
                              loading={saving.isLoading}
                              disabled={dirty}
                              onClick={() => void onApply(turn)}
                            >
                              {COPY.apply}
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={saving.isLoading}
                              onClick={() => patch(turn.id, { state: "declined" })}
                            >
                              {COPY.decline}
                            </Button>
                          </div>
                        </>
                      ))}
                    {turn.state === "declined" && (
                      <span className="ds-type-caption text-ds-muted">{COPY.declined}</span>
                    )}
                    {turn.state === "applied" && (
                      <div className="flex flex-wrap items-center gap-ds-2">
                        <span className="ds-type-label text-ds-ink">{COPY.done}</span>
                        {turn.madeVersion === video.currentVersion && (
                          <Button
                            variant="link"
                            size="sm"
                            loading={undoing.isLoading}
                            disabled={dirty}
                            onClick={() => void onUndo(turn)}
                          >
                            {COPY.undo}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </ChatMessage>
              );
            })}
            {asking.isLoading && (
              <ChatMessage role="assistant" streaming>
                {COPY.asking}
              </ChatMessage>
            )}
          </ChatThread>
        )}

        {error && <InlineMessage tone="danger">{error}</InlineMessage>}

        {canEdit ? (
          <form
            className="flex flex-col gap-ds-2"
            noValidate
            onSubmit={event => {
              event.preventDefault();
              void onAsk();
            }}
          >
            <Field label={COPY.inputLabel} hint={dirty ? COPY.saveFirst : undefined}>
              <Textarea
                rows={2}
                maxLength={600}
                value={message}
                placeholder={COPY.placeholder}
                disabled={dirty}
                onChange={event => setMessage(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void onAsk();
                  }
                }}
              />
            </Field>
            <div>
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                loading={asking.isLoading}
                disabled={dirty || !message.trim()}
              >
                {COPY.send}
              </Button>
            </div>
          </form>
        ) : (
          <p className="ds-type-caption text-ds-muted">{COPY.readOnly}</p>
        )}
      </div>
    </Card>
  );
};

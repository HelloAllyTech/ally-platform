import React, { useEffect, useState } from "react";

import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";

import { Button, Dialog, Textarea } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import { useSendHubComposerMutation } from "@api/productHubFrontDoor";
import { type HubIdea, useDeleteHubIdeaMutation } from "@api/productHubIdeas";
import { collectBugReportContext } from "@pages/ProductHub/report-bug/bugReportContext";

import { homeCopy } from "../copy";
import { useStartIdea } from "./IdeaParts";
import { InterviewFlow } from "./InterviewFlow";

const c = homeCopy.fullOpportunity;

/**
 * Home's "Full Opportunity" (owner, 12-22): the interview opens at once in a panel beside Home,
 * not a page of its own. The Hub's AI speaks first with its opening question; the person's reply
 * creates the idea and starts its interview, which then carries on in the same panel (the idea's
 * own page is one link away). It goes to the product owner only once
 * who it affects, the pain or gain and why it matters are clear and its owner sends it. Nothing is saved until they reply.
 */
export const NewOpportunityPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const location = useLocation();
  const [text, setText] = useState("");
  const [idea, setIdea] = useState<HubIdea | null>(null);
  const [send, { isLoading }] = useSendHubComposerMutation();
  const { start, starting } = useStartIdea();
  const busy = isLoading || starting;
  const [deleteIdea] = useDeleteHubIdeaMutation();
  const [done, setDone] = useState(false);
  const [asking, setAsking] = useState(false);
  // Closing with words typed, or an interview begun and not finished, loses them: ask first.
  const inProgress = !done && (!!idea || !!text.trim());
  const tryClose = () => (inProgress ? setAsking(true) : onClose());
  const discard = async () => {
    // The started idea goes with it, so what the warning says is true.
    if (idea && !done)
      await deleteIdea(idea.id)
        .unwrap()
        .catch(() => undefined);
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !asking) tryClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const submit = async () => {
    const words = text.trim();
    if (!words || busy) return;
    try {
      const result = await send({
        words,
        source: "typed",
        kind: "opportunity",
        context: collectBugReportContext(location),
      }).unwrap();
      const made = result.capture?.idea;
      if (!made) {
        toast.error(c.failed);
        return;
      }
      if (made.state === "not_started") await start(made);
      setIdea(made);
      setText("");
    } catch (error) {
      toast.error(hubErrorMessage(error, c.failed));
    }
  };

  return createPortal(
    <aside
      role="dialog"
      aria-label={c.heading}
      data-testid="new-opportunity"
      className="fixed inset-y-0 right-0 z-40 flex w-[520px] max-w-full flex-col border-0 border-l border-solid border-border-light bg-background-secondary shadow-lg"
    >
      <header className="flex shrink-0 items-center gap-3 border-0 border-b border-solid border-border-light bg-white px-4 py-3">
        <h2 className="m-0 min-w-0 flex-1 text-base font-semibold text-typography-900">
          {c.heading}
        </h2>
        <Button variant="ghost" size="sm" onClick={tryClose} data-testid="new-opportunity-close">
          {c.close}
        </Button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-8 sm:px-10">
        {idea ? (
          <InterviewFlow idea={idea} onDone={() => setDone(true)} />
        ) : (
          <div
            data-testid="new-opportunity-opening"
            className="my-auto flex flex-col gap-6"
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
          >
            <div className="flex flex-col gap-3">
              <h3 className="m-0 text-2xl font-semibold leading-snug text-typography-900">
                <span aria-hidden className="mr-3 text-primary-500">
                  1 →
                </span>
                {c.label}
              </h3>
              <p className="m-0 text-sm text-typography-700">{c.explain}</p>
            </div>
            <Textarea
              id="new-opportunity-words"
              aria-label={c.label}
              placeholder={c.placeholder}
              rows={4}
              value={text}
              onChange={e => setText(e.target.value)}
            />
            <div className="flex items-center gap-3">
              <Button
                variant="primary"
                size="sm"
                disabled={!text.trim() || busy}
                onClick={() => void submit()}
                data-testid="new-opportunity-next"
              >
                {busy ? c.starting : c.flow.next}
              </Button>
              <span className="text-xs text-typography-700 max-md:hidden">{c.flow.enterHint}</span>
            </div>
          </div>
        )}
      </div>
      <Dialog
        open={asking}
        onOpenChange={o => {
          if (!o) setAsking(false);
        }}
        title={c.leave.title}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAsking(false)}>
              {c.leave.stay}
            </Button>
            <Button variant="danger" onClick={() => void discard()}>
              {c.leave.confirm}
            </Button>
          </>
        }
      >
        <p className="m-0 text-sm text-typography-700">{c.leave.body}</p>
      </Dialog>
    </aside>,
    document.body,
  );
};

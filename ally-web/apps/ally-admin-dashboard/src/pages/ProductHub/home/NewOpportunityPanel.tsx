import React, { useEffect, useState } from "react";

import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { useSendHubComposerMutation } from "@api/productHubFrontDoor";
import type { HubIdea } from "@api/productHubIdeas";
import { collectBugReportContext } from "@pages/Roadmap/components/bugReportContext";

import { homeCopy } from "../copy";
import { Button } from "../HubButton";
import { TextArea } from "../HubControls";
import { hubPath } from "../hubRoutes";
import { useStartIdea } from "./IdeaParts";
import { InterviewFlow } from "./InterviewFlow";

const c = homeCopy.fullOpportunity;

/**
 * Home's "Full Opportunity" (owner, 12-22): the interview opens at once in a panel beside Home,
 * not a page of its own. The Hub's AI speaks first with its opening question; the person's reply
 * creates the idea and starts its interview, which then carries on in the same panel (the idea's
 * own page is one link away). The Opportunity only comes once every needed piece has locked and the
 * owner accepts, so it cannot be submitted half-clear. Nothing is saved until they reply.
 */
export const NewOpportunityPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const location = useLocation();
  const [text, setText] = useState("");
  const [idea, setIdea] = useState<HubIdea | null>(null);
  const [send, { isLoading }] = useSendHubComposerMutation();
  const { start, starting } = useStartIdea();
  const busy = isLoading || starting;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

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
        {idea && (
          <Link to={hubPath.idea(idea.id)} className="text-sm text-typography-700 underline">
            {c.openPage}
          </Link>
        )}
        <Button kind="ghost" size="sm" onClick={onClose} data-testid="new-opportunity-close">
          {c.close}
        </Button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-8 sm:px-10">
        {idea ? (
          <InterviewFlow idea={idea} />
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
            <TextArea
              id="new-opportunity-words"
              labelText={c.label}
              hideLabel
              placeholder={c.placeholder}
              rows={4}
              value={text}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value)}
            />
            <div className="flex items-center gap-3">
              <Button
                kind="primary"
                disabled={!text.trim() || busy}
                onClick={() => void submit()}
                data-testid="new-opportunity-next"
              >
                {busy ? c.starting : c.flow.next}
              </Button>
              <span className="text-xs text-typography-700">{c.flow.enterHint}</span>
            </div>
          </div>
        )}
      </div>
    </aside>,
    document.body,
  );
};

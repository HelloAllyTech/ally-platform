import React, { useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { type HubAgentReply, useUndoHubActionMutation } from "@api/productHubFrontDoor";
import { ROUTES } from "@constants";

import { homeCopy as c } from "../copy";
import { captureCopy } from "./captureCopy";

/** Only Hub pages: a citation path is built by ally-be, but the link stays inside the Hub. */
const safePath = (path: string): string | null =>
  path.startsWith(`${ROUTES.PRODUCT_HUB}/`) && !path.includes("//") ? path : null;

const fallback = (status: HubAgentReply["status"]): string =>
  status === "budget_spent" ? c.agentBudget : status === "capped" ? c.agentCapped : c.agentNoAnswer;

/**
 * The Hub agent's reply on Home (chunk 10c): the answer, its sources as links, and for a request
 * what was done with Undo where it can be undone. A question also offers "Save as an idea".
 */
export const AgentReply: React.FC<{
  reply: HubAgentReply;
  onSaveAsIdea?: () => void;
  /** 12-18: the one box read it as a question; "Save as a note" keeps it as a note. */
  onSaveAsNote?: () => void;
  saving?: boolean;
}> = ({ reply, onSaveAsIdea, onSaveAsNote, saving }) => {
  const [undo, { isLoading: undoing }] = useUndoHubActionMutation();
  const [undoneIds, setUndoneIds] = useState<string[]>(
    reply.actions.filter(a => a.undone).map(a => a.id),
  );
  const text = reply.text || fallback(reply.status);
  const sources = reply.citations
    .map(cite => ({ ...cite, path: safePath(cite.path) }))
    .filter(cite => cite.path);

  const onUndo = async (id: string) => {
    try {
      await undo(id).unwrap();
      setUndoneIds(prev => [...prev, id]);
    } catch (error) {
      toast.error(hubErrorMessage(error, c.undoFailed));
    }
  };

  return (
    <div
      data-testid="hub-agent-reply"
      className="flex max-w-[85%] flex-col gap-3 border border-border-light bg-white px-4 py-3 text-md leading-normal text-typography-900"
    >
      <p className="m-0 whitespace-pre-wrap">{text}</p>

      {reply.actions.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {reply.actions.map(action => {
            const done = undoneIds.includes(action.id);
            return (
              <li key={action.id} className="flex items-center gap-3 text-sm">
                <span className={done ? "flex-1 line-through" : "flex-1"}>{action.summary}</span>
                {action.undoable &&
                  (done ? (
                    <span className="text-typography-700">{c.undone}</span>
                  ) : (
                    <button
                      type="button"
                      disabled={undoing}
                      onClick={() => void onUndo(action.id)}
                      className="border-0 bg-transparent p-0 text-primary-500 underline disabled:opacity-50"
                    >
                      {c.undo}
                    </button>
                  ))}
              </li>
            );
          })}
        </ul>
      )}

      {sources.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-typography-700">{c.sources}</span>
          <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm">
            {sources.map(cite => (
              <li key={`${cite.kind}:${cite.id}`}>
                <Link to={cite.path as string} className="text-primary-500">
                  {cite.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {onSaveAsIdea && (
        <button
          type="button"
          disabled={saving}
          onClick={onSaveAsIdea}
          className="self-start border-0 bg-transparent p-0 text-sm text-primary-500 underline disabled:opacity-50"
        >
          {c.saveAsIdea}
        </button>
      )}
      {onSaveAsNote && (
        <button
          type="button"
          disabled={saving}
          onClick={onSaveAsNote}
          className="self-start border-0 bg-transparent p-0 text-sm text-primary-500 underline disabled:opacity-50"
        >
          {captureCopy.auto.saveAsNote}
        </button>
      )}
    </div>
  );
};

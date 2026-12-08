import React, { useEffect, useId, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubIdea,
  type HubSimilar,
  useEditHubIdeaMutation,
  useGetHubIdeaOptionsQuery,
  useHubIdeaActionMutation,
  useLinkHubIdeaMutation,
  useUnlinkHubIdeaMutation,
} from "@api/productHubIdeas";

import { homeCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";

const chip =
  "inline-flex min-h-8 max-w-full items-center gap-1 border border-[#c6c6c6] bg-[#f4f4f4] px-2.5 text-[13px] text-typography-900";
const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";

/**
 * The parts of "what I understood" that the owner can change one at a time: the title, the type
 * and the area. Each saves on its own, so a wrong guess is fixed without redoing the rest
 * [FP-1708]. A title can't be saved empty [BL-0059].
 */
export const IdeaFacts: React.FC<{ idea: HubIdea; onChange?: (idea: HubIdea) => void }> = ({
  idea,
  onChange,
}) => {
  const [edit, { isLoading }] = useEditHubIdeaMutation();
  const { data: options } = useGetHubIdeaOptionsQuery();
  const [editing, setEditing] = useState<"title" | "area" | null>(null);
  const [draft, setDraft] = useState("");
  const typeId = useId();
  const areasId = useId();
  const fieldId = useId();

  const save = async (patch: { title?: string; typeId?: string | null; area?: string | null }) => {
    try {
      const next = await edit({ id: idea.id, ...patch }).unwrap();
      onChange?.(next);
      setEditing(null);
    } catch (error) {
      toast.error(hubErrorMessage(error, c.editFailed));
    }
  };

  const startEdit = (which: "title" | "area") => {
    setDraft(which === "title" ? idea.title : (idea.area ?? ""));
    setEditing(which);
  };

  const submitDraft = (event: React.FormEvent) => {
    event.preventDefault();
    if (editing === "title") {
      if (!draft.trim()) {
        toast.error(c.titleRequired);
        return;
      }
      void save({ title: draft.trim() });
    } else if (editing === "area") {
      void save({ area: draft.trim() ? draft.trim() : null });
    }
  };

  const types = options?.types ?? [];

  return (
    <div className="flex flex-col gap-3">
      {editing ? (
        <form onSubmit={submitDraft} className="flex flex-wrap items-end gap-2">
          <label
            htmlFor={fieldId}
            className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-typography-700"
          >
            {editing === "title" ? c.title : c.area}
            <input
              id={fieldId}
              autoFocus
              value={draft}
              list={editing === "area" ? areasId : undefined}
              placeholder={editing === "area" ? c.areaPlaceholder : undefined}
              maxLength={editing === "title" ? 120 : 80}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Escape") setEditing(null);
              }}
              className="min-h-10 min-w-0 border-0 border-b border-[#8d8d8d] bg-[#f4f4f4] px-3 text-sm text-typography-900 outline-none focus:border-primary-500"
            />
          </label>
          <datalist id={areasId}>
            {(options?.areas ?? []).map(area => (
              <option key={area} value={area} />
            ))}
          </datalist>
          <button
            type="submit"
            disabled={isLoading}
            className="min-h-10 border-0 bg-primary-500 px-4 text-sm text-white disabled:opacity-50"
          >
            {c.save}
          </button>
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="min-h-10 border-0 bg-transparent px-3 text-sm text-primary-500"
          >
            {c.cancel}
          </button>
        </form>
      ) : (
        <div className="flex min-w-0 items-start justify-between gap-3">
          <p
            className="m-0 min-w-0 text-[15px] font-semibold leading-snug text-typography-900"
            data-testid="idea-title"
          >
            {idea.title}
          </p>
          <button
            type="button"
            className={`${linkButton} shrink-0`}
            onClick={() => startEdit("title")}
            aria-label={`${c.edit} ${c.title.toLowerCase()}`}
          >
            {c.edit}
          </button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <label className={chip}>
          <span className="text-typography-700">{c.type}:</span>
          <select
            id={typeId}
            aria-label={c.type}
            value={idea.type?.id ?? ""}
            disabled={isLoading}
            onChange={event => void save({ typeId: event.target.value || null })}
            className="max-w-[16ch] cursor-pointer truncate border-0 bg-transparent text-[13px] text-typography-900 outline-none"
          >
            <option value="">{c.pickType}</option>
            {types.map(t => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={`${chip} cursor-pointer`}
          aria-label={`${c.edit} ${c.area.toLowerCase()}: ${idea.area ?? c.noArea}`}
          onClick={() => startEdit("area")}
        >
          <span className="text-typography-700">{c.area}:</span>
          <span className="truncate">{idea.area ?? c.noArea}</span>
          <span aria-hidden>✎</span>
        </button>
      </div>
    </div>
  );
};

/** Earlier ideas that look similar, each with "Link it as evidence" and "Not related". */
export const SimilarIdeas: React.FC<{ ideaId: string; similar: HubSimilar[] }> = ({
  ideaId,
  similar,
}) => {
  const [link, { isLoading: linking }] = useLinkHubIdeaMutation();
  const [unlink, { isLoading: unlinking }] = useUnlinkHubIdeaMutation();
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [linked, setLinked] = useState<Set<string>>(
    () => new Set(similar.filter(s => s.linked).map(s => s.id)),
  );
  useEffect(() => {
    setLinked(new Set(similar.filter(s => s.linked).map(s => s.id)));
  }, [similar]);

  const shown = similar.filter(s => !dismissed.has(s.id));
  if (!shown.length) return null;

  const toggle = async (s: HubSimilar) => {
    try {
      if (linked.has(s.id)) {
        await unlink({ id: ideaId, linkedId: s.id }).unwrap();
        setLinked(prev => new Set([...prev].filter(id => id !== s.id)));
      } else {
        await link({ id: ideaId, linkedId: s.id }).unwrap();
        setLinked(prev => new Set(prev).add(s.id));
      }
    } catch (error) {
      toast.error(hubErrorMessage(error, c.linkFailed));
    }
  };

  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="similar-ideas">
      {shown.map(s => {
        const who = s.mine ? c.similarYou : (s.ownerName ?? c.someone);
        const isLinked = linked.has(s.id);
        return (
          <li
            key={s.id}
            className="bg-[#edf5ff] px-3.5 py-3 text-sm leading-normal text-typography-900"
          >
            {c.similarLead(who, shortDate(s.createdAt) ?? "")} <em>“{s.title}”</em>
            <div className="mt-1.5 flex flex-wrap gap-4">
              <button
                type="button"
                className={linkButton}
                disabled={linking || unlinking}
                onClick={() => void toggle(s)}
              >
                {isLinked ? c.unlink : c.linkEvidence}
              </button>
              {isLinked ? (
                <span className="text-sm text-[#0e6027]">{c.linked}</span>
              ) : (
                <button
                  type="button"
                  className={`${linkButton} text-typography-700`}
                  onClick={() => setDismissed(prev => new Set(prev).add(s.id))}
                >
                  {c.notRelated}
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
};

/**
 * A Not started idea's one action: "Start the interview" (plan HP10: there are no notes; an idea
 * left alone stays Not started and asks nothing). On the capture card it reads "Start the interview
 * now", with "Save it for later", which only confirms: the words were saved when they were sent.
 * Starting only moves the idea to In interview until interviews arrive, and says so.
 */
export const IdeaActions: React.FC<{
  idea: HubIdea;
  onChange?: (idea: HubIdea) => void;
  showLead?: boolean;
  /** The capture card's wording, with "Save it for later". */
  justCaptured?: boolean;
}> = ({ idea, onChange, showLead = true, justCaptured = false }) => {
  const [act, { isLoading }] = useHubIdeaActionMutation();
  const [savedForLater, setSavedForLater] = useState(false);
  const start = async () => {
    try {
      onChange?.(await act({ id: idea.id, action: "start-interview" }).unwrap());
    } catch (error) {
      toast.error(hubErrorMessage(error, c.actionFailed));
    }
  };

  if (idea.state === "in_interview") {
    return (
      <div className="border-t border-border-light pt-3.5">
        <p role="status" className="m-0 bg-[#defbe6] px-3.5 py-3 text-sm text-[#0e6027]">
          {c.interviewsSoon}
        </p>
      </div>
    );
  }
  if (idea.state !== "not_started") return null;
  if (savedForLater) {
    return (
      <div className="border-t border-border-light pt-3.5">
        <p role="status" className="m-0 text-sm text-typography-700">
          {c.savedForLater}
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2.5 border-t border-border-light pt-3.5">
      {showLead && <p className="m-0 text-sm text-typography-700">{c.interviewLead}</p>}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button
          type="button"
          disabled={isLoading}
          onClick={() => void start()}
          className="min-h-11 border-0 bg-primary-500 px-5 text-sm text-white hover:bg-primary-600 disabled:opacity-50"
        >
          {justCaptured ? c.startInterviewNow : c.startInterview}
        </button>
        {justCaptured && (
          <button
            type="button"
            disabled={isLoading}
            onClick={() => setSavedForLater(true)}
            className="min-h-11 border border-primary-500 bg-white px-5 text-sm text-primary-500 hover:bg-primary-50 disabled:opacity-50"
          >
            {c.saveForLater}
          </button>
        )}
      </div>
    </div>
  );
};

const stateTone: Record<string, string> = {
  not_started: "bg-[#f4f4f4] text-[#525252]",
  in_interview: "bg-[#edf5ff] text-[#0043ce]",
  opportunity: "bg-[#e8daff] text-[#6929c4]",
  closed: "border border-[#c6c6c6] bg-white text-[#6f6f6f]",
};

/** An idea's state (Not started, In interview, Opportunity, Closed) on My ideas and its page. */
export const IdeaStatusChip: React.FC<{ idea: Pick<HubIdea, "state"> }> = ({ idea }) => (
  <span
    data-testid="idea-state-chip"
    className={`whitespace-nowrap px-2 py-0.5 text-xs ${stateTone[idea.state] ?? stateTone.not_started}`}
  >
    {c.state[idea.state] ?? idea.state}
  </span>
);

export const IdeaLink: React.FC<{
  idea: HubIdea;
  children: React.ReactNode;
  className?: string;
}> = ({ idea, children, className }) => (
  <Link to={hubPath.idea(idea.id)} className={className} aria-label={c.openIdea(idea.title)}>
    {children}
  </Link>
);

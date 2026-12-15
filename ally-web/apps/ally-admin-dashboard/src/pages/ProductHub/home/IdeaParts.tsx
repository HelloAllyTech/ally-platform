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

import { homeCopy as c, oldRoadmapCopy, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";

const chip =
  "inline-flex min-h-8 max-w-full items-center gap-1 border border-border-medium bg-background-secondary px-2.5 text-sm text-typography-900";
const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";

/**
 * The parts of "what I understood" that the owner can change one at a time: the title, the type
 * and the area. Each saves on its own, so a wrong guess is fixed without redoing the rest
 * [FP-1708]. A title can't be saved empty [BL-0059].
 */
export const IdeaFacts: React.FC<{
  idea: HubIdea;
  onChange?: (idea: HubIdea) => void;
  /** 12-14: off where the title already reads just above (a new idea's reply asking for a type). */
  showTitle?: boolean;
}> = ({ idea, onChange, showTitle = true }) => {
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
              className="min-h-10 min-w-0 border-0 border-b border-border-dark bg-background-secondary px-3 text-sm text-typography-900 outline-none focus:border-primary-500"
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
        showTitle && (
          <div className="flex min-w-0 items-start justify-between gap-3">
            <p
              className="m-0 min-w-0 break-words text-md font-semibold leading-snug text-typography-900"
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
        )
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
            className="max-w-[16ch] cursor-pointer truncate border-0 bg-transparent text-sm text-typography-900 outline-none"
            title={idea.type?.name ?? c.pickType}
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
          <span className="truncate" title={idea.area ?? c.noArea}>
            {idea.area ?? c.noArea}
          </span>
          <span aria-hidden>✎</span>
        </button>
        {idea.fromOldRoadmap && (
          <span className={`${chip} text-typography-700`} data-testid="idea-from-old-roadmap">
            {oldRoadmapCopy.fromOld(idea.fromOldRoadmap.code)}
          </span>
        )}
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
          <li key={s.id} className="text-sm leading-normal text-typography-900">
            {c.similarSame(who, shortDate(s.createdAt) ?? "")} <em>“{s.title}”</em>{" "}
            {isLinked ? (
              <>
                <span className="text-success-600">{c.linkedUndo}</span>{" "}
                <button
                  type="button"
                  className={linkButton}
                  disabled={linking || unlinking}
                  onClick={() => void toggle(s)}
                >
                  {c.undo}
                </button>
              </>
            ) : (
              <span className="ms-1 inline-flex flex-wrap gap-3">
                <button
                  type="button"
                  className={linkButton}
                  disabled={linking || unlinking}
                  onClick={() => void toggle(s)}
                >
                  {c.linkEvidence}
                </button>
                <button
                  type="button"
                  className={`${linkButton} text-typography-700`}
                  onClick={() => setDismissed(prev => new Set(prev).add(s.id))}
                >
                  {c.notRelated}
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
};

/**
 * Starting an idea's interview: research first, then the one question it can't look up (chunk 06).
 * A new capture starts by itself (the canvas has no Start button: answering is the interview); this
 * is for ideas left Not started, such as imported ones (HP9), which ask nothing until started.
 * The same call also pins the pieces and retries a start that waited on a type.
 */
export const useStartIdea = () => {
  const [act, { isLoading }] = useHubIdeaActionMutation();
  const start = async (idea: Pick<HubIdea, "id">): Promise<HubIdea | null> => {
    try {
      return await act({ id: idea.id, action: "start-interview" }).unwrap();
    } catch (error) {
      toast.error(hubErrorMessage(error, c.actionFailed));
      return null;
    }
  };
  return { start, starting: isLoading };
};

const stateTone: Record<string, string> = {
  not_started: "bg-background-secondary text-typography-700",
  in_interview: "bg-primary-50 text-primary-600",
  opportunity: "bg-success-50 text-success-600",
  closed: "bg-background-secondary text-typography-500",
};

/** An idea's state (Not started, In interview, Opportunity, Closed) on My ideas and its page. */
export const IdeaStatusChip: React.FC<{ idea: Pick<HubIdea, "state">; code?: string }> = ({
  idea,
  code,
}) => (
  <span
    data-testid="idea-state-chip"
    className={`whitespace-nowrap px-1.5 py-px text-xs ${stateTone[idea.state] ?? stateTone.not_started}`}
  >
    {c.state[idea.state] ?? idea.state}
    {code && ` · ${code}`}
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

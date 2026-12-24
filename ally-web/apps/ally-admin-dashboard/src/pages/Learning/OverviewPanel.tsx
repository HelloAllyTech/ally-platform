import React, { useMemo } from "react";

import { Link, useNavigate } from "react-router-dom";

import { ClickableTile } from "@ally-ui-mono/ui-shared";
import { useGetCourseCopilotSessionsQuery } from "@api";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { SIDEBAR_ITEMS } from "@constants";
import { useUser } from "@hooks";

import { LEARNING_COPY as COPY } from "./copy";
import { learningPath, sectionsFor, type SectionId } from "./sections";

const O = COPY.overview;

type Tone = "red" | "green" | "warm-gray";

interface Attention {
  id: string;
  tone: Tone;
  status: string;
  headline: string;
  hint: string;
  to: string;
}

/**
 * The first screen: what needs you, read live from Course Copilot, and a shortcut for every common
 * job. A card or shortcut appears only when you can open the place it leads to.
 */
export const OverviewPanel: React.FC = () => {
  const navigate = useNavigate();
  const { filteredNavigationItems } = useUser();
  const visible = useMemo(
    () => new Set(filteredNavigationItems.map(item => item.id)),
    [filteredNavigationItems],
  );
  const canCopilot = visible.has(SIDEBAR_ITEMS.COURSE_COPILOT);
  const sessions = useGetCourseCopilotSessionsQuery(undefined, { skip: !canCopilot });

  const cards = useMemo<Attention[]>(() => {
    const rows = Array.isArray(sessions.data) ? sessions.data : [];
    if (!canCopilot || !sessions.data) return [];
    const copilot = learningPath("courses", "copilot");
    const waiting = rows.filter(s => s.status === "AWAITING_BLUEPRINT").length;
    const failed = rows.filter(s => s.status === "BUILD_FAILED").length;
    const unpublished = rows.filter(
      s => s.status === "EDITING" && s.trackStatus !== "ACTIVE",
    ).length;
    return [
      {
        id: "blueprints",
        tone: waiting ? "warm-gray" : "green",
        status: waiting ? "Waiting" : O.allClear,
        headline: waiting ? O.blueprints.some(waiting) : O.blueprints.none,
        hint: O.blueprints.hint,
        to: copilot,
      },
      {
        id: "failed",
        tone: failed ? "red" : "green",
        status: failed ? "Act now" : O.allClear,
        headline: failed ? O.failed.some(failed) : O.failed.none,
        hint: O.failed.hint,
        to: copilot,
      },
      {
        id: "drafts",
        tone: unpublished ? "warm-gray" : "green",
        status: unpublished ? "Review" : O.allClear,
        headline: unpublished ? O.drafts.some(unpublished) : O.drafts.none,
        hint: O.drafts.hint,
        to: copilot,
      },
    ];
  }, [canCopilot, sessions.data]);

  // A shortcut shows only when its section and view are open to this person.
  const open = useMemo(() => {
    const out = new Set<string>();
    for (const s of sectionsFor(visible)) for (const v of s.views) out.add(`${s.id}/${v.id}`);
    for (const s of sectionsFor(visible)) out.add(`${s.id}/`);
    return out;
  }, [visible]);
  const tasks = COPY.tasks.filter(t => open.has(`${t.section}/${t.view ?? ""}`));

  return (
    <div className="flex flex-col gap-8" data-testid="learning-overview">
      {canCopilot && (
        <section aria-labelledby="learning-ov-attn">
          <h2 id="learning-ov-attn" className="m-0 text-xl font-normal">
            {O.attentionTitle}
          </h2>
          <p className="mb-4 mt-1 ds-type-body-compact text-[color:var(--cds-text-secondary,#525252)]">
            {O.attentionHint}
          </p>
          {sessions.isLoading ? (
            <SkeletonText paragraph lineCount={3} />
          ) : (
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(240px,1fr))]">
              {cards.map(card => (
                <ClickableTile
                  key={card.id}
                  href={card.to}
                  className="!flex min-h-[168px] flex-col items-start gap-2"
                  data-testid={`learning-card-${card.id}`}
                  onClick={(e: React.SyntheticEvent) => {
                    // The tile renders an anchor; keep a plain click inside the app, but leave
                    // new-tab clicks (cmd, ctrl, shift, middle) to the browser.
                    const m = e as React.MouseEvent;
                    if (m.metaKey || m.ctrlKey || m.shiftKey || m.button > 0) return;
                    e.preventDefault();
                    navigate(card.to);
                  }}
                >
                  <Tag type={card.tone} size="sm">
                    {card.status}
                  </Tag>
                  <p className="m-0 mt-1 text-base">{card.headline}</p>
                  <p className="m-0 text-xs text-[color:var(--cds-text-secondary,#525252)]">
                    {card.hint}
                  </p>
                  <span className="mt-auto ds-type-body-compact text-[color:var(--cds-link-primary,#0f62fe)]">
                    {O.open} →
                  </span>
                </ClickableTile>
              ))}
            </div>
          )}
        </section>
      )}

      {tasks.length > 0 && (
        <section aria-labelledby="learning-ov-tasks">
          <h2 id="learning-ov-tasks" className="m-0 text-xl font-normal">
            {O.tasksTitle}
          </h2>
          <p className="mb-4 mt-1 ds-type-body-compact text-[color:var(--cds-text-secondary,#525252)]">
            {O.tasksHint}
          </p>
          <ul className="m-0 grid list-none gap-px border border-[color:var(--cds-border-subtle,#e0e0e0)] bg-[var(--cds-border-subtle,#e0e0e0)] p-0 [grid-template-columns:repeat(auto-fill,minmax(320px,1fr))]">
            {tasks.map(t => (
              <li key={t.id}>
                <Link
                  to={learningPath(t.section as SectionId, t.view)}
                  data-testid={`learning-task-${t.id}`}
                  className="flex items-center justify-between gap-3 bg-[var(--cds-layer,#fff)] px-4 py-3.5 text-sm text-[color:var(--cds-text-primary,#161616)] no-underline hover:bg-[var(--cds-layer-hover,#e8e8e8)]"
                >
                  {t.label}
                  <span aria-hidden>→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

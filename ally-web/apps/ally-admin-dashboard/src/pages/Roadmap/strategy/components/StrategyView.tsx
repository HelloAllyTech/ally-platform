import React, { useEffect, useMemo, useRef, useState } from "react";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  useGetStrategyAgentDocumentQuery,
  useGetStrategyAgentVersionsQuery,
  useMarkStrategyDocumentSeenMutation,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { sharedMarkdownComponents } from "@components/markdown";
import type { StrategyChangeNote, StrategyIssueSeverity, StrategyOpenIssue } from "@types";

import { InfoTip } from "../../../../components/ally-guide/InfoTip";
import { copy } from "../copy";
import { changesSince, shortDate } from "../format";
import { EvidenceDialog } from "./Evidence";
import { ScoreTrend } from "./ScoreTrend";
import { SectionBlock } from "./SectionBlock";
import { VersionHistory } from "./VersionHistory";

const d = copy.document;

const SEVERITY_TAG: Record<StrategyIssueSeverity, "red" | "warm-gray" | "gray"> = {
  high: "red",
  medium: "warm-gray",
  low: "gray",
};
const SEVERITY_ORDER: Record<StrategyIssueSeverity, number> = { high: 0, medium: 1, low: 2 };

const OpenIssues: React.FC<{ issues: StrategyOpenIssue[]; sectionOf: Map<string, string> }> = ({
  issues,
  sectionOf,
}) => {
  const sorted = [...issues].sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 3) - (SEVERITY_ORDER[b.severity] ?? 3),
  );
  return (
    <section
      aria-labelledby="strategy-open-issues"
      className="flex flex-col gap-2 rounded-md border border-border-light bg-white p-4"
    >
      <div className="flex items-center gap-1">
        <h3 id="strategy-open-issues" className="m-0 text-base font-semibold text-typography-900">
          {d.openIssues}
        </h3>
        <InfoTip label={d.openIssuesTip} ariaLabel={`About ${d.openIssues.toLowerCase()}`} />
      </div>
      {sorted.length === 0 ? (
        <p className="m-0 text-sm text-typography-600">{d.noIssues}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {sorted.map(issue => {
            const sections = [
              ...new Set(issue.elementIds.map(id => sectionOf.get(id)).filter(Boolean)),
            ];
            return (
              <li key={issue.id} className="flex flex-col gap-1 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Tag type={SEVERITY_TAG[issue.severity] ?? "gray"} size="sm">
                    {d.severity[issue.severity] ?? issue.severity}
                  </Tag>
                  <span className="font-medium text-typography-900">{issue.criterion}</span>
                </div>
                <p className="m-0 text-typography-800">{issue.summary}</p>
                {sections.length > 0 && (
                  <p className="m-0 text-xs text-typography-600">{sections.join(" · ")}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

/**
 * The strategy document (spec §12), for anyone with Roadmap access: each section with the status,
 * confidence and sources of its statements, the critic's score and its trend, open issues and the
 * version history with diffs. The owner also sees what changed since they last looked (and opening
 * the view records the version as seen), and can edit, add statements and comment.
 */
export const StrategyView: React.FC<{ isOwner: boolean }> = ({ isOwner }) => {
  const { data, isLoading, isError, refetch } = useGetStrategyAgentDocumentQuery();
  const doc = data?.document ?? null;
  const { data: versions } = useGetStrategyAgentVersionsQuery(undefined, { skip: !doc });
  const [markSeen] = useMarkStrategyDocumentSeenMutation();
  const [evidenceId, setEvidenceId] = useState<string | null>(null);

  // What the owner had seen when this visit began: marks stay up while they read, even after the
  // view records the latest version as seen.
  const [baseline, setBaseline] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (data && baseline === undefined) setBaseline(data.ownerSeenVersion);
  }, [data, baseline]);

  const recorded = useRef<number | null>(null);
  useEffect(() => {
    const version = doc?.version;
    if (!isOwner || version === undefined || !data) return;
    if (data.ownerSeenVersion === version || recorded.current === version) return;
    recorded.current = version;
    void markSeen({ version });
  }, [isOwner, data, doc?.version, markSeen]);

  const changes = useMemo(
    () => changesSince(isOwner ? (baseline ?? null) : null, doc, versions),
    [isOwner, baseline, doc, versions],
  );
  const changesBySection = useMemo(() => {
    const map = new Map<string, StrategyChangeNote[]>();
    for (const note of changes.notes) {
      map.set(note.sectionKey, [...(map.get(note.sectionKey) ?? []), note]);
    }
    return map;
  }, [changes]);
  const sections = useMemo(
    () => [...(doc?.sections ?? [])].sort((a, b) => a.position - b.position),
    [doc],
  );
  const sectionTitles = useMemo(() => new Map(sections.map(s => [s.key, s.title])), [sections]);
  const sectionOfElement = useMemo(
    () => new Map(sections.flatMap(s => (s.elements ?? []).map(el => [el.id, s.title] as const))),
    [sections],
  );

  if (isLoading) {
    return (
      <div aria-busy="true" aria-label={copy.loading}>
        <SkeletonText heading width="40%" />
        <SkeletonText paragraph lineCount={8} />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="flex flex-col items-start gap-3" role="alert">
        <p className="m-0 text-sm text-typography-900">{d.loadFailed}</p>
        <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
          {d.retry}
        </Button>
      </div>
    );
  }
  if (!doc) {
    return (
      <div className="rounded-md border border-border-light bg-neutral-50 p-6">
        <p className="m-0 text-sm text-typography-800">{isOwner ? d.emptyOwner : d.empty}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1 text-sm text-typography-700">
            {d.score}
            <InfoTip label={d.scoreTip} ariaLabel={`About the ${d.score.toLowerCase()}`} />
          </div>
          <p className="m-0 text-3xl font-semibold text-typography-900">
            {doc.score === null ? (
              <span className="text-base font-normal text-typography-600">{d.noScore}</span>
            ) : (
              d.scoreOf(doc.score)
            )}
          </p>
          <p className="m-0 text-xs text-typography-600">
            {d.version(doc.version, shortDate(doc.createdAt))}
          </p>
        </div>
        <ScoreTrend trend={data.scoreTrend} />
      </div>

      {!isOwner && <p className="m-0 text-sm text-typography-600">{d.readOnly}</p>}
      {changes.keys.size > 0 && (
        <p
          role="status"
          className="m-0 rounded border border-primary-200 bg-primary-50 px-3 py-2 text-sm text-typography-900"
        >
          {d.changedBanner(changes.keys.size)}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-3">
          {sections.length > 0 ? (
            sections.map(section => (
              <SectionBlock
                key={section.key}
                section={section}
                isOwner={isOwner}
                changes={changesBySection.get(section.key) ?? []}
                onOpenEvidence={setEvidenceId}
              />
            ))
          ) : (
            <div className="rounded-md border border-border-light bg-white p-4">
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={sharedMarkdownComponents}>
                {doc.markdown}
              </ReactMarkdown>
            </div>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-3">
          <OpenIssues issues={data.openIssues} sectionOf={sectionOfElement} />
        </aside>
      </div>

      <VersionHistory versions={versions ?? []} sectionTitles={sectionTitles} />
      <EvidenceDialog id={evidenceId} onClose={() => setEvidenceId(null)} />
    </div>
  );
};

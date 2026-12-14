import React, { useEffect, useMemo, useState } from "react";

import { useGetCompetenciesQuery, useGetCompetencyBehavioursQuery } from "@api";
import { en } from "@constants";
import type { Competency } from "@types";

/** The competency card's fixed options (ally-be BROWSE_COMPETENCY_VALUE / CREATE_COMPETENCY_VALUE). */
export const BROWSE_COMPETENCY_VALUE = "browse";
export const CREATE_COMPETENCY_VALUE = "create";

export interface PickedCompetency {
  id: string;
  name: string;
}

interface CompetencyLibraryPickerProps {
  /** Every competency ticked, in the order the trainer ticked them. */
  onPick: (competencies: PickedCompetency[]) => void;
  onClose: () => void;
  /** How many more the roleplay can take (5 in all, less the ones already ticked on the card). */
  maxPicks?: number;
}

/** A roleplay is scored on at most five competencies (ally-be MAX_COMPETENCIES). */
export const MAX_ROLEPLAY_COMPETENCIES = 5;

/** One competency's helpful and unhelpful behaviours, loaded when the trainer opens it. */
const Behaviours: React.FC<{ id: string }> = ({ id }) => {
  const strings = en.roleplayInterview.competencies;
  const { data, isFetching } = useGetCompetencyBehavioursQuery(id);
  if (isFetching && !data) {
    return <p className="text-xs text-typography-600">{strings.behavioursLoading}</p>;
  }
  const helpful = data?.helpful ?? [];
  const unhelpful = data?.unhelpful ?? [];
  if (!helpful.length && !unhelpful.length) {
    return <p className="text-xs text-typography-600">{strings.noBehaviours}</p>;
  }
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
      {helpful.length > 0 && (
        <>
          <dt className="text-typography-500">{strings.helpful}</dt>
          <dd className="text-typography-800">{helpful.map(b => b.name).join(", ")}</dd>
        </>
      )}
      {unhelpful.length > 0 && (
        <>
          <dt className="text-typography-500">{strings.unhelpful}</dt>
          <dd className="text-typography-800">{unhelpful.map(b => b.name).join(", ")}</dd>
        </>
      )}
    </dl>
  );
};

/**
 * "Browse the competency library" on the roleplay agent's competency card: every competency the
 * trainer can use (the shared ones and their own), grouped by cluster, each with its behaviours.
 */
export const CompetencyLibraryPicker: React.FC<CompetencyLibraryPickerProps> = ({
  onPick,
  onClose,
  maxPicks = MAX_ROLEPLAY_COMPETENCIES,
}) => {
  const strings = en.roleplayInterview.competencies;
  const limit = Math.max(1, maxPicks);
  const [picked, setPicked] = useState<PickedCompetency[]>([]);
  const isPicked = (id: string) => picked.some(p => p.id === id);
  const toggle = (competency: PickedCompetency) =>
    setPicked(previous =>
      previous.some(p => p.id === competency.id)
        ? previous.filter(p => p.id !== competency.id)
        : previous.length >= limit
          ? previous
          : [...previous, competency],
    );
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(draft.trim()), 300);
    return () => clearTimeout(timer);
  }, [draft]);
  const { data, isFetching, isError } = useGetCompetenciesQuery({
    includeOwnCustom: true,
    ...(search ? { name: search } : {}),
  });

  // Grouped by cluster; a competency in several clusters is listed under each.
  const groups = useMemo(() => {
    const byCluster = new Map<string, Competency[]>();
    for (const competency of data?.data ?? []) {
      const clusters = competency.clusters?.length
        ? competency.clusters.map(c => c.name)
        : [strings.noCluster];
      for (const cluster of clusters) {
        byCluster.set(cluster, [...(byCluster.get(cluster) ?? []), competency]);
      }
    }
    return [...byCluster.entries()].sort(([a], [b]) =>
      a === strings.noCluster ? 1 : b === strings.noCluster ? -1 : a.localeCompare(b),
    );
  }, [data, strings.noCluster]);

  return (
    <section
      className="flex flex-col gap-3 rounded-md border border-primary-200 bg-white p-4 text-sm"
      data-testid="competency-library-picker"
      aria-label={strings.title}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-medium text-typography-900">{strings.title}</h3>
          <p className="text-xs text-typography-600">{strings.help}</p>
        </div>
        <button type="button" onClick={onClose} className="text-primary-700 hover:underline">
          {strings.close}
        </button>
      </div>
      <input
        type="search"
        value={draft}
        onChange={event => setDraft(event.target.value)}
        placeholder={strings.search}
        aria-label={strings.search}
        className="w-full rounded border border-border-light px-3 py-2"
        autoFocus
      />
      {isError ? (
        <p className="text-support-error">{strings.failed}</p>
      ) : isFetching && !groups.length ? (
        <p className="text-typography-600">{strings.loading}</p>
      ) : !groups.length ? (
        <p className="text-typography-600">{strings.empty}</p>
      ) : (
        <div className="flex max-h-96 flex-col gap-3 overflow-y-auto">
          {groups.map(([cluster, competencies]) => (
            <div key={cluster}>
              <h4 className="text-xs uppercase tracking-wide text-typography-500">{cluster}</h4>
              <ul className="flex flex-col divide-y divide-border-light">
                {competencies.map(competency => {
                  const key = `${cluster}:${competency.id}`;
                  return (
                    <li key={key} className="flex flex-col gap-1 py-2">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-medium text-typography-900">
                          {competency.name}
                          {competency.isCustom && (
                            <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-xs font-normal text-typography-600">
                              {strings.yours}
                            </span>
                          )}
                        </p>
                        <span className="flex shrink-0 items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setOpen(open === key ? null : key)}
                            aria-expanded={open === key}
                            className="text-primary-700 hover:underline"
                          >
                            {open === key ? strings.hideBehaviours : strings.showBehaviours}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggle({ id: competency.id, name: competency.name })}
                            aria-pressed={isPicked(competency.id)}
                            disabled={!isPicked(competency.id) && picked.length >= limit}
                            title={
                              !isPicked(competency.id) && picked.length >= limit
                                ? strings.limitReached(limit)
                                : undefined
                            }
                            className={
                              isPicked(competency.id)
                                ? "rounded border border-primary bg-primary-50 px-3 py-1.5 text-primary-700"
                                : "rounded bg-primary px-3 py-1.5 text-white disabled:cursor-not-allowed disabled:opacity-50"
                            }
                          >
                            {isPicked(competency.id) ? strings.picked : strings.pick}
                          </button>
                        </span>
                      </div>
                      {open === key && <Behaviours id={competency.id} />}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-border-light pt-3">
        <p className="text-xs text-typography-600" aria-live="polite">
          {picked.length ? strings.pickedSummary(picked.length, limit) : strings.pickHint(limit)}
        </p>
        <button
          type="button"
          onClick={() => onPick(picked)}
          disabled={!picked.length}
          className="rounded bg-primary px-3 py-1.5 text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {strings.useSelected(picked.length)}
        </button>
      </div>
    </section>
  );
};

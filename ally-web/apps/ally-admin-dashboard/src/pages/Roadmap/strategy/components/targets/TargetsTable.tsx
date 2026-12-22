import React, { useEffect, useState } from "react";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import { useGetStrategyTargetsQuery } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Checkbox, Select, Tag, TextInput } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import type { StrategyTargetOrg, StrategyTargetsQuery } from "@types";

import { InfoTip } from "../../../../../components/ally-guide/InfoTip";
import { copy } from "../../copy";
import { pageRange } from "../../targets";

const t = copy.targets;

export const TARGETS_PAGE_SIZE = 50;

/** Typing in the name search waits this long before it asks the server. */
const SEARCH_DEBOUNCE_MS = 300;

const isWebLink = (url: string | null | undefined): url is string =>
  Boolean(url && /^https?:\/\//i.test(url));

/** A bare domain from the CSV ("example.org") still opens as a link. */
const hrefOf = (website: string | null): string | null => {
  if (!website) return null;
  if (isWebLink(website)) return website;
  return /^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(website) ? `https://${website}` : null;
};

const FitCell: React.FC<{ org: StrategyTargetOrg }> = ({ org }) => {
  if (org.fitScore !== null && org.fitScore !== undefined) return <>{t.fitScore(org.fitScore)}</>;
  if (org.researchStatus === "not_found") return <>{t.notFoundOnWeb}</>;
  if (org.researchStatus === "failed") return <>{t.researchError}</>;
  return <span className="text-typography-600">{t.notResearched}</span>;
};

const Row: React.FC<{ org: StrategyTargetOrg; showContacts: boolean; columns: number }> = ({
  org,
  showContacts,
  columns,
}) => {
  const [open, setOpen] = useState(false);
  const href = hrefOf(org.website);
  const sources = (org.fitSources ?? []).filter(s => isWebLink(s.url));
  return (
    <>
      <tr className="border-t border-neutral-200 align-top">
        <td className="py-2 pr-3">
          <div className="flex flex-col gap-0.5">
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t.website(org.name)}
                className="font-medium text-primary-700 hover:underline"
              >
                {org.name}
              </a>
            ) : (
              <span className="font-medium text-typography-900">{org.name}</span>
            )}
            {org.inFocus && (
              <span>
                <Tag type="blue" size="sm">
                  {t.inFocusTag}
                </Tag>
              </span>
            )}
          </div>
        </td>
        <td className="py-2 pr-3 text-typography-800">{org.country ?? ""}</td>
        <td className="py-2 pr-3 text-typography-800">
          {org.orgType ? (t.orgType[org.orgType] ?? org.orgType) : ""}
        </td>
        <td className="py-2 pr-3 text-typography-800">
          {org.region ? (t.region[org.region] ?? org.region) : ""}
        </td>
        <td className="whitespace-nowrap py-2 pr-3 text-typography-900">
          <FitCell org={org} />
        </td>
        {showContacts && (
          <td className="py-2 pr-3 text-typography-800">{org.knownContact ? t.contactYes : ""}</td>
        )}
        <td className="py-2 text-right">
          <Button
            kind="ghost"
            size="sm"
            aria-expanded={open}
            aria-label={open ? t.hideDetailsLabel(org.name) : t.detailsLabel(org.name)}
            onClick={() => setOpen(o => !o)}
          >
            {open ? t.hideDetails : t.details}
          </Button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={columns} className="pb-3 pr-3">
            <div className="flex flex-col gap-2 rounded bg-neutral-50 p-3 text-sm">
              {org.fitNote || org.sortNote ? (
                <>
                  {org.fitNote && <p className="m-0 text-typography-900">{org.fitNote}</p>}
                  {org.sortNote && <p className="m-0 text-typography-700">{org.sortNote}</p>}
                </>
              ) : (
                <p className="m-0 text-typography-600">{t.noNote}</p>
              )}
              {sources.length > 0 && (
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-typography-700">{t.sources}</span>
                  <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5">
                    {sources.map(source => (
                      <li key={source.url}>
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary-700 hover:underline"
                        >
                          {source.title || source.url}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
};

type Filters = Omit<StrategyTargetsQuery, "page" | "pageSize" | "q">;

/**
 * The list itself (api.md `GET /targets`): filters, name search, sort and pages of 50. A name links
 * to the organisation's website; "Why" opens the fit note and its sources. The Known contact
 * column is there only for someone who can see Contacts.
 */
export const TargetsTable: React.FC<{ showContacts: boolean; hasFocus: boolean }> = ({
  showContacts,
  hasFocus,
}) => {
  const [filters, setFilters] = useState<Filters>({ sort: "fit" });
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const query: StrategyTargetsQuery = {
    ...filters,
    ...(q ? { q } : {}),
    page,
    pageSize: TARGETS_PAGE_SIZE,
  };
  const { data, isLoading, isFetching, isError, refetch } = useGetStrategyTargetsQuery(query);
  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K] | "") => {
    setFilters(f => {
      const next = { ...f };
      if (value === "" || value === undefined || value === false) delete next[key];
      else next[key] = value as Filters[K];
      return next;
    });
    setPage(1);
  };

  const total = data?.total ?? 0;
  const { from, to, pages } = pageRange(page, TARGETS_PAGE_SIZE, total);
  const columns = showContacts ? 7 : 6;

  return (
    <section aria-labelledby="strategy-targets-table" className="flex flex-col gap-3">
      <h3 id="strategy-targets-table" className="m-0 text-base font-semibold text-typography-900">
        {t.table}
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <TextInput
          id="strategy-targets-search"
          labelText={t.search}
          value={search}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
        />
        <Select
          id="strategy-targets-filter-type"
          labelText={t.typeLabel}
          value={filters.orgType ?? ""}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setFilter("orgType", e.target.value as Filters["orgType"])
          }
        >
          <SelectItem value="" text={t.any} />
          {Object.entries(t.orgType).map(([key, label]) => (
            <SelectItem key={key} value={key} text={label} />
          ))}
        </Select>
        <Select
          id="strategy-targets-filter-region"
          labelText={t.regionLabel}
          value={filters.region ?? ""}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setFilter("region", e.target.value as Filters["region"])
          }
        >
          <SelectItem value="" text={t.any} />
          {Object.entries(t.region).map(([key, label]) => (
            <SelectItem key={key} value={key} text={label} />
          ))}
        </Select>
        <Select
          id="strategy-targets-filter-trains"
          labelText={t.trainsLabel}
          value={filters.trainsCounsellors ?? ""}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setFilter("trainsCounsellors", e.target.value as Filters["trainsCounsellors"])
          }
        >
          <SelectItem value="" text={t.any} />
          {Object.entries(t.trains).map(([key, label]) => (
            <SelectItem key={key} value={key} text={label} />
          ))}
        </Select>
        <Select
          id="strategy-targets-filter-researched"
          labelText={t.researchedLabel}
          value={filters.researched ?? ""}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setFilter("researched", e.target.value as Filters["researched"])
          }
        >
          <SelectItem value="" text={t.any} />
          <SelectItem value="yes" text={t.researchedYes} />
          <SelectItem value="no" text={t.researchedNo} />
        </Select>
        <Select
          id="strategy-targets-sort"
          labelText={t.sortLabel}
          value={filters.sort ?? "fit"}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setFilter("sort", e.target.value as Filters["sort"])
          }
        >
          <SelectItem value="fit" text={t.sortFit} />
          <SelectItem value="name" text={t.sortName} />
        </Select>
      </div>
      {hasFocus && (
        <Checkbox
          id="strategy-targets-in-focus"
          labelText={t.inFocusOnly}
          checked={Boolean(filters.inFocus)}
          onChange={(_e: unknown, { checked }: { checked: boolean }) =>
            setFilter("inFocus", checked || "")
          }
        />
      )}

      {isLoading ? (
        <SkeletonText paragraph lineCount={6} />
      ) : isError || !data ? (
        <div className="flex items-center gap-3" role="alert">
          <p className="m-0 text-sm text-typography-900">{t.listFailed}</p>
          <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
            {t.retry}
          </Button>
        </div>
      ) : data.items.length === 0 ? (
        <p className="m-0 text-sm text-typography-600">{t.noMatches}</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table
              aria-labelledby="strategy-targets-table"
              aria-busy={isFetching}
              className="w-full min-w-[40rem] border-collapse text-left text-sm"
            >
              <thead>
                <tr className="text-xs text-typography-600">
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {t.colName}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {t.colCountry}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {t.colType}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {t.colRegion}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {t.colFit}
                  </th>
                  {showContacts && (
                    <th scope="col" className="py-2 pr-3 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        {t.colContact}
                        <InfoTip label={t.colContactTip} ariaLabel="About known contacts" />
                      </span>
                    </th>
                  )}
                  <th scope="col" className="py-2">
                    <span className="sr-only">{t.details}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map(org => (
                  <Row key={org.id} org={org} showContacts={showContacts} columns={columns} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-typography-700">
            <span>{t.showing(from, to, total)}</span>
            <div className="flex gap-2">
              <Button
                kind="ghost"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
              >
                {t.prev}
              </Button>
              <Button
                kind="ghost"
                size="sm"
                disabled={page >= pages}
                onClick={() => setPage(p => Math.min(pages, p + 1))}
              >
                {t.next}
              </Button>
            </div>
          </div>
        </>
      )}
    </section>
  );
};

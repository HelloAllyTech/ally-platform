import { FC, useEffect, useMemo, useState } from "react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ally-ui-mono/ui-shared";
import { useGetCrmContactsQuery, useGetCrmManagersQuery } from "@api";
import { Button, EmptyState } from "@components";
import { ButtonVariant } from "@components/types";
import { en } from "@constants";

import { ChoiceDropdown } from "./ChoiceDropdown";
import {
  ContactFilters,
  DEFAULT_SORT,
  LoggedFilter,
  NO_FILTERS,
  SortKey,
  SortState,
  filterContacts,
  hasActiveFilters,
  nextSort,
  SORT_CHOICES,
  sortContacts,
  sortToValue,
  valueToSort,
} from "./contactListView";
import { ContactPanel } from "./ContactPanel";
import { formatDay } from "./formatDay";
import { QuickLogPanel } from "./QuickLogPanel";
import { useIsMobile } from "./useIsMobile";

/** What the panel is open on: nothing, a new contact, or an existing one by id. */
type PanelTarget = null | "new" | "quick-log" | { id: string };

/**
 * Contacts: the team's shared mini CRM. A searchable A–Z list; a click (or Add contact) opens the
 * contact in a side panel where it is edited and its conversation log is kept.
 */
export const Contacts: FC = () => {
  const t = en.crm;
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<PanelTarget>(null);
  const [filters, setFilters] = useState<ContactFilters>(NO_FILTERS);
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const isMobile = useIsMobile();

  useEffect(() => {
    const handle = setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => clearTimeout(handle);
  }, [searchInput]);

  // Ask for the whole list: sorting and filtering happen here, so they must see everyone.
  const { data, isLoading, isError } = useGetCrmContactsQuery({
    search: search || undefined,
    limit: 500,
  });
  const { data: managersData } = useGetCrmManagersQuery();
  const allContacts = useMemo(() => data?.contacts ?? [], [data]);
  const contacts = useMemo(
    () => sortContacts(filterContacts(allContacts, filters), sort),
    [allContacts, filters, sort],
  );
  const filtering = hasActiveFilters(filters);
  const columns = t.columns;
  const columnLabel: Record<SortKey, string> = {
    name: columns.name,
    organization: columns.organization,
    jobTitle: columns.jobTitle,
    manager: columns.manager,
    lastLogged: columns.lastLogged,
  };

  const sortableHeader = (key: SortKey) => {
    const active = sort.key === key;
    return (
      <TableHeader
        className="py-3 pr-4 font-medium"
        aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          onClick={() => setSort(prev => nextSort(prev, key))}
          title={active ? t.filters.sortedBy(columnLabel[key], sort.direction) : undefined}
          className={`inline-flex items-center gap-1 font-medium hover:text-typography-900 ${
            active ? "text-typography-900" : ""
          }`}
          data-testid={`sort-${key}`}
        >
          {columnLabel[key]}
          <span aria-hidden="true" className="w-3 text-xs">
            {active ? (sort.direction === "asc" ? "▲" : "▼") : ""}
          </span>
        </button>
      </TableHeader>
    );
  };

  const managerChoices = useMemo(
    () => [
      { value: "all", label: t.filters.managerAll },
      { value: "unassigned", label: t.filters.managerUnassigned },
      ...(managersData?.managers ?? []).map(m => ({ value: String(m.userId), label: m.name })),
    ],
    [managersData, t.filters.managerAll, t.filters.managerUnassigned],
  );
  const loggedChoices = [
    { value: "any", label: t.filters.loggedAny },
    { value: "7d", label: t.filters.logged7d },
    { value: "30d", label: t.filters.logged30d },
    { value: "stale30", label: t.filters.loggedStale30 },
    { value: "never", label: t.filters.loggedNever },
  ];
  const sortChoices = SORT_CHOICES.map(choice => {
    const value = sortToValue(choice);
    return { value, label: t.filters.sortOptions[value] };
  });

  return (
    <div className="md:h-full md:overflow-y-auto custom-scrollbar font-primary flex flex-col pb-6">
      <div className="flex flex-wrap items-start justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-2xl text-typography-900 font-secondary">{t.title}</h1>
          <p className="hidden md:block text-sm text-typography-700 mt-1 max-w-3xl">
            {t.description}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 w-full md:w-auto md:flex">
          <Button fullWidth onClick={() => setTarget("quick-log")} data-testid="quick-log">
            {t.quickLog.button}
          </Button>
          <Button
            fullWidth
            variant={ButtonVariant.SECONDARY}
            onClick={() => setTarget("new")}
            data-testid="add-contact"
          >
            {t.addContact}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:flex md:flex-wrap items-end gap-x-2 gap-y-2 md:gap-3 mt-3 md:mt-6 shrink-0 ">
        <div className="col-span-2 flex flex-col gap-1 md:w-auto">
          <label
            htmlFor="crm-search"
            className="sr-only md:not-sr-only text-xs text-typography-700"
          >
            {t.searchLabel}
          </label>
          <input
            id="crm-search"
            type="search"
            enterKeyHint="search"
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full md:w-[320px] h-11 md:h-auto rounded border border-border-light px-3 py-2 bg-white text-base md:text-sm outline-none focus:border-primary-500"
          />
        </div>
        <div className="min-w-0 md:w-52">
          <ChoiceDropdown
            id="crm-filter-manager"
            label={t.filters.manager}
            size={isMobile ? "md" : "sm"}
            choices={managerChoices}
            value={filters.manager}
            onChange={manager => setFilters(prev => ({ ...prev, manager }))}
          />
        </div>
        <div className="min-w-0 md:w-52">
          <ChoiceDropdown
            id="crm-filter-logged"
            label={t.filters.logged}
            size={isMobile ? "md" : "sm"}
            choices={loggedChoices}
            value={filters.logged}
            onChange={logged => setFilters(prev => ({ ...prev, logged: logged as LoggedFilter }))}
          />
        </div>
        {isMobile && (
          // Column headers do the sorting on a desktop table; a phone shows cards, so a dropdown.
          <div className="col-span-2">
            <ChoiceDropdown
              id="crm-sort"
              label={t.filters.sortLabel}
              choices={sortChoices}
              value={sortToValue(sort)}
              onChange={value => setSort(valueToSort(value))}
            />
          </div>
        )}
        <div className="col-span-2 flex items-center justify-between gap-3 md:justify-start">
          {!isLoading && !isError && (
            <span className="text-sm text-typography-700" data-testid="contact-count">
              {filtering
                ? t.filters.showing(contacts.length, allContacts.length)
                : t.table.count(contacts.length)}
            </span>
          )}
          {filtering && (
            <Button
              variant={ButtonVariant.TEXT}
              onClick={() => setFilters(NO_FILTERS)}
              data-testid="clear-filters"
            >
              {t.filters.clear}
            </Button>
          )}
        </div>
      </div>

      <div className="md:flex-1 md:min-h-[320px] md:overflow-y-auto custom-scrollbar mt-2 md:mt-4">
        {isLoading ? (
          <p className="text-typography-700">{t.table.loading}</p>
        ) : isError ? (
          <p className="text-destructive-500">{t.table.loadFailed}</p>
        ) : contacts.length === 0 ? (
          <EmptyState
            title={filtering ? t.filters.noneMatch : search ? t.table.noMatches : t.table.none}
            hideActionButton
          />
        ) : isMobile ? (
          <ul className="flex flex-col divide-y divide-border-light border-y border-border-light">
            {contacts.map(contact => (
              <li key={contact.id}>
                <button
                  type="button"
                  onClick={() => setTarget({ id: contact.id })}
                  aria-label={t.filters.openContact(contact.fullName)}
                  className="flex w-full min-h-[64px] flex-col gap-0.5 px-1 py-3 text-left active:bg-background-secondary"
                  data-testid="contact-card"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-base font-medium text-typography-900">
                      {contact.fullName}
                    </span>
                    <span className="shrink-0 text-xs text-typography-700">
                      {contact.lastLoggedOn ? formatDay(contact.lastLoggedOn) : t.table.never}
                    </span>
                  </span>
                  <span className="truncate text-sm text-typography-700">
                    {[contact.organization, contact.jobTitle].filter(Boolean).join(" · ") || "—"}
                  </span>
                  <span className="truncate text-xs text-typography-700">
                    {t.columns.manager}:{" "}
                    <span className="text-typography-900">
                      {contact.relationshipManagerName ?? t.table.unassigned}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Table className="w-full text-left border-collapse">
            <TableHead>
              <TableRow className="border-b border-border-light text-sm text-typography-700">
                {sortableHeader("name")}
                {sortableHeader("organization")}
                {sortableHeader("jobTitle")}
                {sortableHeader("manager")}
                {sortableHeader("lastLogged")}
              </TableRow>
            </TableHead>
            <TableBody>
              {contacts.map(contact => (
                <TableRow
                  key={contact.id}
                  tabIndex={0}
                  onClick={() => setTarget({ id: contact.id })}
                  onKeyDown={e => {
                    if (e.key === "Enter") setTarget({ id: contact.id });
                  }}
                  className="border-b border-border-light text-sm text-typography-900 align-top cursor-pointer hover:bg-background-secondary"
                >
                  <TableCell className="py-3 pr-4 font-medium">{contact.fullName}</TableCell>
                  <TableCell className="py-3 pr-4">{contact.organization || "—"}</TableCell>
                  <TableCell className="py-3 pr-4">{contact.jobTitle || "—"}</TableCell>
                  <TableCell className="py-3 pr-4">
                    {contact.relationshipManagerName ?? (
                      <span className="text-typography-700">{t.table.unassigned}</span>
                    )}
                  </TableCell>
                  <TableCell className="py-3 pr-4 whitespace-nowrap">
                    {contact.lastLoggedOn ? (
                      formatDay(contact.lastLoggedOn)
                    ) : (
                      <span className="text-typography-700">{t.table.never}</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {target === "quick-log" && <QuickLogPanel onClose={() => setTarget(null)} />}
      {target && target !== "quick-log" && (
        <ContactPanel
          // A fresh panel (and form state) per contact, so switching from a duplicate match never
          // carries one contact's edits into another.
          key={target === "new" ? "new" : target.id}
          contactId={target === "new" ? null : target.id}
          onOpenContact={id => setTarget({ id })}
          onClose={() => setTarget(null)}
        />
      )}
    </div>
  );
};

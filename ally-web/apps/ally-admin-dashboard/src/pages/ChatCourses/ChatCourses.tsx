import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { Button, Combobox, Switch } from "@ally-ui-mono/design-system";
import {
  CourseChatOrganisation,
  CourseChatSettings,
  useGetCourseChatSettingsQuery,
  useGetTenantsQuery,
  useGetTracksQuery,
  useUpdateCourseChatSettingsMutation,
} from "@api";
import { getErrorMessage } from "@utils";

import { chatCoursesStrings as strings } from "./strings";

interface OrganisationRowProps {
  row: CourseChatOrganisation;
  name: string;
  disabled: boolean;
  onChange: (change: Partial<CourseChatOrganisation>) => void;
  onRemove: () => void;
}

/** One organisation: its switch, what a course opens in, and the courses chat is limited to. */
const OrganisationRow: React.FC<OrganisationRowProps> = ({
  row,
  name,
  disabled,
  onChange,
  onRemove,
}) => {
  const s = strings.organisations;
  const { data: tracks } = useGetTracksQuery({ tenantId: row.tenantId, limit: 200 });
  const titles = useMemo(
    () => new Map((tracks?.data ?? []).map(track => [track.id, track.title])),
    [tracks],
  );
  const addable = (tracks?.data ?? []).filter(track => !row.courses.includes(track.id));

  return (
    <li
      className="flex flex-col gap-4 rounded-lg border border-border-light bg-white p-4"
      data-testid={`chat-org-${row.tenantId}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="min-w-0 break-words text-base font-medium text-typography-900">
          {name}
        </span>
        <div className="flex items-center gap-3">
          <Switch
            label={row.on ? s.on : s.off}
            aria-label={s.onLabel(name)}
            checked={row.on}
            disabled={disabled}
            onCheckedChange={(checked: boolean) => onChange({ on: checked })}
          />
          <Button
            variant="ghost"
            disabled={disabled}
            aria-label={s.removeLabel(name)}
            onClick={onRemove}
          >
            {s.remove}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-1 sm:max-w-md">
        <label htmlFor={`opens-first-${row.tenantId}`} className="text-sm text-typography-800">
          {s.opensFirst.label}
        </label>
        <Combobox
          id={`opens-first-${row.tenantId}`}
          aria-label={s.opensFirst.ariaLabel(name)}
          value={row.opensFirst}
          disabled={disabled}
          onValueChange={(value: string) =>
            onChange({ opensFirst: value === "chat" ? "chat" : "classic" })
          }
          options={[
            { value: "classic", label: s.opensFirst.classic },
            { value: "chat", label: s.opensFirst.chat },
          ]}
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm text-typography-800">{s.courses.label}</span>
        {row.courses.length === 0 ? (
          <p className="text-sm text-typography-700">{s.courses.all}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {row.courses.map(id => {
              const title = titles.get(id) ?? s.courses.unknown;
              return (
                <li
                  key={id}
                  className="flex items-center gap-1 rounded-full bg-neutral-100 py-1 pl-3 pr-1 text-sm text-typography-900"
                >
                  <span>{title}</span>
                  <Button
                    variant="ghost"
                    size="xs"
                    iconOnly
                    disabled={disabled}
                    aria-label={s.courses.removeLabel(title)}
                    onClick={() => onChange({ courses: row.courses.filter(c => c !== id) })}
                  >
                    ×
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {addable.length > 0 && (
          <div className="sm:max-w-md">
            <Combobox
              id={`limit-course-${row.tenantId}`}
              aria-label={s.courses.addLabel(name)}
              placeholder={s.courses.placeholder}
              value=""
              disabled={disabled}
              onValueChange={(id: string) => {
                if (id) onChange({ courses: [...row.courses, id] });
              }}
              options={addable.map(track => ({ value: track.id, label: track.title }))}
            />
          </div>
        )}
      </div>
    </li>
  );
};

/**
 * Who has chat courses. A chat course is off for everyone until an Ally platform admin adds the
 * learner's organisation here and switches it on, so it can be tried inside Ally first and then
 * opened to partners one at a time.
 */
export const ChatCourses: React.FC = () => {
  const { data, isLoading, isError, error, refetch } = useGetCourseChatSettingsQuery();
  const { data: tenants } = useGetTenantsQuery({ limit: 200 });
  const [update, { isLoading: isSaving }] = useUpdateCourseChatSettingsMutation();
  const [choice, setChoice] = useState("");

  const names = useMemo(
    () => new Map((tenants?.data ?? []).map(tenant => [tenant.id, tenant.name])),
    [tenants],
  );

  const save = async (patch: Partial<CourseChatSettings>) => {
    try {
      await update(patch).unwrap();
      toast.success(strings.saved);
    } catch (failure) {
      toast.error(getErrorMessage(failure, strings.saveFailed));
    }
  };

  if (isLoading) {
    return (
      <div className="p-6" role="status" aria-busy="true">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary-500" />
      </div>
    );
  }

  if (isError || !data) {
    const forbidden = (error as { status?: number } | undefined)?.status === 403;
    return (
      <div className="flex flex-col items-start gap-3 p-6" role="alert">
        <p className="text-typography-900">{forbidden ? strings.notAllowed : strings.loadFailed}</p>
        {!forbidden && (
          <Button variant="secondary" onClick={() => void refetch()}>
            {strings.retry}
          </Button>
        )}
      </div>
    );
  }

  const rows = data.organisations;
  const saveRows = (organisations: CourseChatOrganisation[]) => save({ organisations });
  const available = (tenants?.data ?? []).filter(
    tenant => !rows.some(row => row.tenantId === tenant.id),
  );

  return (
    <div className="flex w-full max-w-3xl flex-col gap-8" data-testid="chat-courses">
      <header className="flex flex-col gap-2">
        <h2 className="text-xl font-normal text-typography-900">{strings.title}</h2>
        <p className="text-sm text-typography-800">{strings.intro}</p>
      </header>

      <section
        aria-labelledby="chat-master-heading"
        className="flex flex-col gap-2 rounded-lg border border-border-light bg-white p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="chat-master-heading" className="text-lg font-normal text-typography-900">
            {strings.master.heading}
          </h3>
          <Switch
            label={data.enabled ? strings.master.on : strings.master.off}
            aria-label={strings.master.ariaLabel}
            checked={data.enabled}
            disabled={isSaving}
            onCheckedChange={(checked: boolean) => void save({ enabled: checked })}
          />
        </div>
        <p className="text-sm text-typography-700">{strings.master.help}</p>
      </section>

      <section aria-labelledby="chat-orgs-heading" className="flex flex-col gap-4">
        <h3 id="chat-orgs-heading" className="text-lg font-normal text-typography-900">
          {strings.organisations.heading}
        </h3>

        {rows.length === 0 ? (
          <p className="text-sm text-typography-700" data-testid="chat-orgs-empty">
            {strings.organisations.empty}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {rows.map(row => (
              <OrganisationRow
                key={row.tenantId}
                row={row}
                name={names.get(row.tenantId) ?? strings.organisations.unknown}
                disabled={isSaving}
                onChange={change =>
                  void saveRows(
                    rows.map(r => (r.tenantId === row.tenantId ? { ...r, ...change } : r)),
                  )
                }
                onRemove={() => void saveRows(rows.filter(r => r.tenantId !== row.tenantId))}
              />
            ))}
          </ul>
        )}

        <div className="flex flex-col gap-1">
          <label htmlFor="chat-add-org" className="text-sm text-typography-800">
            {strings.organisations.add.label}
          </label>
          {available.length === 0 ? (
            <p className="text-sm text-typography-700">{strings.organisations.add.none}</p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-64 flex-1 sm:max-w-md">
                <Combobox
                  id="chat-add-org"
                  aria-label={strings.organisations.add.label}
                  placeholder={strings.organisations.add.placeholder}
                  value={choice}
                  disabled={isSaving}
                  onValueChange={setChoice}
                  options={available.map(tenant => ({ value: tenant.id, label: tenant.name }))}
                />
              </div>
              <Button
                disabled={!choice || isSaving}
                onClick={() => {
                  // A new organisation starts off and opening step by step: adding it changes
                  // nothing for its learners until it is switched on.
                  void saveRows([
                    ...rows,
                    { tenantId: choice, on: false, courses: [], opensFirst: "classic" },
                  ]);
                  setChoice("");
                }}
              >
                {strings.organisations.add.button}
              </Button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

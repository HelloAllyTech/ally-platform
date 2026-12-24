import React, { useMemo, useState } from "react";

import {
  useGetRoleplayLabReleaseHistoryQuery,
  useGetRoleplayLabReleasesQuery,
  useGetTenantsQuery,
  useReleaseRoleplayLabRoleplayMutation,
  useSetRoleplayLabReleaseDebriefMutation,
  useSetRoleplayLabReleaseOrganizationsMutation,
  useWithdrawRoleplayLabReleaseMutation,
  type RoleplayLabReleaseItem,
} from "@api";
import { TooltipIcon } from "@assets";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Checkbox, Tag, TextInput, Tooltip } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { audienceSummary, gateTag, historyLine, releaseSummary } from "./labReleases";
import { ReleaseScorecard } from "./ReleaseScorecard";
import { LabAudienceControl } from "../../components/organization-access-details/LabAudienceControl";

const cell = "px-3 py-2 text-sm text-typography-900 align-top";
const head = "px-3 py-2 text-left text-xs font-normal text-typography-500";

const ErrorNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p
    role="alert"
    className="rounded-md border border-destructive-200 bg-destructive-50 px-3 py-2 text-sm text-destructive-700"
  >
    {children}
  </p>
);

/** The error ally-be sent back, in its words when it has some. */
const errorText = (error: unknown): string => {
  const data = (error as { data?: { message?: string | string[] } })?.data;
  const message = Array.isArray(data?.message) ? data?.message.join(" ") : data?.message;
  return message || en.roleplayLabRelease.audience.failed;
};

/**
 * Release Lab roleplays to organizations (decisions 1–5 of the release brief): each roleplay with
 * whether its release scorecard lets it be sent (test cases, standard checks, skill gap, budgets,
 * staff sign-off; opened per roleplay), whether counselors can play it now, and where it is sent;
 * send it to all organizations or some, change them, pick who sees it in each, withdraw it, and
 * read its history. Staff only (the `roleplay_lab` toggle; changes also need the scenario-tenant
 * permission, which ally-be checks).
 */
export const ReleasesView: React.FC = () => {
  const t = en.roleplayLabRelease;
  const { data, isLoading, isError, refetch } = useGetRoleplayLabReleasesQuery();
  if (isLoading) return <p className="text-sm text-typography-500">{t.loading}</p>;
  if (isError) {
    return (
      <ErrorNote>
        <span className="flex items-center gap-3">
          {t.loadFailed}
          <Button kind="ghost" size="sm" onClick={() => refetch()}>
            {en.roleplayLab.retry}
          </Button>
        </span>
      </ErrorNote>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[80ch] text-sm text-typography-500">{t.intro}</p>
      <div className="overflow-x-auto rounded-lg border border-border-light">
        <table className="w-full">
          <thead className="border-b border-border-light">
            <tr>
              <th className={head}>{t.columns.roleplay}</th>
              <th className={head}>{t.columns.tests}</th>
              <th className={head}>{t.columns.counselors}</th>
              <th className={head}>{t.columns.sent}</th>
            </tr>
          </thead>
          <tbody>
            {(data?.roleplays ?? []).map(item => (
              <ReleaseRow key={item.roleplayId} item={item} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const ReleaseRow: React.FC<{ item: RoleplayLabReleaseItem }> = ({ item }) => {
  const t = en.roleplayLabRelease;
  const [open, setOpen] = useState<"none" | "send" | "details" | "scorecard">("none");
  const gate = gateTag(item.gate);
  const release = item.release;
  const live = release?.status === "released";
  return (
    <>
      <tr className="border-b border-border-light">
        <td className={cell}>
          <span className="font-mono text-xs text-typography-500">{item.code}</span> {item.title}
          {item.version ? (
            <span className="block text-xs text-typography-500">v{item.version}</span>
          ) : null}
        </td>
        <td className={cell}>
          <Tag type={gate.type} size="sm" className="!m-0" title={item.gate.message}>
            {gate.label}
          </Tag>
          <span className="mt-1 block">
            <Button
              kind="ghost"
              size="sm"
              onClick={() => setOpen(open === "scorecard" ? "none" : "scorecard")}
            >
              {open === "scorecard" ? t.scorecard.hide : t.scorecard.open}
            </Button>
          </span>
        </td>
        <td className={cell}>{live ? t.playState[item.playState] : "—"}</td>
        <td className={cell}>
          <span className="block">{releaseSummary(release)}</span>
          <span className="mt-1 flex flex-wrap gap-1">
            {/* A converted roleplay is Studio's now: the Lab refuses to send or change it. */}
            {release?.status !== "converted" ? (
              <Button
                kind="ghost"
                size="sm"
                disabled={!item.gate.ok}
                onClick={() => setOpen(open === "send" ? "none" : "send")}
              >
                {live ? t.change : release ? t.sendAgain : t.send}
              </Button>
            ) : null}
            {release ? (
              <Button
                kind="ghost"
                size="sm"
                onClick={() => setOpen(open === "details" ? "none" : "details")}
              >
                {open === "details" ? t.hideHistory : `${t.organizations} · ${t.history}`}
              </Button>
            ) : null}
          </span>
          {!item.gate.ok ? (
            <span className="block text-xs text-typography-500">
              {t.blocked(item.gate.message)}
            </span>
          ) : null}
        </td>
      </tr>
      {open === "scorecard" ? (
        <tr className="border-b border-border-light bg-layer-01">
          <td colSpan={4} className="px-3 py-3">
            <ReleaseScorecard item={item} />
          </td>
        </tr>
      ) : null}
      {open === "send" ? (
        <tr className="border-b border-border-light bg-layer-01">
          <td colSpan={4} className="px-3 py-3">
            <OrganizationsForm item={item} onDone={() => setOpen("details")} />
          </td>
        </tr>
      ) : null}
      {open === "details" && release ? (
        <tr className="border-b border-border-light bg-layer-01">
          <td colSpan={4} className="px-3 py-3">
            <ReleaseDetails item={item} />
          </td>
        </tr>
      ) : null}
    </>
  );
};

/**
 * "Counselors get a debrief after their call" (decision 4 of the debrief brief): on by default,
 * set when sending and editable after. The debrief engine's own switches still apply.
 */
const DebriefCheckbox: React.FC<{
  id: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}> = ({ id, checked, disabled, onChange }) => {
  const t = en.roleplayLabRelease.debrief;
  return (
    <span className="flex items-center gap-1">
      <Checkbox
        id={id}
        labelText={t.label}
        checked={checked}
        disabled={disabled}
        onChange={(_event: unknown, { checked: next }: { checked: boolean }) => onChange(next)}
      />
      <Tooltip label={t.help} align="top">
        <button
          type="button"
          aria-label={t.help}
          className="inline-flex cursor-pointer items-center"
        >
          <TooltipIcon />
        </button>
      </Tooltip>
    </span>
  );
};

/** Turn the debrief on or off for a roleplay already sent. */
const DebriefControl: React.FC<{ scenarioId: number; on: boolean }> = ({ scenarioId, on }) => {
  const [setDebrief, state] = useSetRoleplayLabReleaseDebriefMutation();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <DebriefCheckbox
        id={`lab-release-debrief-${scenarioId}`}
        checked={on}
        disabled={state.isLoading}
        onChange={async next => {
          setError(null);
          try {
            await setDebrief({ scenarioId, debrief: next }).unwrap();
          } catch {
            setError(en.roleplayLabRelease.debrief.failed);
          }
        }}
      />
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </div>
  );
};

/** All organizations (and future ones), or some, picked from the organization list. */
const OrganizationsForm: React.FC<{ item: RoleplayLabReleaseItem; onDone: () => void }> = ({
  item,
  onDone,
}) => {
  const t = en.roleplayLabRelease;
  const release = item.release;
  const live = release?.status === "released";
  const [allTenants, setAllTenants] = useState(release?.allTenants ?? false);
  const [picked, setPicked] = useState<Set<string>>(
    new Set(live ? release!.organizations.map(o => o.tenantId) : []),
  );
  const [debrief, setDebrief] = useState(release?.debrief !== false);
  const [search, setSearch] = useState("");
  const { data: tenants } = useGetTenantsQuery({ limit: 200, search: search || undefined });
  const [send, sending] = useReleaseRoleplayLabRoleplayMutation();
  const [change, changing] = useSetRoleplayLabReleaseOrganizationsMutation();
  const [error, setError] = useState<string | null>(null);
  const busy = sending.isLoading || changing.isLoading;

  const save = async () => {
    setError(null);
    if (!allTenants && picked.size === 0) {
      setError(t.noOrganizationsPicked);
      return;
    }
    const body = { allTenants, tenantIds: allTenants ? [] : [...picked] };
    try {
      if (live) await change({ scenarioId: release!.scenarioId, ...body }).unwrap();
      else await send({ roleplayId: item.roleplayId, ...body, debrief }).unwrap();
      onDone();
    } catch (failure) {
      setError(errorText(failure));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <Checkbox
        id={`lab-release-all-${item.roleplayId}`}
        labelText={t.allOrganizations}
        checked={allTenants}
        onChange={(_event: unknown, { checked }: { checked: boolean }) => setAllTenants(checked)}
      />
      {!allTenants ? (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-typography-500">{t.pickOrganizations}</span>
          <div className="w-72">
            <TextInput
              id={`lab-release-search-${item.roleplayId}`}
              labelText={t.searchOrganizations}
              hideLabel
              placeholder={t.searchOrganizations}
              value={search}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setSearch(event.target.value)
              }
            />
          </div>
          <div className="grid max-h-64 grid-cols-1 gap-1 overflow-y-auto md:grid-cols-2">
            {(tenants?.data ?? []).map(tenant => (
              <Checkbox
                key={tenant.id}
                id={`lab-release-${item.roleplayId}-${tenant.id}`}
                labelText={tenant.name}
                checked={picked.has(tenant.id)}
                onChange={(_event: unknown, { checked }: { checked: boolean }) =>
                  setPicked(prev => {
                    const next = new Set(prev);
                    if (checked) next.add(tenant.id);
                    else next.delete(tenant.id);
                    return next;
                  })
                }
              />
            ))}
          </div>
        </div>
      ) : null}
      {/* Sent already: the switch lives with the release's details instead. */}
      {!live ? (
        <DebriefCheckbox
          id={`lab-release-debrief-new-${item.roleplayId}`}
          checked={debrief}
          disabled={busy}
          onChange={setDebrief}
        />
      ) : null}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <div className="flex gap-2">
        <Button kind="primary" size="sm" disabled={busy} onClick={save}>
          {busy ? t.saving : t.save}
        </Button>
        <Button kind="ghost" size="sm" disabled={busy} onClick={onDone}>
          {t.cancel}
        </Button>
      </div>
    </div>
  );
};

/** Each organization with who sees it there, withdraw, and the history. */
const ReleaseDetails: React.FC<{ item: RoleplayLabReleaseItem }> = ({ item }) => {
  const t = en.roleplayLabRelease;
  const release = item.release!;
  const live = release.status === "released";
  const [withdraw, withdrawing] = useWithdrawRoleplayLabReleaseMutation();
  const { data: history } = useGetRoleplayLabReleaseHistoryQuery(release.scenarioId);
  const orgs = useMemo(() => release.organizations, [release.organizations]);
  return (
    <div className="flex flex-col gap-4">
      {item.playState === "updating" && live ? (
        <p className="text-sm text-typography-700">{t.pausedNote}</p>
      ) : null}
      <div>
        <h3 className="pb-1 text-sm text-typography-900">{t.organizations}</h3>
        {orgs.length === 0 ? (
          <p className="text-sm text-typography-500">{t.noOrganizations}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {orgs.map(org => (
              <li key={org.tenantId} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="min-w-[12rem]">{org.name}</span>
                {live ? (
                  <LabAudienceControl
                    scenarioId={release.scenarioId}
                    tenantId={org.tenantId}
                    title={item.title}
                    audience={org.audience}
                  />
                ) : (
                  <span className="text-typography-500">{audienceSummary(org.audience)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {live ? (
        <DebriefControl scenarioId={release.scenarioId} on={release.debrief !== false} />
      ) : null}
      {live ? (
        <div>
          <Button
            kind="danger--ghost"
            size="sm"
            disabled={withdrawing.isLoading}
            onClick={() => {
              if (window.confirm(t.withdrawConfirm)) void withdraw(release.scenarioId);
            }}
          >
            {t.withdraw}
          </Button>
          {/* A roleplay still used in a course, case or pathway can't be withdrawn: the server
              names them, so say it here rather than leave the button doing nothing. */}
          {withdrawing.isError ? <ErrorNote>{errorText(withdrawing.error)}</ErrorNote> : null}
        </div>
      ) : null}
      <div>
        <h3 className="pb-1 text-sm text-typography-900">{t.history}</h3>
        {(history?.events ?? []).length === 0 ? (
          <p className="text-sm text-typography-500">{t.noHistory}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {history!.events.map(event => (
              <li key={event.id}>
                <span className="text-typography-500">{formatDateTime(event.createdAt)}</span>{" "}
                {historyLine(event)}
                {event.by ? (
                  <span className="text-typography-500"> {t.by(event.by.name)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

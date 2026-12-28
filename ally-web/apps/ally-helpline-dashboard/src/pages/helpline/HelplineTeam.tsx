import { FC, useEffect, useId, useState } from "react";

import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Input, Switch as DsSwitch } from "@ally-ui-mono/design-system";
import { useGetHelplineTeamQuery, useUpdateHelplineTeamMemberMutation } from "@api/helpline";
import { Permissions } from "@constants/permissions";
import { useUser } from "@hooks/useUser";
import type { TeamMemberDto, UpdateTeamMemberBody } from "@types";
import { hasPermissions } from "@utils/permission";

import { WithTooltip } from "./components/HelpTip";
import { EmptyBox, LoadFailed } from "./components/MonitorParts";

const SEARCH_DEBOUNCE_MS = 300;

const useDebounced = (value: string, delayMs: number) => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
};

/** An on/off switch with its own visible label — the row's name is part of its accessible name. */
const Switch: FC<{
  checked: boolean;
  label: string;
  /** The row's visible word ("Listener"); `label` stays its full accessible name. */
  text: string;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  testId?: string;
}> = ({ checked, label, text, disabled, onChange, testId }) => (
  <span data-testid={testId}>
    <DsSwitch
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
      label={
        <>
          <span aria-hidden="true">{text}</span>
          <span className="sr-only">{label}</span>
        </>
      }
    />
  </span>
);

const MemberRow: FC<{
  member: TeamMemberDto;
  onToggle: (member: TeamMemberDto, next: UpdateTeamMemberBody) => void;
}> = ({ member, onToggle }) => {
  const { t } = useTranslation();
  const listener = member.isListener;
  const supervisor = member.isSupervisor;

  return (
    <li
      className="flex flex-col gap-3 rounded-xl border border-border-light bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
      data-testid={`team-row-${member.userId}`}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 max-w-full truncate font-primary text-base font-medium text-typography-900">
            {member.name || member.email}
          </span>
        </div>
        {member.name && (
          <p className="truncate font-primary text-sm text-typography-700">{member.email}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-5">
        {/* Supervisor already includes everything a listener can do, so
            Listener reads on (and fixed) while Supervisor is on. */}
        <WithTooltip label={supervisor ? t("helplineWorkspace.team.listenerViaSupervisor") : null}>
          <div className="inline-flex min-h-[44px] items-center gap-2 font-primary text-sm text-typography-900 md:min-h-0">
            <Switch
              checked={listener || supervisor}
              disabled={supervisor}
              label={t("helplineWorkspace.team.listenerFor", { name: member.name || member.email })}
              onChange={next => onToggle(member, { listener: next, supervisor })}
              text={t("helplineWorkspace.team.listener")}
              testId={`team-listener-${member.userId}`}
            />
          </div>
        </WithTooltip>
        <div className="inline-flex min-h-[44px] items-center gap-2 font-primary text-sm text-typography-900 md:min-h-0">
          <Switch
            checked={supervisor}
            label={t("helplineWorkspace.team.supervisorFor", {
              name: member.name || member.email,
            })}
            onChange={next => onToggle(member, { listener, supervisor: next })}
            text={t("helplineWorkspace.team.supervisor")}
            testId={`team-supervisor-${member.userId}`}
          />
        </div>
      </div>
    </li>
  );
};

/**
 * `/helpline/team` — tenant admins (`edit:helpline:team`) decide who can take
 * chats (Listener) and who also supervises (Supervisor). Exactly those two
 * groups. Being an admin grants neither — an admin reaches this page only
 * once they hold one of them, and their own row switches like anyone else's.
 * Changes apply at once, optimistically, and roll back with a message if the
 * server refuses.
 */
export const HelplineTeam: FC = () => {
  const { t } = useTranslation();
  const { permissions } = useUser();
  const searchId = useId();
  const canEdit = hasPermissions(permissions, Permissions.EDIT_HELPLINE_TEAM);
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search, SEARCH_DEBOUNCE_MS);
  const { data, isLoading, isFetching, isError, refetch } = useGetHelplineTeamQuery(debounced, {
    skip: !canEdit,
  });
  const [updateMember] = useUpdateHelplineTeamMemberMutation();

  if (!canEdit) {
    return (
      <div className="flex h-full items-center justify-center p-6" role="status">
        <p className="max-w-md text-center font-primary text-base text-typography-800">
          {t("helplineWorkspace.team.noAccess")}
        </p>
      </div>
    );
  }

  // The switch moves at once (the mutation patches the cache optimistically)
  // and moves back, with a message, if the server refuses.
  const onToggle = async (member: TeamMemberDto, next: UpdateTeamMemberBody) => {
    try {
      await updateMember({ userId: member.userId, ...next }).unwrap();
    } catch {
      toast.error(t("helplineWorkspace.team.failed", { name: member.name || member.email }));
    }
  };

  const items = data?.items ?? [];

  return (
    <div className="h-full overflow-y-auto" data-testid="helpline-team">
      <div className="mx-auto flex max-w-4xl flex-col gap-5 px-4 py-5 md:px-6">
        <div>
          <h1 className="font-secondary text-2xl text-typography-900">
            {t("helplineWorkspace.team.title")}
          </h1>
        </div>

        <section
          aria-label={t("helplineWorkspace.team.rolesLabel")}
          className="grid gap-3 rounded-xl bg-background-secondary p-4 font-primary text-sm text-typography-900 sm:grid-cols-2"
          data-testid="team-explainer"
        >
          <div>
            <h2 className="font-medium">{t("helplineWorkspace.team.listener")}</h2>
            <p className="mt-0.5 text-typography-800">
              {t("helplineWorkspace.team.listenerExplainer")}
            </p>
          </div>
          <div>
            <h2 className="font-medium">{t("helplineWorkspace.team.supervisor")}</h2>
            <p className="mt-0.5 text-typography-800">
              {t("helplineWorkspace.team.supervisorExplainer")}
            </p>
          </div>
          <p className="text-xs text-typography-700 sm:col-span-2">
            {t("helplineWorkspace.team.lagNote")}
          </p>
        </section>

        <div className="flex flex-col gap-1">
          <label
            htmlFor={searchId}
            className="font-primary text-xs font-medium text-typography-800"
          >
            {t("helplineWorkspace.team.searchLabel")}
          </label>
          <Input
            id={searchId}
            type="search"
            enterKeyHint="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder={t("helplineWorkspace.team.searchPlaceholder")}
          />
        </div>

        {isLoading ? (
          <p role="status" className="font-primary text-sm text-typography-700">
            {t("helplineWorkspace.gate.loading")}
          </p>
        ) : isError ? (
          <LoadFailed
            message={t("helplineWorkspace.team.loadFailed")}
            onRetry={() => void refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyBox testId="team-empty">
            {debounced.trim()
              ? t("helplineWorkspace.team.noMatch", { search: debounced.trim() })
              : t("helplineWorkspace.team.empty")}
          </EmptyBox>
        ) : (
          <ul className="flex flex-col gap-2" aria-busy={isFetching} data-testid="team-list">
            {items.map(member => (
              <MemberRow
                key={member.userId}
                member={member}
                onToggle={(target, next) => void onToggle(target, next)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export default HelplineTeam;

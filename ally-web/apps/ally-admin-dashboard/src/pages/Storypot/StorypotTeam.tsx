import React, { useState } from "react";

import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";

import {
  Avatar,
  Button,
  Card,
  Dialog,
  EmptyState,
  Field,
  InlineMessage,
  Input,
  LoadingRegion,
  Menu,
  PageHeader,
  Select,
  Skeleton,
  Tag,
} from "@ally-ui-mono/design-system";
import {
  useChangeStorypotRoleMutation,
  useGetStorypotMeQuery,
  useGetStorypotTeamQuery,
  useInviteStorypotMemberMutation,
  useRemoveStorypotMemberMutation,
  useResendStorypotInviteMutation,
  type StorypotRole,
  type StorypotTeamMember,
} from "@api";
import { STORYPOT_COPY } from "@components/storypot/copy";

import { PAGES_COPY } from "./copy";

const COPY = PAGES_COPY.team;
const ROLES: StorypotRole[] = ["owner", "editor", "approver", "viewer"];
const roleOptions = ROLES.map(role => ({ value: role, label: STORYPOT_COPY.roles[role].name }));

const messageOf = (error: unknown): string => {
  const message = (error as { data?: { message?: string | string[] } })?.data?.message;
  if (Array.isArray(message)) return message[0] ?? COPY.failed;
  return message || COPY.failed;
};

/** The organisation's Storypot team: who is on it, in which role, and inviting by email. */
export const StorypotTeam: React.FC = () => {
  const { data: me } = useGetStorypotMeQuery();
  const { data: team, isLoading, isError, refetch } = useGetStorypotTeamQuery();
  const [invite, inviting] = useInviteStorypotMemberMutation();
  const [changeRole] = useChangeStorypotRoleMutation();
  const [removeMember, removing] = useRemoveStorypotMemberMutation();
  const [resend] = useResendStorypotInviteMutation();

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StorypotRole>("editor");
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "warning"; text: string } | null>(null);
  const [toRemove, setToRemove] = useState<StorypotTeamMember | null>(null);
  const canManage = Boolean(me?.can.manageTeam);

  const sendInvite = async () => {
    const address = email.trim();
    setFormError(null);
    setNotice(null);
    try {
      const result = await invite({ email: address, role }).unwrap();
      setNotice(
        result.emailSent
          ? { tone: "success", text: COPY.inviteSent(address) }
          : { tone: "warning", text: COPY.inviteSavedNoEmail(address) },
      );
      setEmail("");
    } catch (error) {
      setFormError(messageOf(error));
    }
  };

  const onRole = async (member: StorypotTeamMember, next: string) => {
    try {
      await changeRole({ id: member.id, role: next as StorypotRole }).unwrap();
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  const onResend = async (member: StorypotTeamMember) => {
    try {
      const result = await resend(member.id).unwrap();
      if (result.emailSent) toast.success(COPY.resent);
      else toast.error(COPY.resendFailed);
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  const confirmRemove = async () => {
    if (!toRemove) return;
    try {
      await removeMember(toRemove.id).unwrap();
      setToRemove(null);
    } catch (error) {
      toast.error(messageOf(error));
      setToRemove(null);
    }
  };

  return (
    <div data-testid="storypot-team">
      <PageHeader title={COPY.title} description={COPY.lede} />
      <div className="grid gap-ds-6 lg:grid-cols-3">
        <section className="flex flex-col gap-ds-3 lg:col-span-2">
          {isError ? (
            <EmptyState
              title={COPY.loadError}
              action={
                <Button variant="secondary" onClick={() => void refetch()}>
                  {STORYPOT_COPY.tryAgain}
                </Button>
              }
            />
          ) : (
            <LoadingRegion loading={isLoading} skeleton={<Skeleton lines={5} />}>
              <ul className="flex flex-col gap-ds-2">
                {(team ?? []).map(member => (
                  <li key={member.id}>
                    <Card>
                      <div className="flex flex-wrap items-center gap-ds-3">
                        <Avatar name={member.name} />
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="ds-type-label flex flex-wrap items-center gap-ds-2 text-ds-ink">
                            {member.name}
                            {member.isYou && <Tag tone="accent">{COPY.you}</Tag>}
                            {member.status === "invited" && (
                              <Tag tone="warning">{COPY.invited}</Tag>
                            )}
                          </span>
                          <span className="ds-type-caption break-all text-ds-muted">
                            {member.email}
                          </span>
                          {!canManage && (
                            <span className="ds-type-caption text-ds-muted">
                              {STORYPOT_COPY.roles[member.role].name}:{" "}
                              {STORYPOT_COPY.roles[member.role].does}
                            </span>
                          )}
                        </div>
                        {canManage && (
                          <div className="flex items-center gap-ds-2">
                            <Select
                              aria-label={COPY.roleFor(member.name)}
                              options={roleOptions}
                              value={member.role}
                              onValueChange={next => void onRole(member, next)}
                            />
                            <Menu
                              trigger={
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  iconOnly
                                  aria-label={COPY.actionsFor(member.name)}
                                  icon={<MoreHorizontal size={18} aria-hidden />}
                                />
                              }
                              items={[
                                ...(member.status === "invited"
                                  ? [
                                      {
                                        id: "resend",
                                        label: COPY.resend,
                                        onSelect: () => void onResend(member),
                                      },
                                    ]
                                  : []),
                                {
                                  id: "remove",
                                  label: COPY.remove,
                                  danger: true,
                                  onSelect: () => setToRemove(member),
                                },
                              ]}
                            />
                          </div>
                        )}
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>
            </LoadingRegion>
          )}
          <p className="ds-type-body-compact text-ds-muted">{COPY.note}</p>
        </section>

        <aside className="flex flex-col gap-ds-4">
          {canManage ? (
            <Card>
              <form
                className="flex flex-col gap-ds-3"
                noValidate
                onSubmit={event => {
                  event.preventDefault();
                  void sendInvite();
                }}
              >
                <h2 className="ds-type-h4 text-ds-ink">{COPY.inviteTitle}</h2>
                <Field label={COPY.email} error={formError ?? undefined}>
                  <Input
                    type="email"
                    autoComplete="off"
                    value={email}
                    onChange={event => setEmail(event.target.value)}
                  />
                </Field>
                <Field label={COPY.role} hint={STORYPOT_COPY.roles[role].does}>
                  <Select
                    options={roleOptions}
                    value={role}
                    onValueChange={next => setRole(next as StorypotRole)}
                  />
                </Field>
                <Button
                  type="submit"
                  variant="primary"
                  loading={inviting.isLoading}
                  disabled={!email.trim()}
                >
                  {COPY.invite}
                </Button>
                {notice && <InlineMessage tone={notice.tone}>{notice.text}</InlineMessage>}
              </form>
            </Card>
          ) : (
            <InlineMessage tone="info">{COPY.onlyOwner}</InlineMessage>
          )}
          <Card>
            <div className="flex flex-col gap-ds-2">
              <h2 className="ds-type-h4 text-ds-ink">{COPY.rolesTitle}</h2>
              <dl className="flex flex-col gap-ds-2">
                {ROLES.map(r => (
                  <div key={r}>
                    <dt className="ds-type-label text-ds-ink">{STORYPOT_COPY.roles[r].name}</dt>
                    <dd className="ds-type-body-compact text-ds-muted">
                      {STORYPOT_COPY.roles[r].does}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </Card>
        </aside>
      </div>

      <Dialog
        open={toRemove !== null}
        onOpenChange={open => !open && setToRemove(null)}
        title={toRemove ? COPY.removeTitle(toRemove.name) : ""}
        description={COPY.removeBody}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setToRemove(null)}>
              {COPY.cancel}
            </Button>
            <Button
              variant="danger"
              loading={removing.isLoading}
              onClick={() => void confirmRemove()}
            >
              {COPY.remove}
            </Button>
          </>
        }
      />
    </div>
  );
};

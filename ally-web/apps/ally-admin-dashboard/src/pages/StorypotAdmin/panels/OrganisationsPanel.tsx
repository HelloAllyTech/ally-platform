import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import {
  Button,
  Dialog,
  EmptyState,
  Field,
  InlineMessage,
  Input,
  NumberField,
  RowButton,
  SearchField,
  Skeleton,
  Switch,
  Tag,
  type TagTone,
} from "@ally-ui-mono/design-system";
import {
  useGetStorypotAdminOrgQuery,
  useGetStorypotAdminOrgsQuery,
  useResendStorypotOwnerInviteMutation,
  useSaveStorypotAdminOrgMutation,
  type StorypotAdminOrgRow,
  type StorypotOrgState,
} from "@api";

import { STAFF_COPY, staffError } from "../copy";
import { LoadState } from "./LoadState";

const COPY = STAFF_COPY.orgs;
const TONE: Record<StorypotOrgState, TagTone> = {
  on: "success",
  waiting: "warning",
  off: "neutral",
};

const line = (row: StorypotAdminOrgRow): string => {
  if (row.state === "on") return COPY.line.on(row.videosThisMonth);
  if (row.state === "waiting")
    return row.ownerInvited ? COPY.line.waiting : COPY.line.waitingNoOwner;
  return COPY.line.off;
};

const OrganisationDialog: React.FC<{ tenantId: string; onClose: () => void }> = ({
  tenantId,
  onClose,
}) => {
  const { data: org, isLoading, isError } = useGetStorypotAdminOrgQuery(tenantId);
  const [save, saving] = useSaveStorypotAdminOrgMutation();
  const [resend, resending] = useResendStorypotOwnerInviteMutation();
  const [enabled, setEnabled] = useState(false);
  const [strict, setStrict] = useState(true);
  const [credits, setCredits] = useState<number | null>(null);
  const [ownerEmail, setOwnerEmail] = useState("");
  const [result, setResult] = useState<{ tone: "success" | "warning"; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Fill the form from what is saved: when the organisation arrives, and again after a save.
  useEffect(() => {
    if (!org) return;
    setEnabled(org.enabled);
    setStrict(org.strictChecks);
    setCredits(org.defaultStartingCredits);
  }, [org]);

  const submit = async () => {
    setError(null);
    setResult(null);
    const email = ownerEmail.trim();
    try {
      const saved = await save({
        tenantId,
        enabled,
        strictChecks: strict,
        startingCredits: org && !org.hasCredits ? (credits ?? 0) : undefined,
        ownerEmail: email || undefined,
      }).unwrap();
      setOwnerEmail("");
      if (saved.invitation) {
        setResult(
          saved.invitation.emailSent
            ? { tone: "success", text: COPY.detail.savedInvited(saved.invitation.email) }
            : { tone: "warning", text: COPY.detail.savedNoEmail(saved.invitation.email) },
        );
      } else {
        setResult({ tone: "success", text: COPY.detail.saved });
      }
    } catch (e) {
      setError(staffError(e));
    }
  };

  const onResend = async (memberId: string) => {
    try {
      const sent = await resend({ tenantId, memberId }).unwrap();
      if (sent.emailSent) toast.success(COPY.detail.resent);
      else toast.error(STAFF_COPY.common.failed);
    } catch (e) {
      toast.error(staffError(e));
    }
  };

  const willInvite = Boolean(ownerEmail.trim());

  return (
    <Dialog
      open
      onOpenChange={open => !open && onClose()}
      title={org?.name ?? STAFF_COPY.sections.organisations.label}
      size="md"
      footer={
        org ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              {STAFF_COPY.common.cancel}
            </Button>
            <Button
              variant="primary"
              loading={saving.isLoading}
              disabled={willInvite && !enabled}
              onClick={() => void submit()}
            >
              {willInvite ? COPY.detail.saveAndInvite : COPY.detail.save}
            </Button>
          </>
        ) : undefined
      }
    >
      {isLoading && <Skeleton lines={5} />}
      {isError && <InlineMessage tone="danger">{STAFF_COPY.common.loadError}</InlineMessage>}
      {org && (
        <div className="flex flex-col gap-ds-4" data-testid="storypot-admin-org">
          <div className="flex flex-col gap-ds-1">
            <Switch label={COPY.detail.canUse} checked={enabled} onCheckedChange={setEnabled} />
            <p className="ds-type-caption text-ds-muted">{COPY.detail.canUseHint}</p>
          </div>
          <div className="flex flex-col gap-ds-1">
            <Switch label={COPY.detail.strict} checked={strict} onCheckedChange={setStrict} />
            <p className="ds-type-caption text-ds-muted">{COPY.detail.strictHint}</p>
          </div>

          {org.hasCredits ? (
            <p className="ds-type-body-compact text-ds-ink-2">
              {COPY.detail.creditsNow(org.credits.balance, org.credits.reserved)}
            </p>
          ) : (
            <Field label={COPY.detail.startingCredits} hint={COPY.detail.startingCreditsHint}>
              <NumberField
                value={credits}
                onValueChange={setCredits}
                min={0}
                max={100000}
                step={50}
                decrementLabel={STAFF_COPY.common.decrease}
                incrementLabel={STAFF_COPY.common.increase}
              />
            </Field>
          )}

          {org.owners.length > 0 && (
            <div className="flex flex-col gap-ds-2">
              <h3 className="ds-type-label text-ds-ink">{COPY.detail.owners}</h3>
              <ul className="flex flex-col gap-ds-2">
                {org.owners.map(owner => (
                  <li key={owner.id} className="flex flex-wrap items-center gap-ds-2">
                    <span className="ds-type-body-compact min-w-0 flex-1 break-all text-ds-ink">
                      {owner.email}
                    </span>
                    <Tag tone={owner.status === "active" ? "success" : "warning"}>
                      {owner.status === "active" ? COPY.detail.joined : COPY.detail.invited}
                    </Tag>
                    {owner.status === "invited" && (
                      <Button
                        variant="link"
                        size="sm"
                        loading={resending.isLoading}
                        onClick={() => void onResend(owner.id)}
                      >
                        {COPY.detail.resend}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              <p className="ds-type-caption text-ds-muted">{COPY.detail.team(org.teamSize)}</p>
            </div>
          )}

          {org.owners.length === 0 && (
            <Field label={COPY.detail.ownerEmail} hint={COPY.detail.ownerNote}>
              <Input
                type="email"
                autoComplete="off"
                value={ownerEmail}
                onChange={event => setOwnerEmail(event.target.value)}
              />
            </Field>
          )}

          {error && <InlineMessage tone="danger">{error}</InlineMessage>}
          {result && <InlineMessage tone={result.tone}>{result.text}</InlineMessage>}
          <p className="ds-type-caption text-ds-muted">{COPY.detail.statusOnly}</p>
        </div>
      )}
    </Dialog>
  );
};

/** Every organisation, whether it can use Storypot, and the form that switches it on. */
export const OrganisationsPanel: React.FC = () => {
  const [search, setSearch] = useState("");
  const { data, isLoading, isError, refetch } = useGetStorypotAdminOrgsQuery(search || undefined);
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-ds-4" data-testid="storypot-admin-orgs">
      <div className="max-w-md">
        <SearchField placeholder={COPY.search} onSearch={setSearch} maxLength={80} />
      </div>
      <LoadState loading={isLoading} error={isError} onRetry={() => void refetch()}>
        {data && data.length === 0 ? (
          <EmptyState title={COPY.empty} description={COPY.emptyBody} />
        ) : (
          <ul className="flex flex-col gap-ds-1">
            {(data ?? []).map(row => (
              <li key={row.id}>
                <RowButton aria-label={COPY.open(row.name)} onClick={() => setOpenId(row.id)}>
                  <span className="flex w-full items-center gap-ds-3 text-left">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="ds-type-label text-ds-ink">{row.name}</span>
                      <span className="ds-type-caption text-ds-muted">{line(row)}</span>
                    </span>
                    <Tag tone={TONE[row.state]}>{COPY.state[row.state]}</Tag>
                  </span>
                </RowButton>
              </li>
            ))}
          </ul>
        )}
      </LoadState>
      {openId && <OrganisationDialog tenantId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
};

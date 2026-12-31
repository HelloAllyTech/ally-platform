import React, { useState } from "react";

import {
  Button,
  Card,
  EmptyState,
  Field,
  InlineMessage,
  Select,
  Table,
  Textarea,
  type Column,
} from "@ally-ui-mono/design-system";
import {
  useGetStorypotAccessLogQuery,
  useGetStorypotAdminOrgsQuery,
  useOpenStorypotContentMutation,
  type StorypotAccessLogRow,
} from "@api";

import { STAFF_COPY, staffError } from "../copy";
import { LoadState } from "./LoadState";

const COPY = STAFF_COPY.support;

const columns: Column<StorypotAccessLogRow>[] = [
  {
    key: "when",
    header: COPY.columns.when,
    render: row =>
      new Date(row.createdAt).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }),
  },
  { key: "who", header: COPY.columns.who, render: row => row.staff },
  { key: "organisation", header: COPY.columns.organisation, render: row => row.organisation },
  {
    key: "opened",
    header: COPY.columns.opened,
    render: row =>
      row.opened === "scripts"
        ? COPY.whatOptions.scripts
        : row.opened === "videos"
          ? COPY.whatOptions.videos
          : row.opened,
  },
  { key: "reason", header: COPY.columns.reason, render: row => row.reason },
];

/** Opening an organisation's content needs a reason; every opening is listed. */
export const SupportPanel: React.FC = () => {
  const orgs = useGetStorypotAdminOrgsQuery();
  const log = useGetStorypotAccessLogQuery();
  const [open, opening] = useOpenStorypotContentMutation();
  const [tenantId, setTenantId] = useState("");
  const [opened, setOpened] = useState("videos");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const using = (orgs.data ?? []).filter(o => o.state !== "off");

  const submit = async () => {
    setError(null);
    setDone(null);
    try {
      const result = await open({ tenantId, opened, reason: reason.trim() }).unwrap();
      const minutes = Math.max(
        1,
        Math.round((new Date(result.expiresAt).getTime() - Date.now()) / 60000),
      );
      setDone(COPY.recorded(minutes));
      setReason("");
    } catch (e) {
      setError(staffError(e));
    }
  };

  return (
    <div className="flex flex-col gap-ds-6" data-testid="storypot-admin-support">
      <Card>
        <form
          className="flex flex-col gap-ds-3"
          noValidate
          onSubmit={event => {
            event.preventDefault();
            void submit();
          }}
        >
          <h2 className="ds-type-h4 text-ds-ink">{COPY.openTitle}</h2>
          <p className="ds-type-body-compact text-ds-ink-2">{COPY.openBody}</p>
          <div className="grid gap-ds-3 sm:grid-cols-2">
            <Field label={COPY.organisation}>
              <Select
                placeholder={COPY.choose}
                value={tenantId || undefined}
                onValueChange={setTenantId}
                disabled={orgs.isLoading}
                options={using.map(o => ({ value: o.id, label: o.name }))}
              />
            </Field>
            <Field label={COPY.what}>
              <Select
                value={opened}
                onValueChange={setOpened}
                options={[
                  { value: "videos", label: COPY.whatOptions.videos },
                  { value: "scripts", label: COPY.whatOptions.scripts },
                ]}
              />
            </Field>
          </div>
          <Field label={COPY.reason} hint={COPY.reasonHint}>
            <Textarea
              rows={2}
              maxLength={500}
              value={reason}
              onChange={event => setReason(event.target.value)}
            />
          </Field>
          {error && <InlineMessage tone="danger">{error}</InlineMessage>}
          {done && (
            <InlineMessage tone="success" title={done}>
              {COPY.nothingYet}
            </InlineMessage>
          )}
          <div>
            <Button
              type="submit"
              variant="primary"
              loading={opening.isLoading}
              disabled={!tenantId || reason.trim().length < 10}
            >
              {COPY.open}
            </Button>
          </div>
        </form>
      </Card>

      <section className="flex flex-col gap-ds-3">
        <h2 className="ds-type-h4 text-ds-ink">{COPY.logTitle}</h2>
        <LoadState loading={log.isLoading} error={log.isError} onRetry={() => void log.refetch()}>
          {log.data && log.data.length === 0 ? (
            <EmptyState title={COPY.logEmpty} description={COPY.logEmptyBody} />
          ) : (
            <Table
              caption={COPY.logTitle}
              columns={columns}
              rows={log.data ?? []}
              rowKey={row => row.id}
            />
          )}
        </LoadState>
      </section>
    </div>
  );
};

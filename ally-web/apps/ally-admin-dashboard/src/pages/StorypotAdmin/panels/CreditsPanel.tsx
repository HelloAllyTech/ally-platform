import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import {
  Button,
  Callout,
  Card,
  Dialog,
  EmptyState,
  Field,
  InlineMessage,
  Input,
  NumberField,
  Table,
  type Column,
} from "@ally-ui-mono/design-system";
import {
  useGetStorypotAdminCreditsQuery,
  useGetStorypotAdminSettingsQuery,
  useGrantStorypotCreditsMutation,
  useSaveStorypotAdminSettingMutation,
  type StorypotAdminSettings,
} from "@api";

import { STAFF_COPY, staffError } from "../copy";
import { LoadState } from "./LoadState";

const COPY = STAFF_COPY.credits;
type Prices = StorypotAdminSettings["prices"];
type Row = { id: string; name: string; balance: number; reserved: number };
const PRICE_FIELDS: (keyof Prices)[] = [
  "startingCredits",
  "finalVideo",
  "extraLanguage",
  "creditsPerAiCent",
];

/** Prices (placeholders for now) and each organisation's credits, with a way to add more. */
export const CreditsPanel: React.FC = () => {
  const settings = useGetStorypotAdminSettingsQuery();
  const orgs = useGetStorypotAdminCreditsQuery();
  const [saveSetting, saving] = useSaveStorypotAdminSettingMutation();
  const [grant, granting] = useGrantStorypotCreditsMutation();
  const [prices, setPrices] = useState<Prices | null>(null);
  const [target, setTarget] = useState<Row | null>(null);
  const [amount, setAmount] = useState<number | null>(100);
  const [note, setNote] = useState("");
  const [grantError, setGrantError] = useState<string | null>(null);

  useEffect(() => {
    if (settings.data) setPrices(settings.data.prices);
  }, [settings.data]);

  const savePrices = async () => {
    if (!prices) return;
    try {
      await saveSetting({ key: "prices", value: prices }).unwrap();
      toast.success(STAFF_COPY.common.saved);
    } catch (e) {
      toast.error(staffError(e));
    }
  };

  const submitGrant = async () => {
    if (!target) return;
    setGrantError(null);
    try {
      await grant({ tenantId: target.id, amount: amount ?? 0, note: note.trim() }).unwrap();
      toast.success(STAFF_COPY.common.saved);
      setTarget(null);
      setNote("");
    } catch (e) {
      setGrantError(staffError(e));
    }
  };

  const columns: Column<Row>[] = [
    { key: "name", header: COPY.columns.name, render: row => row.name },
    {
      key: "balance",
      header: COPY.columns.balance,
      align: "right",
      render: row => String(row.balance),
    },
    {
      key: "reserved",
      header: COPY.columns.reserved,
      align: "right",
      render: row => String(row.reserved),
    },
    {
      key: "action",
      header: COPY.columns.action,
      align: "right",
      render: row => (
        <Button variant="secondary" size="sm" onClick={() => setTarget(row)}>
          {COPY.add}
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-ds-6" data-testid="storypot-admin-credits">
      <LoadState
        loading={settings.isLoading}
        error={settings.isError}
        onRetry={() => void settings.refetch()}
      >
        {prices && (
          <Card>
            <form
              className="flex flex-col gap-ds-3"
              noValidate
              onSubmit={event => {
                event.preventDefault();
                void savePrices();
              }}
            >
              <h2 className="ds-type-h4 text-ds-ink">{COPY.pricesTitle}</h2>
              <Callout tone="warning">{COPY.placeholder}</Callout>
              <div className="grid gap-ds-3 sm:grid-cols-2">
                {PRICE_FIELDS.map(field => (
                  <Field key={field} label={COPY[field]}>
                    <NumberField
                      value={prices[field]}
                      min={0}
                      max={100000}
                      onValueChange={value =>
                        setPrices(p => (p ? { ...p, [field]: value ?? 0 } : p))
                      }
                      decrementLabel={STAFF_COPY.common.decrease}
                      incrementLabel={STAFF_COPY.common.increase}
                    />
                  </Field>
                ))}
              </div>
              <div>
                <Button type="submit" variant="primary" loading={saving.isLoading}>
                  {STAFF_COPY.common.save}
                </Button>
              </div>
            </form>
          </Card>
        )}
      </LoadState>

      <section className="flex flex-col gap-ds-3">
        <h2 className="ds-type-h4 text-ds-ink">{COPY.orgsTitle}</h2>
        <LoadState
          loading={orgs.isLoading}
          error={orgs.isError}
          onRetry={() => void orgs.refetch()}
        >
          {orgs.data && orgs.data.length === 0 ? (
            <EmptyState title={COPY.empty} description={COPY.emptyBody} />
          ) : (
            <Table
              caption={COPY.orgsTitle}
              columns={columns}
              rows={orgs.data ?? []}
              rowKey={row => row.id}
            />
          )}
        </LoadState>
      </section>

      <Dialog
        open={target !== null}
        onOpenChange={open => !open && setTarget(null)}
        title={target ? COPY.addTitle(target.name) : ""}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTarget(null)}>
              {STAFF_COPY.common.cancel}
            </Button>
            <Button
              variant="primary"
              loading={granting.isLoading}
              disabled={!amount || note.trim().length < 3}
              onClick={() => void submitGrant()}
            >
              {COPY.add}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-ds-3">
          <Field label={COPY.amount}>
            <NumberField
              value={amount}
              onValueChange={setAmount}
              min={1}
              max={100000}
              step={50}
              decrementLabel={STAFF_COPY.common.decrease}
              incrementLabel={STAFF_COPY.common.increase}
            />
          </Field>
          <Field label={COPY.note} hint={COPY.noteHint}>
            <Input maxLength={300} value={note} onChange={event => setNote(event.target.value)} />
          </Field>
          {grantError && <InlineMessage tone="danger">{grantError}</InlineMessage>}
        </div>
      </Dialog>
    </div>
  );
};

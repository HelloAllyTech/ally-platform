import React, { useEffect, useState } from "react";

import {
  OUTBOUND_PURPOSES,
  useGetContactQuery,
  useRecordContactConsentMutation,
  useUpdateContactMutation,
  type OutboundPurpose,
} from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";
import { Select, Switch } from "@components/v2";

import { refusalOf, shortDate } from "./shared";
import { fill } from "../../copy";
import { WA_B } from "../../copy/waB";

const t = WA_B.contact;

/**
 * One contact: their name, tags and other details, what they agreed to (per purpose), the
 * consent history, and the owner recording that they agreed (with how, in the owner's words) or
 * asked to stop.
 */
export const ContactSheet: React.FC<{ botId: string; contactId: string; canEdit: boolean }> = ({
  botId,
  contactId,
  canEdit,
}) => {
  const { data: contact } = useGetContactQuery({ id: botId, contactId });
  const [update, updating] = useUpdateContactMutation();
  const [record, recording] = useRecordContactConsentMutation();
  const [name, setName] = useState("");
  const [tags, setTags] = useState("");
  const [fields, setFields] = useState<[string, string][]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [purposes, setPurposes] = useState<OutboundPurpose[]>([]);
  const [how, setHow] = useState<"form" | "owner" | "in_chat">("form");
  const [statement, setStatement] = useState("");
  const [consentError, setConsentError] = useState<string | null>(null);

  useEffect(() => {
    if (!contact) return;
    setName(contact.name ?? "");
    setTags(contact.tags.join(", "));
    setFields(Object.entries(contact.customFields));
  }, [contact]);

  if (!contact) return null;

  const save = async () => {
    setNote(null);
    try {
      await update({
        id: botId,
        contactId,
        name: name.trim() || null,
        tags: tags
          .split(",")
          .map(x => x.trim())
          .filter(Boolean),
        customFields: Object.fromEntries(fields.filter(([k, v]) => k.trim() && v.trim())),
      }).unwrap();
      setNote(t.saved);
    } catch {
      setNote(t.saveFailed);
    }
  };

  const recordConsent = async (kind: "opt_in" | "opt_out") => {
    setConsentError(null);
    try {
      await record({
        id: botId,
        contactId,
        kind,
        purposes,
        how,
        ...(statement.trim() ? { statement: statement.trim() } : {}),
      }).unwrap();
      setPurposes([]);
      setStatement("");
    } catch (error) {
      setConsentError(
        refusalOf(error).errorCode === "statement_required" ? t.statementHint : t.saveFailed,
      );
    }
  };

  return (
    <div className="ally-home__stack" data-testid="wa-contact">
      <label className="ally-field">
        <span>{t.name}</span>
        <Input
          className="ally-input !w-full"
          value={name}
          disabled={!canEdit}
          onChange={e => setName(e.target.value)}
        />
      </label>
      <label className="ally-field">
        <span>{t.tags}</span>
        <Input
          className="ally-input !w-full"
          value={tags}
          disabled={!canEdit}
          onChange={e => setTags(e.target.value)}
        />
      </label>
      <fieldset className="ally-field">
        <legend>{t.fields}</legend>
        {fields.map(([key, value], index) => (
          <div key={index} className="ally-home__row">
            <Input
              className="ally-input !w-full"
              aria-label={t.fieldName}
              value={key}
              disabled={!canEdit}
              onChange={e =>
                setFields(f => f.map((pair, i) => (i === index ? [e.target.value, pair[1]] : pair)))
              }
            />
            <Input
              className="ally-input !w-full"
              aria-label={t.fieldValue}
              value={value}
              disabled={!canEdit}
              onChange={e =>
                setFields(f => f.map((pair, i) => (i === index ? [pair[0], e.target.value] : pair)))
              }
            />
          </div>
        ))}
        {canEdit && (
          <Button variant={ButtonVariant.TEXT} onClick={() => setFields(f => [...f, ["", ""]])}>
            {t.addField}
          </Button>
        )}
      </fieldset>
      {canEdit && (
        <div className="ally-home__row">
          <Button
            variant={ButtonVariant.PRIMARY}
            onClick={() => void save()}
            disabled={updating.isLoading}
          >
            {t.save}
          </Button>
          {note && (
            <span className="ally-small" role="status">
              {note}
            </span>
          )}
        </div>
      )}

      <h3 className="ally-home__group-title">{t.consentTitle}</h3>
      <ul className="ally-home__domains" data-testid="wa-contact-consent">
        {OUTBOUND_PURPOSES.map(p => (
          <li key={p}>
            <span className="ally-home__strong">{WA_B.purposes[p]}</span>{" "}
            <span className="ally-small">{WA_B.consentState[contact.consent[p]]}</span>
          </li>
        ))}
      </ul>

      {canEdit && (
        <fieldset className="ally-field" data-testid="wa-record-consent">
          <legend>{t.record}</legend>
          {OUTBOUND_PURPOSES.map(p => (
            <Switch
              key={p}
              label={WA_B.purposes[p]}
              checked={purposes.includes(p)}
              onChange={on => setPurposes(list => (on ? [...list, p] : list.filter(x => x !== p)))}
            />
          ))}
          <Select
            label={t.how}
            value={how}
            options={(["form", "owner", "in_chat"] as const).map(value => ({
              value,
              label: t.howOptions[value],
            }))}
            onChange={value => setHow(value as "form" | "owner" | "in_chat")}
          />
          <label className="ally-field">
            <span>{t.statement}</span>
            <span className="ally-field__hint">{t.statementHint}</span>
            <textarea
              className="ally-input !w-full"
              rows={2}
              value={statement}
              onChange={e => setStatement(e.target.value)}
            />
          </label>
          {consentError && (
            <p className="ally-error" role="alert">
              {consentError}
            </p>
          )}
          <div className="ally-home__row">
            <Button
              variant={ButtonVariant.PRIMARY}
              disabled={!purposes.length || recording.isLoading}
              onClick={() => void recordConsent("opt_in")}
            >
              {t.record}
            </Button>
            <Button
              variant={ButtonVariant.TERTIARY}
              disabled={!purposes.length || recording.isLoading}
              onClick={() => void recordConsent("opt_out")}
            >
              {t.recordStop}
            </Button>
          </div>
        </fieldset>
      )}

      <h3 className="ally-home__group-title">{t.historyTitle}</h3>
      {contact.consentHistory.length === 0 ? (
        <p className="ally-field__hint">{t.noHistory}</p>
      ) : (
        <ul className="ally-home__domains" data-testid="wa-consent-history">
          {contact.consentHistory.map(row => {
            const what = row.purposes.includes("*")
              ? t.everything
              : row.purposes.map(p => WA_B.purposes[p] ?? p).join(", ");
            return (
              <li key={row.id}>
                {row.purposes.length > 0 && (
                  <span className="ally-home__strong">
                    {fill(row.kind === "opt_in" ? t.optedIn : t.optedOut, { purposes: what })}
                  </span>
                )}{" "}
                <span className="ally-small">
                  {t.historyHow[row.how] ?? row.how} · {shortDate(row.createdAt)}
                </span>
                {row.statement && <div className="ally-small">“{row.statement}”</div>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

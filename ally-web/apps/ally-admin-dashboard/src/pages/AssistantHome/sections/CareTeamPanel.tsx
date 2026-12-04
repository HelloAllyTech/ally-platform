import React, { useEffect, useId, useState } from "react";

import {
  useApproveCareTeamDocumentsMutation,
  useGetCareTeamQuery,
  useSetCareTeamProcedureMutation,
} from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";

import { fill } from "../copy";
import { MD1 } from "../copy/md1";
import { Group } from "../fields";

const t = MD1.panel;

/**
 * MD1 (G1, D6, T4): a care-team assistant's clinical lead. Their approval, with their name and the
 * date, covers every document the assistant has now; a document added later waits for the next
 * one. Below it, the supervisor and crisis procedure staff are shown when they describe a client at
 * risk. Owners approve and change; everyone on the team can see it.
 */
export const CareTeamPanel: React.FC<{ botId: string; canManage: boolean }> = ({
  botId,
  canManage,
}) => {
  const { data } = useGetCareTeamQuery(botId);
  const [approve, approving] = useApproveCareTeamDocumentsMutation();
  const [saveProcedure, saving] = useSetCareTeamProcedureMutation();
  const [name, setName] = useState("");
  const [ticked, setTicked] = useState(false);
  const [procedure, setProcedure] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const nameId = useId();
  const procedureId = useId();

  useEffect(() => {
    if (data) {
      setName(current => current || data.clinicalLead?.name || "");
      setProcedure(data.procedure ?? "");
    }
  }, [data]);

  if (!data) return null;
  const date = data.approval ? new Date(data.approval.at).toLocaleDateString() : "";
  const failed = (error: unknown) => {
    const reason = (error as { data?: { message?: unknown } })?.data?.message;
    setNote({ ok: false, text: typeof reason === "string" && reason ? reason : t.failed });
  };

  return (
    <Group title={t.title} hint={t.hint} testId="care-team-panel">
      <p className="ally-body">
        {data.clinicalLead ? fill(t.lead, { name: data.clinicalLead.name }) : t.noLead}
      </p>
      <p className="ally-body" data-testid="care-team-approval">
        {data.approval ? fill(t.approved, { name: data.approval.name, date }) : t.notApproved}
      </p>
      {data.approval && data.waiting > 0 && (
        <p className="ally-note ally-note--warn" data-testid="care-team-waiting">
          {fill(t.waiting, { n: data.waiting })}
        </p>
      )}

      {data.documents.length > 0 ? (
        <>
          <h3 className="ally-home__group-title">{t.documentsLabel}</h3>
          <ul className="ally-home__rules" data-testid="care-team-documents">
            {data.documents.map(doc => (
              <li key={doc.id}>
                {doc.title}{" "}
                <span className={`ally-badge${doc.approved ? "" : " ally-badge--muted"}`}>
                  {doc.approved ? t.approvedBadge : t.waitingBadge}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="ally-field__hint">{t.noDocuments}</p>
      )}

      {canManage && data.documents.length > 0 && (data.waiting > 0 || !data.approval) && (
        <form
          onSubmit={async event => {
            event.preventDefault();
            setNote(null);
            try {
              await approve({ chatbotId: botId, name: name.trim() }).unwrap();
              setTicked(false);
              setNote({ ok: true, text: t.saved });
            } catch (error) {
              failed(error);
            }
          }}
        >
          <label className="ally-field__label" htmlFor={nameId}>
            {t.nameLabel}
          </label>
          <Input
            id={nameId}
            className="ally-input"
            value={name}
            maxLength={120}
            onChange={event => setName(event.target.value)}
          />
          <label className="ally-home__choice">
            <Input
              className="!h-4 !w-4"
              type="checkbox"
              checked={ticked}
              onChange={event => setTicked(event.target.checked)}
              data-testid="care-team-tick"
            />
            <span>{t.tick}</span>
          </label>
          <Button
            type="submit"
            variant={ButtonVariant.PRIMARY}
            disabled={!ticked || !name.trim() || approving.isLoading}
          >
            {approving.isLoading ? t.approving : t.approve}
          </Button>
        </form>
      )}

      <form
        onSubmit={async event => {
          event.preventDefault();
          setNote(null);
          try {
            await saveProcedure({ chatbotId: botId, procedure }).unwrap();
            setNote({ ok: true, text: t.saved });
          } catch (error) {
            failed(error);
          }
        }}
      >
        <label className="ally-field__label" htmlFor={procedureId}>
          {t.procedureLabel}
        </label>
        <p className="ally-field__hint">{t.procedureHint}</p>
        <textarea
          id={procedureId}
          className="ally-input"
          value={procedure}
          maxLength={500}
          rows={3}
          disabled={!canManage}
          onChange={event => setProcedure(event.target.value)}
        />
        {canManage && (
          <Button type="submit" variant={ButtonVariant.SECONDARY} disabled={saving.isLoading}>
            {t.save}
          </Button>
        )}
      </form>
      {note && (
        <p
          className={note.ok ? "ally-field__hint" : "ally-error"}
          role={note.ok ? "status" : "alert"}
        >
          {note.text}
        </p>
      )}
    </Group>
  );
};

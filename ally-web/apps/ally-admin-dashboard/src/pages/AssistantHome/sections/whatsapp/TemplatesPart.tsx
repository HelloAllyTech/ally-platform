import React, { useState } from "react";

import {
  useGetMessageTemplatesQuery,
  useSyncMessageTemplatesMutation,
  type MessageTemplate,
  type TemplateStatus,
} from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";
import { StatusPill, type StatusTone } from "@components/v2";

import { AutomaticMessages } from "./AutomaticMessages";
import { refusalOf } from "./shared";
import { TemplateForm } from "./TemplateForm";
import { fill } from "../../copy";
import { WA_B } from "../../copy/waB";
import { Group } from "../../fields";
import { Sheet } from "../../ui/Sheet";

const t = WA_B.templates;

const TONE: Record<TemplateStatus, StatusTone> = {
  draft: "neutral",
  pending: "new",
  approved: "done",
  rejected: "stopped",
  paused: "stopped",
  disabled: "stopped",
};

/** The health safety packs: their reminders say only the time and place. */
const HEALTH_PACKS = new Set(["medical", "pharmacy", "mental_health"]);

/**
 * WA-B §1: Channels → WhatsApp templates. The templates on the assistant's WhatsApp number, with
 * Meta's status (and its reason for a rejection); "Get from Meta" syncs them; editors write, edit
 * and send them for approval. The automatic messages that use them sit below.
 */
export const TemplatesPart: React.FC<{
  botId: string;
  canEdit: boolean;
  safetyPack?: string | null;
}> = ({ botId, canEdit, safetyPack }) => {
  const { data, isLoading, isError } = useGetMessageTemplatesQuery(botId);
  const [sync, syncing] = useSyncMessageTemplatesMutation();
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [editing, setEditing] = useState<MessageTemplate | "new" | null>(null);
  const health = HEALTH_PACKS.has(String(safetyPack ?? ""));

  const runSync = async () => {
    setSyncNote(null);
    try {
      await sync(botId).unwrap();
      setSyncNote(t.synced);
    } catch (error) {
      setSyncNote(
        refusalOf(error).errorCode === "no_whatsapp_number" ? WA_B.noNumber : t.syncFailed,
      );
    }
  };

  const templates = data ?? [];
  return (
    <div className="ally-home__stack" data-testid="wa-templates">
      <Group title={t.title} hint={t.hint}>
        {canEdit && (
          <div className="ally-home__row">
            <Button
              variant={ButtonVariant.TERTIARY}
              onClick={() => void runSync()}
              disabled={syncing.isLoading}
              data-testid="wa-sync"
            >
              {syncing.isLoading ? t.syncing : t.sync}
            </Button>
            <Button
              variant={ButtonVariant.PRIMARY}
              onClick={() => setEditing("new")}
              data-testid="wa-template-new"
            >
              {t.add}
            </Button>
          </div>
        )}
        {syncNote && (
          <p className="ally-small" role="status">
            {syncNote}
          </p>
        )}
        {isError ? (
          <p className="ally-error" role="alert">
            {t.loadFailed}
          </p>
        ) : isLoading ? null : templates.length === 0 ? (
          <p className="ally-field__hint">{t.empty}</p>
        ) : (
          <table className="ally-table" data-testid="wa-template-table">
            <thead>
              <tr>
                <th scope="col">{t.columns.name}</th>
                <th scope="col">{t.columns.language}</th>
                <th scope="col">{t.columns.category}</th>
                <th scope="col">{t.columns.status}</th>
                {canEdit && <th scope="col" aria-label={t.edit} />}
              </tr>
            </thead>
            <tbody>
              {templates.map(template => (
                <tr key={template.id} data-testid="wa-template-row">
                  <td>
                    <span className="ally-home__strong">{template.name}</span>
                    {template.status === "rejected" && template.rejectedReason && (
                      <div className="ally-small">
                        {fill(t.rejectedBecause, { reason: template.rejectedReason })}
                      </div>
                    )}
                  </td>
                  <td>{template.language}</td>
                  <td>{t.category[template.category]}</td>
                  <td>
                    <StatusPill label={t.status[template.status]} tone={TONE[template.status]} />
                  </td>
                  {canEdit && (
                    <td>
                      <Button variant={ButtonVariant.TEXT} onClick={() => setEditing(template)}>
                        {t.edit}
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Group>

      <AutomaticMessages botId={botId} canEdit={canEdit} />

      {editing && (
        <Sheet
          label={
            editing === "new"
              ? WA_B.templateForm.newTitle
              : fill(WA_B.templateForm.editTitle, { name: editing.name })
          }
          onClose={() => setEditing(null)}
          testId="wa-template-sheet"
        >
          <TemplateForm
            botId={botId}
            template={editing === "new" ? undefined : editing}
            health={health}
            onDone={() => setEditing(null)}
          />
        </Sheet>
      )}
    </div>
  );
};

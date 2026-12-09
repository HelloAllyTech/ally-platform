import React, { useCallback } from "react";

import {
  useGetAssistantConfigQuery,
  useSaveAssistantConfigFieldMutation,
  useSetAssistantCostLockMutation,
} from "@api";
import { Button, Skeleton, Switch } from "@components/v2";
import type { AssistantConfigField, AssistantConfigGroup, AssistantConfigSnapshot } from "@types";

import { WS } from "./copy";
import { LeverField } from "./LeverField";
import { Help, RegistryField, SaveOutcome } from "./RegistryField";
import { AlwaysReadPicker } from "./session/AlwaysReadPicker";
import { SessionEditor } from "./session/SessionEditor";

const F = WS.form;

export const FORM_GROUPS: AssistantConfigGroup[] = [
  "personality",
  "answering",
  "knowledge",
  "safety",
  "channels",
  "settings",
];

interface ApiFailure {
  status?: number;
  data?: { errorCode?: string; message?: string; details?: { value?: unknown; version?: string } };
}

/** A save's error as the field needs it. */
export const outcomeOfError = (error: unknown): SaveOutcome => {
  const e = (error ?? {}) as ApiFailure;
  const code = e.data?.errorCode;
  if (code === "stale_field" && e.data?.details?.version) {
    return { status: "stale", value: e.data.details.value, version: e.data.details.version };
  }
  if (code === "confirm_required") return { status: "confirm" };
  if (code === "cost_locked") return { status: "refused", message: F.costLocked };
  if (code === "author_only") return { status: "refused", message: F.authorOnly };
  if (e.data?.message && (e.status === 400 || e.status === 403 || e.status === 409)) {
    return { status: "refused", message: e.data.message };
  }
  return { status: "failed" };
};

/** Why a field can't be changed by this person, or null. */
export const disabledReasonOf = (
  field: AssistantConfigField,
  snapshot: AssistantConfigSnapshot,
  canEdit: boolean,
): string | null => {
  if (field.readOnly) return field.readOnly;
  if (!canEdit) return F.viewOnly;
  if (field.role === "author" && !snapshot.isAuthor) return F.authorOnly;
  if (field.costRaising && snapshot.costLocked && !snapshot.isAuthor) return F.costLocked;
  return null;
};

/**
 * The workspace form (book plan P6, story F1): every setting the config registry knows, grouped
 * into personality, answering, knowledge, safety, channels and settings, each written through the
 * same registry as the copilot (role checks, the Author's cost lock, versions, confirm-first and
 * "Waiting to go live" all apply on the server). Knowledge has a slot that the knowledge book
 * screens (P3) fill; until then the caller passes today's sources list.
 */
export const RegistryForm: React.FC<{
  chatbotId: string;
  canEdit: boolean;
  /** The knowledge section's content (P3's knowledge book fills this slot). */
  knowledge?: React.ReactNode;
  /** "Before you go live" (shown until the assistant is live). */
  goLive?: React.ReactNode;
  /** Put focus on a field: from a change chip, or a field the copilot named. */
  focus?: { field: string; n: number } | null;
  /** OX1 §1: only these groups (one navigator section); the jump links hide for a single group. */
  groups?: AssistantConfigGroup[];
  /** Only these registry fields. */
  fields?: string[];
  /** Never these registry fields. */
  omit?: string[];
}> = ({ chatbotId, canEdit, knowledge, goLive, focus, groups: only, fields: pick, omit }) => {
  const config = useGetAssistantConfigQuery(chatbotId);
  const [saveField] = useSaveAssistantConfigFieldMutation();
  const [setCostLock, costLockState] = useSetAssistantCostLockMutation();

  const save = useCallback(
    async (
      field: string,
      value: unknown,
      version: string,
      confirmed?: boolean,
    ): Promise<SaveOutcome> => {
      try {
        const result = await saveField({ chatbotId, field, value, version, confirmed }).unwrap();
        return { status: "saved", version: result.version ?? "", value: result.after };
      } catch (error) {
        return outcomeOfError(error);
      }
    },
    [chatbotId, saveField],
  );

  if (config.isLoading) {
    return (
      <div className="ally-ws__form" aria-busy="true" aria-label={F.loading}>
        <Skeleton />
      </div>
    );
  }
  const snapshot = config.data;
  if (!snapshot) {
    return (
      <div className="ally-ws__form" role="alert">
        <p className="ally-error">{F.loadFailed}</p>
        <Button variant="ghost" onClick={() => void config.refetch()}>
          {F.retry}
        </Button>
      </div>
    );
  }

  const shown = (f: AssistantConfigField) =>
    (!pick || pick.includes(f.name)) && !(omit ?? []).includes(f.name);
  const groups = FORM_GROUPS.filter(group => !only || only.includes(group)).map(group => ({
    group,
    fields: snapshot.fields.filter(f => f.group === group && shown(f)),
  }));
  // One navigator section: the centre's head already names it.
  const single = Boolean(only) && groups.length === 1;
  const sectionIds = [...groups.map(g => g.group), ...(goLive && !snapshot.live ? ["goLive"] : [])];

  return (
    <div className="ally-ws__form" role="form" aria-label={F.label} data-testid="registry-form">
      {!only && sectionIds.length > 1 && (
        <nav className="ally-ws__jump" aria-label={F.jump}>
          {sectionIds.map(id => (
            <a key={id} className="ally-ws__jump-link" href={`#ws-section-${id}`}>
              {F.sections[id]}
            </a>
          ))}
        </nav>
      )}

      {groups.map(({ group, fields }) => (
        <section
          key={group}
          id={`ws-section-${group}`}
          className="ally-ws__section"
          aria-labelledby={`ws-heading-${group}`}
        >
          <h3
            className={`ally-ws__section-title${single ? " ally-sr-only" : ""}`}
            id={`ws-heading-${group}`}
          >
            {F.sections[group]}
          </h3>
          {group === "settings" && snapshot.isAuthor && canEdit && (
            <div className="ally-ws__lock">
              <Switch
                label={F.costLock}
                checked={snapshot.costLocked}
                disabled={costLockState.isLoading}
                onChange={locked => void setCostLock({ chatbotId, locked })}
              />
              <Help text={F.costLockHint} />
            </div>
          )}
          {group === "knowledge" && knowledge && (
            <div className="ally-ws__slot" data-testid="workspace-knowledge-slot">
              {knowledge}
            </div>
          )}
          {fields.map(field => {
            const disabledReason = disabledReasonOf(field, snapshot, canEdit);
            // SS1 S11: the guided session and its always-read documents get their own controls.
            if (field.name === "session") {
              return (
                <SessionEditor
                  key={field.name}
                  chatbotId={chatbotId}
                  field={field}
                  disabledReason={disabledReason}
                  save={(value, version) => save(field.name, value, version)}
                  isOwner={snapshot.isAuthor}
                />
              );
            }
            if (field.name === "alwaysRead") {
              return (
                <AlwaysReadPicker
                  key={field.name}
                  chatbotId={chatbotId}
                  field={field}
                  disabledReason={disabledReason}
                  save={(value, version) => save(field.name, value, version)}
                />
              );
            }
            // Good Bots phase 1: a lever merged from several settings, edited part by part.
            if (field.form?.length) {
              return (
                <LeverField
                  key={field.name}
                  field={field}
                  disabledReason={disabledReason}
                  save={(value, version, confirmed) => save(field.name, value, version, confirmed)}
                  focusRequest={focus?.field === field.name ? focus.n : undefined}
                />
              );
            }
            return (
              <RegistryField
                key={field.name}
                field={field}
                disabledReason={disabledReason}
                save={(value, version, confirmed) => save(field.name, value, version, confirmed)}
                focusRequest={focus?.field === field.name ? focus.n : undefined}
              />
            );
          })}
        </section>
      ))}

      {goLive && !snapshot.live && (
        <section
          id="ws-section-goLive"
          className="ally-ws__section"
          aria-labelledby="ws-heading-goLive"
        >
          <h3 className="ally-ws__section-title" id="ws-heading-goLive">
            {F.sections.goLive}
          </h3>
          {goLive}
        </section>
      )}
    </div>
  );
};

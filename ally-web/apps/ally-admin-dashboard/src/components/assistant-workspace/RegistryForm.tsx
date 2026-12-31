import React, { useCallback } from "react";

import { Button, Skeleton, Switch } from "@ally-ui-mono/design-system";
import {
  useGetAssistantConfigQuery,
  useGetAssistantRulesQuery,
  useSaveAssistantConfigFieldMutation,
  useSetAssistantCostLockMutation,
} from "@api";
import type { AssistantConfigField, AssistantConfigSnapshot } from "@types";

import { WS } from "./copy";
import { FollowUpsPreview } from "./followUps/FollowUpsPreview";
import { formGroups } from "./formGroups";
import { LeverField } from "./LeverField";
import { Help, RegistryField, SaveOutcome } from "./RegistryField";
import { AlwaysReadPicker } from "./session/AlwaysReadPicker";
import { SessionEditor } from "./session/SessionEditor";
import { InstructionsExtras, useInstructionCheck } from "./te1/Instructions";
import { OwnRules, OwnRulesCount } from "./te1/OwnRules";

const F = WS.form;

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
  // Good Bots phase 5: a practice character the safety check refused (422), or couldn't check (503).
  if (
    e.data?.message &&
    (code === "safety_conflict" || code === "check_unavailable") &&
    (e.status === 422 || e.status === 503)
  ) {
    return { status: "refused", message: e.data.message };
  }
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
 * The workspace form (book plan P6, story F1; Good Bots phase 2): every setting the config registry
 * knows, in the lever catalogue's eight groups, in order, each under its name and the one question
 * it answers. Every field is written through the same registry as the copilot (role checks, the
 * Author's cost lock, versions, confirm-first and "Waiting to go live" all apply on the server).
 * A group with nothing to show in this good bot is left out. Knowledge has a slot that the
 * knowledge book fills (or the caller's sources list); Running it holds the Author's cost lock.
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
  /**
   * OX1 §1: only these groups (one navigator section); the jump links hide for a single group.
   * Today's group names, or the older six, which land on the group that now holds them.
   */
  groups?: string[];
  /** Only these registry fields. */
  fields?: string[];
  /** Never these registry fields. */
  omit?: string[];
  /** Opens another navigator section (Answers' "See and change them" → Conversations). */
  openGroup?: (id: string) => void;
}> = ({
  chatbotId,
  canEdit,
  knowledge,
  goLive,
  focus,
  groups: only,
  fields: pick,
  omit,
  openGroup,
}) => {
  const config = useGetAssistantConfigQuery(chatbotId);
  // TE1: the instruction check at save, and the owner's rules (both absent while Ally's switch is off).
  const instructions = useInstructionCheck(chatbotId);
  const rules = useGetAssistantRulesQuery(chatbotId);
  const rulesShown = Boolean(rules.data);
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
        <p className="ally-error-gap ds-type-caption text-ds-danger">{F.loadFailed}</p>
        <Button variant="ghost" onClick={() => void config.refetch()}>
          {F.retry}
        </Button>
      </div>
    );
  }

  const costLock = snapshot.isAuthor && canEdit;
  const groups = formGroups(
    snapshot,
    { groups: only, fields: pick, omit },
    { knowledge: Boolean(knowledge), running: costLock, conversations: rulesShown },
  );
  const goLiveShown = Boolean(goLive) && !snapshot.live;
  // One navigator section: the centre's head already names it and asks its question.
  const single = Boolean(only) && groups.length === 1;
  const jumps = [
    ...groups.map(g => ({ id: g.info.id, label: g.info.label })),
    ...(goLiveShown ? [{ id: "goLive", label: F.goLive }] : []),
  ];

  return (
    <div className="ally-ws__form" role="form" aria-label={F.label} data-testid="registry-form">
      {!only && jumps.length > 1 && (
        <nav className="ally-ws__jump" aria-label={F.jump}>
          {jumps.map(({ id, label }) => (
            <a key={id} className="ally-ws__jump-link" href={`#ws-section-${id}`}>
              {label}
            </a>
          ))}
        </nav>
      )}

      {!groups.length && !goLiveShown && <p className="ally-ws__hint">{WS.nav.empty}</p>}

      {groups.map(({ info: { id: group, label, question }, fields }) => (
        <section
          key={group}
          id={`ws-section-${group}`}
          className="ally-ws__section"
          aria-labelledby={`ws-heading-${group}`}
          data-group={group}
        >
          <h3
            className={`ally-ws__section-title${single ? " sr-only" : ""}`}
            id={`ws-heading-${group}`}
          >
            {label}
          </h3>
          {!single && <p className="ally-ws__section-question">{question}</p>}
          {group === "running" && costLock && (
            <div className="ally-ws__lock">
              <Switch
                label={F.costLock}
                checked={snapshot.costLocked}
                disabled={costLockState.isLoading}
                onCheckedChange={locked => void setCostLock({ chatbotId, locked })}
              />
              <Help text={F.costLockHint} />
            </div>
          )}
          {group === "knowledge" && knowledge && (
            <div className="ally-ws__slot" data-testid="workspace-knowledge-slot">
              {knowledge}
            </div>
          )}
          {group === "conversations" && rulesShown && (
            <OwnRules
              chatbotId={chatbotId}
              canEdit={canEdit}
              session={snapshot.fields.some(f => f.name === "purpose" && f.value === "session")}
            />
          )}
          {fields.map(field => {
            const disabledReason = disabledReasonOf(field, snapshot, canEdit);
            // TE1: the bot's instructions are checked at save, with what they can and can't do.
            if (field.name === "instructions") {
              return (
                <div key={field.name}>
                  <RegistryField
                    field={field}
                    disabledReason={disabledReason}
                    save={(value, version, confirmed) =>
                      instructions.guard(value, () => save(field.name, value, version, confirmed))
                    }
                    focusRequest={focus?.field === field.name ? focus.n : undefined}
                  />
                  <InstructionsExtras chatbotId={chatbotId} notes={instructions.notes} />
                </div>
              );
            }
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
                  practice={snapshot.practiceSteps === true}
                  orgName={snapshot.orgName}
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
              const lever = (
                <LeverField
                  key={field.name}
                  field={field}
                  disabledReason={disabledReason}
                  save={(value, version, confirmed) => save(field.name, value, version, confirmed)}
                  focusRequest={focus?.field === field.name ? focus.n : undefined}
                />
              );
              // Good Bots phase 5: what the follow-ups send, and when, beside the setting.
              if (field.name === "followUps") {
                return (
                  <div key={field.name} className="ally-ws__beside">
                    {lever}
                    <FollowUpsPreview chatbotId={chatbotId} value={field.value} />
                  </div>
                );
              }
              return lever;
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
          {group === "answers" && rulesShown && (
            <OwnRulesCount
              chatbotId={chatbotId}
              open={
                openGroup
                  ? () => openGroup("conversations")
                  : () => {
                      window.location.hash = "ws-section-conversations";
                    }
              }
            />
          )}
        </section>
      ))}

      {goLiveShown && (
        <section
          id="ws-section-goLive"
          className="ally-ws__section"
          aria-labelledby="ws-heading-goLive"
        >
          <h3 className="ally-ws__section-title" id="ws-heading-goLive">
            {F.goLive}
          </h3>
          {goLive}
        </section>
      )}
    </div>
  );
};

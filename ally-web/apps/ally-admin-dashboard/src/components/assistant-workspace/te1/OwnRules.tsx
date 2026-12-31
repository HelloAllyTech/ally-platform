import React, { useState } from "react";

import { Button, Tag } from "@ally-ui-mono/design-system";
import {
  useGetAssistantPlanQuery,
  useGetAssistantRulesQuery,
  useGetUserListsQuery,
  useSetAssistantRuleOnMutation,
} from "@api";
import type { AssistantRule } from "@api";

import { TE1_COPY, TE1_REUSED } from "./copy";
import { fillIn, rich } from "./rich";

import "./te1.css";

const R = TE1_COPY.rules;

/** Who a rule is for, and where it came from: "For the whole bot · from the template". */
export const ruleLabel = (rule: AssistantRule, listName: (key: string) => string): string => {
  const scope =
    "list" in rule.scope ? fillIn(R.scopeList, { list: listName(rule.scope.list) }) : R.scopeBot;
  return `${scope} · ${rule.origin ? R.fromTemplate : R.yours}`;
};

/**
 * TE1 phase 1 (TEXTS-TE1 §5, the top table): the good bot's own rules as plain sentences, who
 * each is for, whether it came from the template, and On or Off. Writing a new rule comes later.
 * The rules route answers 404 while Ally's switch is off (production): then this draws nothing.
 * FX15 N9: on a session bot it says rules don't change the session's steps.
 */
export const OwnRules: React.FC<{ chatbotId: string; canEdit: boolean; session?: boolean }> = ({
  chatbotId,
  canEdit,
  session = false,
}) => {
  const rules = useGetAssistantRulesQuery(chatbotId);
  const { data: plan } = useGetAssistantPlanQuery(chatbotId);
  const { data: lists } = useGetUserListsQuery(chatbotId, { skip: !rules.data?.length });
  const [setOn, setOnState] = useSetAssistantRuleOnMutation();
  const [failed, setFailed] = useState<string | null>(null);

  if (!rules.data) return null;
  const listName = (key: string) => lists?.find(l => l.key === key)?.name ?? key;

  const toggle = async (rule: AssistantRule) => {
    setFailed(null);
    try {
      await setOn({ id: chatbotId, key: rule.key, on: !rule.on }).unwrap();
    } catch {
      setFailed(rule.key);
    }
  };

  return (
    <div className="ally-rules" data-testid="own-rules" data-block="own-rules">
      <h4 className="ds-type-label text-ds-muted">{R.title}</h4>
      <p className="ds-type-body-compact text-ds-muted">{R.intro}</p>
      {plan?.not_on && (
        <p className="ds-type-body-compact text-ds-muted ally-rules__note" role="note">
          {rich(R.notOn)}
        </p>
      )}
      {session && (
        <p
          className="ds-type-body-compact text-ds-muted ally-rules__note"
          role="note"
          data-testid="own-rules-session"
        >
          {R.session}
        </p>
      )}
      {rules.data.map(rule => (
        <div className="ally-rules__item" key={rule.key} data-testid={`rule-${rule.key}`}>
          <p className="ally-rules__scope">{ruleLabel(rule, listName)}</p>
          <p className="ds-type-body text-ds-ink-2">{rule.plan || rule.text}</p>
          <div className="ally-rules__meta">
            <Tag tone={rule.on ? "success" : "neutral"}>{rule.on ? R.on : R.off}</Tag>
            {canEdit && (
              <Button
                variant="ghost"
                disabled={setOnState.isLoading}
                onClick={() => void toggle(rule)}
              >
                {rule.on ? R.turnOff : R.turnOn}
              </Button>
            )}
          </div>
          {failed === rule.key && (
            <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
              {TE1_REUSED.saveFailed}
            </p>
          )}
        </div>
      ))}
    </div>
  );
};

/** Under Answers (TEXTS-TE1 §4): "{n} rules." and the way to them. Nothing while there are none. */
export const OwnRulesCount: React.FC<{ chatbotId: string; open: () => void }> = ({
  chatbotId,
  open,
}) => {
  const { data } = useGetAssistantRulesQuery(chatbotId);
  if (!data?.length) return null;
  return (
    <p className="ds-type-body-compact text-ds-muted" data-testid="own-rules-count">
      {fillIn(TE1_COPY.answers.ownRulesCount, { n: data.length })}{" "}
      <Button variant="ghost" onClick={open}>
        {TE1_COPY.answers.ownRulesOpen}
      </Button>
    </p>
  );
};

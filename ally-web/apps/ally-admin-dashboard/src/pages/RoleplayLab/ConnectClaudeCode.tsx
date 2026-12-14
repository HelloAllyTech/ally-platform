import React, { useState } from "react";

import { toast } from "sonner";

import { Button, Tag, TextInput } from "@ally-ui-mono/ui-shared";
import {
  useCreateRoleplayLabAgentKeyMutation,
  useGetRoleplayLabAgentKeysQuery,
  useRevokeRoleplayLabAgentKeyMutation,
} from "@api";
import { ApiEndpoints, en } from "@constants";
import { formatRelativeTime } from "@utils";

import { copyToClipboard } from "./CopyRef";
import { connectSnippet, KEY_PLACEHOLDER, LAB_CONNECT_TARGETS } from "./labRuns";
import { mcpEndpoint, testConnection } from "../ContextLibrary/insightsFormat";

import type { LabConnectTarget } from "./labRuns";
import type { ConnectionOutcome } from "../ContextLibrary/insightsFormat";

/** The Lab's MCP address, as Claude Code must call it (the API's own origin). */
const labMcpUrl = (): string =>
  mcpEndpoint(
    import.meta.env.VITE_API_BASE_URL,
    typeof window === "undefined" ? "http://localhost" : window.location.origin,
    ApiEndpoints.ROLEPLAY_LAB.MCP,
  );

/**
 * Connect Claude Code to the Lab: create a read-only `rlk_` key (shown once), paste one command,
 * test it. Claude Code then reads runs and feedback, without names, through the Lab's MCP.
 */
export const ConnectClaudeCode: React.FC = () => {
  const t = en.roleplayLab.connect;
  const [url] = useState(labMcpUrl);
  const [label, setLabel] = useState("");
  const [canWrite, setCanWrite] = useState(false);
  const [fresh, setFresh] = useState<{ label: string; key: string } | null>(null);
  const [target, setTarget] = useState<LabConnectTarget>("claude-code");
  const [testing, setTesting] = useState(false);
  const [outcome, setOutcome] = useState<ConnectionOutcome | null>(null);
  const [create, { isLoading: creating }] = useCreateRoleplayLabAgentKeyMutation();

  const onCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = label.trim();
    if (!name) return;
    try {
      const result = await create({
        label: name,
        ...(canWrite ? { scope: "write" as const } : {}),
      }).unwrap();
      setLabel("");
      setCanWrite(false);
      setFresh({ label: name, key: result.key });
      setOutcome(null);
    } catch {
      toast.error(t.createFailed);
    }
  };

  const onTest = async () => {
    if (!fresh) return;
    setTesting(true);
    setOutcome(null);
    try {
      setOutcome(await testConnection(url, fresh.key));
    } finally {
      setTesting(false);
    }
  };

  const snippet = connectSnippet(target, url, fresh?.key ?? KEY_PLACEHOLDER);
  const stepTitle = "text-sm font-semibold text-typography-900";
  return (
    <div className="flex max-w-[80ch] flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-sm text-typography-700">{t.intro}</p>
        <p className="text-sm text-typography-500">{t.privacy}</p>
      </div>

      <section className="flex flex-col gap-2" aria-label={t.stepCreate}>
        <h2 className={stepTitle}>{t.stepCreate}</h2>
        <p className="text-xs text-typography-600">{t.stepCreateHelp}</p>
        {fresh ? (
          <div
            role="status"
            className="flex flex-col gap-2 rounded border border-amber-300 bg-amber-50 p-3"
          >
            <p className="text-sm font-semibold text-typography-900">
              {t.newKeyHeading(fresh.label)}
            </p>
            <p className="text-xs text-amber-800">{t.keyWarning}</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all bg-white px-3 py-2 font-mono text-xs">
                {fresh.key}
              </code>
              <Button kind="tertiary" size="sm" onClick={() => void copyToClipboard(fresh.key)}>
                {en.roleplayLab.copy("key")}
              </Button>
            </div>
            <div>
              <Button
                kind="ghost"
                size="sm"
                onClick={() => {
                  setFresh(null);
                  setOutcome(null);
                }}
              >
                {t.done}
              </Button>
            </div>
          </div>
        ) : (
          <form className="flex flex-wrap items-end gap-2" onSubmit={event => void onCreate(event)}>
            <TextInput
              id="roleplay-lab-key-label"
              labelText={t.keyLabel}
              placeholder={t.keyPlaceholder}
              size="md"
              maxLength={80}
              value={label}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setLabel(event.target.value)
              }
            />
            <label
              className="inline-flex items-center gap-1.5 pb-2 text-xs text-typography-700"
              title={t.writeScopeHelp}
            >
              <input
                type="checkbox"
                checked={canWrite}
                onChange={event => setCanWrite(event.target.checked)}
              />
              {t.writeScope}
            </label>
            <Button kind="tertiary" size="md" type="submit" disabled={!label.trim() || creating}>
              {creating ? t.creatingKey : t.createKey}
            </Button>
          </form>
        )}
      </section>

      <section className="flex flex-col gap-2" aria-label={t.stepAdd}>
        <h2 className={stepTitle}>{t.stepAdd}</h2>
        {!fresh && <p className="text-xs text-typography-600">{t.stepAddNoKey}</p>}
        <div role="tablist" aria-label={t.stepAdd} className="flex flex-wrap gap-1">
          {LAB_CONNECT_TARGETS.map(item => (
            <Button
              key={item}
              role="tab"
              aria-selected={target === item}
              kind={target === item ? "primary" : "tertiary"}
              size="sm"
              onClick={() => setTarget(item)}
            >
              {t.targets[item]}
            </Button>
          ))}
        </div>
        <div role="tabpanel" className="flex flex-col gap-2">
          {t.targetHelp[target].map(line => (
            <p key={line} className="text-xs text-typography-700">
              {line}
            </p>
          ))}
          <div className="flex items-start gap-2">
            <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-all rounded bg-gray-50 px-3 py-2 font-mono text-xs text-typography-900">
              {snippet}
            </pre>
            <Button kind="tertiary" size="sm" onClick={() => void copyToClipboard(snippet)}>
              {en.roleplayLab.copy("command")}
            </Button>
          </div>
          {fresh && (
            <div className="flex flex-wrap items-center gap-3">
              <Button kind="tertiary" size="sm" disabled={testing} onClick={() => void onTest()}>
                {testing ? t.testing : t.test}
              </Button>
              {outcome && (
                <p
                  role="status"
                  className={
                    outcome === "reachable"
                      ? "text-xs text-green-700"
                      : "text-xs text-destructive-700"
                  }
                >
                  {t.outcomes[outcome]}
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      <KeysList />
    </div>
  );
};

const KeysList: React.FC = () => {
  const t = en.roleplayLab.connect;
  const { data, isLoading } = useGetRoleplayLabAgentKeysQuery();
  const [revoke] = useRevokeRoleplayLabAgentKeyMutation();
  const keys = data?.keys ?? [];

  const onRevoke = async (id: string) => {
    try {
      await revoke(id).unwrap();
    } catch {
      toast.error(t.revokeFailed);
    }
  };

  return (
    <section className="flex flex-col gap-2" aria-label={t.keysTitle}>
      <h2 className="text-sm font-semibold text-typography-900">{t.keysTitle}</h2>
      {isLoading ? null : keys.length === 0 ? (
        <p className="text-xs text-typography-500">{t.keysEmpty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-light rounded border border-border-light">
          {keys.map(key => (
            <li
              key={key.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
            >
              <div>
                <p className="text-sm text-typography-900">
                  {key.label}{" "}
                  <span className="text-xs text-typography-500">
                    · {key.scope === "write" ? t.scopeWrite : t.scopeRead}
                  </span>
                </p>
                <p className="text-xs text-typography-500">
                  {t.keyMeta(key.keyPrefix, key.owner?.name ?? en.roleplayLab.runs.formerUser)}
                  {" · "}
                  {key.lastUsedAt ? t.lastUsed(formatRelativeTime(key.lastUsedAt)) : t.neverUsed}
                </p>
              </div>
              {key.revokedAt ? (
                <Tag type="gray" size="sm">
                  {t.revoked}
                </Tag>
              ) : (
                <Button kind="danger--ghost" size="sm" onClick={() => void onRevoke(key.id)}>
                  {t.revoke}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

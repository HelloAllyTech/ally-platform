import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { Button } from "@ally-ui-mono/design-system";
import {
  useCreateAllyMcpKeyMutation,
  useGetAllyMcpKeysQuery,
  useGetAllyMcpToolsetsQuery,
  useRevokeAllyMcpKeyMutation,
} from "@api";
import type { AllyMcpKey, AllyMcpToolsetId } from "@api";
import { Checkbox, Tag, TextInput } from "@components/design-system-v2/adapters/Controls";
import { ApiEndpoints, en } from "@constants";
import { formatDate, formatRelativeTime } from "@utils";

import { ALLY_CONNECT_TARGETS, connectSnippet, KEY_PLACEHOLDER } from "./connectSnippets";
import { mcpEndpoint, testConnection } from "../ContextLibrary/insightsFormat";

import type { AllyConnectTarget } from "./connectSnippets";
import type { ConnectionOutcome } from "../ContextLibrary/insightsFormat";

/** The Ally MCP's address, as Claude Code must call it (the API's own origin). */
const allyMcpUrl = (): string =>
  mcpEndpoint(
    import.meta.env.VITE_API_BASE_URL,
    typeof window === "undefined" ? "http://localhost" : window.location.origin,
    ApiEndpoints.ALLY_MCP.MCP,
  );

const copy = async (value: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(en.allyMcp.copied);
  } catch {
    toast.error(en.allyMcp.copyFailed);
  }
};

const stepTitle = "text-sm font-semibold text-typography-900";

/**
 * Connect Claude Code (profile menu): one `amk_` key for every Ally tool set you choose, shown
 * once, with the lines that add it to Claude Code here, in ally-platform or in a cloud session.
 * Replaces making a key on each of the Context Library, Product Manual, Roleplay Lab and Blog.
 */
export const ConnectClaudeCode: React.FC = () => {
  const t = en.allyMcp;
  const { data, isLoading, isError, refetch } = useGetAllyMcpToolsetsQuery();
  const toolsets = useMemo(() => data?.toolsets ?? [], [data]);
  const available = useMemo(() => toolsets.filter(item => item.available), [toolsets]);

  return (
    <div className="py-[2px] font-primary">
      <h1 className="pb-2 text-2xl text-typography-900 font-secondary">{t.title}</h1>
      <p className="max-w-[80ch] pb-6 text-sm text-typography-500">{t.intro}</p>
      {isLoading ? (
        <p className="text-sm text-typography-500">{t.loading}</p>
      ) : isError ? (
        <div className="flex items-center gap-3">
          <p className="text-sm text-typography-700">{t.loadFailed}</p>
          <Button variant="secondary" size="sm" onClick={() => void refetch()}>
            {t.retry}
          </Button>
        </div>
      ) : available.length === 0 ? (
        <p className="max-w-[80ch] text-sm text-typography-700">{t.noAccess}</p>
      ) : (
        <ConnectSteps toolsets={toolsets} />
      )}
    </div>
  );
};

const ConnectSteps: React.FC<{
  toolsets: { id: AllyMcpToolsetId; name: string; available: boolean }[];
}> = ({ toolsets }) => {
  const t = en.allyMcp;
  const [url] = useState(allyMcpUrl);
  const [label, setLabel] = useState("");
  // Every tool set you can use starts ticked, except Ally admin: it acts as you across the whole
  // admin, so it is something you choose. Set once, on mount (this renders only once the list has
  // loaded), so a background refetch keeps your ticks.
  const [chosen, setChosen] = useState<Set<AllyMcpToolsetId>>(
    () =>
      new Set(toolsets.filter(item => item.available && item.id !== "admin").map(item => item.id)),
  );
  const [labWrite, setLabWrite] = useState(false);
  const [adminWrite, setAdminWrite] = useState(false);
  const [fresh, setFresh] = useState<{ label: string; key: string } | null>(null);
  const [target, setTarget] = useState<AllyConnectTarget>("claude-code");
  const [testing, setTesting] = useState(false);
  const [outcome, setOutcome] = useState<ConnectionOutcome | null>(null);
  const [create, { isLoading: creating }] = useCreateAllyMcpKeyMutation();

  const toggle = (id: AllyMcpToolsetId, on: boolean) =>
    setChosen(current => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const withLab = chosen.has("roleplay_lab");
  const withAdmin = chosen.has("admin");
  const canCreate = label.trim().length > 0 && chosen.size > 0 && !creating;

  const onCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = label.trim();
    if (!name || !chosen.size) return;
    try {
      const result = await create({
        label: name,
        toolsets: toolsets.filter(item => chosen.has(item.id)).map(item => item.id),
        ...(withLab && labWrite ? { labWrite: true } : {}),
        ...(withAdmin && adminWrite ? { adminWrite: true } : {}),
      }).unwrap();
      setLabel("");
      setLabWrite(false);
      setAdminWrite(false);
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
  return (
    <div className="flex max-w-[80ch] flex-col gap-8">
      <section className="flex flex-col gap-3" aria-label={t.stepCreate}>
        <h2 className={stepTitle}>{t.stepCreate}</h2>
        <p className="text-xs text-typography-600">{t.stepCreateHelp}</p>
        {fresh ? (
          <div
            role="status"
            className="flex flex-col gap-2 border border-amber-300 bg-amber-50 p-3"
          >
            <p className="text-sm font-semibold text-typography-900">
              {t.newKeyHeading(fresh.label)}
            </p>
            <p className="text-xs text-amber-800">{t.keyWarning}</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all bg-white px-3 py-2 font-mono text-xs">
                {fresh.key}
              </code>
              <Button variant="secondary" size="sm" onClick={() => void copy(fresh.key)}>
                {t.copy}
              </Button>
            </div>
            <div>
              <Button
                variant="ghost"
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
          <form className="flex flex-col gap-4" onSubmit={event => void onCreate(event)}>
            <fieldset className="flex flex-col gap-2">
              <legend className="pb-1 text-xs text-typography-700">{t.toolsetsLegend}</legend>
              {toolsets.map(item => (
                <div key={item.id}>
                  <Checkbox
                    id={`ally-mcp-toolset-${item.id}`}
                    labelText={t.toolsets[item.id]?.name ?? item.name}
                    checked={chosen.has(item.id)}
                    disabled={!item.available}
                    onChange={(_event: unknown, { checked }: { checked: boolean }) =>
                      toggle(item.id, checked)
                    }
                  />
                  <p className="pl-7 text-xs text-typography-500">
                    {item.available ? (t.toolsets[item.id]?.help ?? "") : t.unavailable}
                  </p>
                </div>
              ))}
              {withLab && (
                <div className="pt-1">
                  <Checkbox
                    id="ally-mcp-lab-write"
                    labelText={t.labWrite}
                    checked={labWrite}
                    onChange={(_event: unknown, { checked }: { checked: boolean }) =>
                      setLabWrite(checked)
                    }
                  />
                  <p className="pl-7 text-xs text-typography-500">{t.labWriteHelp}</p>
                </div>
              )}
              {withAdmin && (
                <div className="flex flex-col gap-2 pt-1">
                  <p
                    role="note"
                    className="border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800"
                  >
                    {t.adminWarning}
                  </p>
                  <div>
                    <Checkbox
                      id="ally-mcp-admin-write"
                      labelText={t.adminWrite}
                      checked={adminWrite}
                      onChange={(_event: unknown, { checked }: { checked: boolean }) =>
                        setAdminWrite(checked)
                      }
                    />
                    <p className="pl-7 text-xs text-typography-500">{t.adminWriteHelp}</p>
                  </div>
                </div>
              )}
              {chosen.size === 0 && <p className="text-xs text-destructive-700">{t.pickOne}</p>}
            </fieldset>
            <div className="flex flex-wrap items-end gap-2">
              <TextInput
                id="ally-mcp-key-label"
                labelText={t.keyLabel}
                placeholder={t.keyPlaceholder}
                size="md"
                maxLength={80}
                value={label}
                onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                  setLabel(event.target.value)
                }
              />
              <Button type="submit" disabled={!canCreate}>
                {creating ? t.creatingKey : t.createKey}
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className="flex flex-col gap-2" aria-label={t.stepAdd}>
        <h2 className={stepTitle}>{t.stepAdd}</h2>
        {!fresh && <p className="text-xs text-typography-600">{t.stepAddNoKey}</p>}
        <div role="tablist" aria-label={t.stepAdd} className="flex flex-wrap gap-1">
          {ALLY_CONNECT_TARGETS.map(item => (
            <Button
              key={item}
              role="tab"
              aria-selected={target === item}
              variant={target === item ? "primary" : "secondary"}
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
            <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre bg-gray-50 px-3 py-2 font-mono text-xs text-typography-900">
              {snippet}
            </pre>
            <Button variant="secondary" size="sm" onClick={() => void copy(snippet)}>
              {t.copy}
            </Button>
          </div>
          {fresh && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                size="sm"
                disabled={testing}
                onClick={() => void onTest()}
              >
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
  const t = en.allyMcp;
  const { data, isLoading } = useGetAllyMcpKeysQuery();
  const [revoke] = useRevokeAllyMcpKeyMutation();
  const keys = data?.keys ?? [];

  const onRevoke = async (key: AllyMcpKey) => {
    try {
      await revoke(key.id).unwrap();
      toast.success(t.revoked(key.label));
    } catch {
      toast.error(t.revokeFailed);
    }
  };

  return (
    <section className="flex flex-col gap-2" aria-label={t.keysTitle}>
      <h2 className={stepTitle}>{t.keysTitle}</h2>
      {isLoading ? null : keys.length === 0 ? (
        <p className="text-xs text-typography-500">{t.keysEmpty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-light border border-border-light">
          {keys.map(key => (
            <li
              key={key.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-sm text-typography-900">
                  {key.label}{" "}
                  <span className="font-mono text-xs text-typography-500">
                    {t.keyMeta(key.keyPrefix)}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-1">
                  {key.toolsets.map(id => (
                    <Tag key={id} type="gray" size="sm">
                      {t.toolsets[id]?.name ?? id}
                    </Tag>
                  ))}
                  {key.labWrite && (
                    <span className="text-xs text-typography-500">· {t.canWriteLab}</span>
                  )}
                  {key.adminWrite && (
                    <span className="text-xs text-typography-500">· {t.canChangeAdmin}</span>
                  )}
                </div>
                <p className="text-xs text-typography-500">
                  {key.lastUsedAt ? t.lastUsed(formatRelativeTime(key.lastUsedAt)) : t.neverUsed}
                  {key.expiresAt && (
                    <>
                      {" · "}
                      {new Date(key.expiresAt).getTime() <= Date.now() ? (
                        <span className="text-destructive-700">{t.expired}</span>
                      ) : (
                        t.expires(formatDate(key.expiresAt))
                      )}
                    </>
                  )}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => void onRevoke(key)}>
                {t.revoke}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

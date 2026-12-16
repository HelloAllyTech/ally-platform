import React, { useEffect, useRef, useState } from "react";

import { Button, Tooltip } from "@ally-ui-mono/ui-shared";
import {
  useAbortRoleplayLabBuildMutation,
  useCreateRoleplayLabBuildMutation,
  useGetRoleplayLabBuildQuery,
  useGetRoleplayLabBuildsQuery,
  useSayToRoleplayLabBuildMutation,
  useVerifyRoleplayLabBuildMutation,
  usePublishRoleplayLabBuildMutation,
  useAllowRoleplayLabBuildMoreMutation,
  type BuildTurn,
  type RoleplayLabBuild,
} from "@api";
import { TooltipIcon } from "@assets";
import { en } from "@constants";
import { formatDateTime } from "@utils";

/** How often an open build is re-read while its agent works or its check runs. */
export const BUILD_POLL_MS = 2500;
/** How much more a person allows a build at a time, once it has spent its budget. */
export const BUDGET_STEP_USD = 5;

const fieldClass =
  "w-full rounded-lg border border-border-light bg-white p-2 text-sm text-typography-900 focus:outline-none focus:ring-2 focus:ring-primary-300";

const Help: React.FC<{ label: string }> = ({ label }) => (
  <Tooltip label={label} align="top">
    <button type="button" className="cursor-pointer inline-flex items-center" aria-label={label}>
      <TooltipIcon />
    </button>
  </Tooltip>
);

/** The builder writes markdown; show its bold and line breaks, nothing else. */
export const plainMarkdown = (text: string): React.ReactNode[] =>
  text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((piece, i) =>
      piece.startsWith("**") && piece.endsWith("**") && piece.length > 4 ? (
        <strong key={i}>{piece.slice(2, -2)}</strong>
      ) : (
        <React.Fragment key={i}>{piece}</React.Fragment>
      ),
    );

/** The person sent something and the agent, now idle, never answered it. */
export const unanswered = (build: Pick<RoleplayLabBuild, "busy" | "turns">): boolean =>
  !build.busy && build.turns.length > 0 && build.turns[build.turns.length - 1].role === "user";

const Turn: React.FC<{ turn: BuildTurn }> = ({ turn }) => {
  const t = en.roleplayLab.build;
  const mine = turn.role === "user";
  return (
    <li className={`flex flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
      <span className="text-xs text-typography-500">{mine ? t.you : t.builder}</span>
      {turn.text && (
        <div
          className={`max-w-[75ch] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
            mine ? "bg-primary-50 text-typography-900" : "bg-neutral-50 text-typography-900"
          }`}
        >
          {plainMarkdown(turn.text)}
        </div>
      )}
      {turn.tools.length > 0 && (
        <details className="max-w-[75ch] text-xs text-typography-500">
          <summary className="cursor-pointer">{t.tools(turn.tools.length)}</summary>
          <ul className="pl-4 pt-1 flex flex-col gap-0.5">
            {turn.tools.map((tool, i) => (
              <li key={i} className="font-mono break-all">
                {tool.tool} · {tool.text}
              </li>
            ))}
          </ul>
        </details>
      )}
      {turn.error && turn.error !== "MessageAbortedError" && (
        <p role="alert" className="text-xs text-destructive-700">
          {t.failed(turn.error)}
        </p>
      )}
    </li>
  );
};

const Conversation: React.FC<{ id: string }> = ({ id }) => {
  const t = en.roleplayLab.build;
  const [polling, setPolling] = useState(true);
  const { data, isLoading, isError, refetch } = useGetRoleplayLabBuildQuery(id, {
    pollingInterval: polling ? BUILD_POLL_MS : 0,
  });
  const [say, { isLoading: sending, isError: sendFailed }] = useSayToRoleplayLabBuildMutation();
  const [abort] = useAbortRoleplayLabBuildMutation();
  const [verify, { isLoading: verifying }] = useVerifyRoleplayLabBuildMutation();
  const [publish, { data: publishedAs, isLoading: publishing, error: publishError }] =
    usePublishRoleplayLabBuildMutation();
  const [allowMore, { isLoading: allowing }] = useAllowRoleplayLabBuildMoreMutation();
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);

  const checking = data?.verify?.status === "running";
  const published = data?.status === "published";
  const frozen = published || Boolean(data?.offline);
  const overBudget = Boolean(data?.overBudget) && !published;
  useEffect(() => {
    setPolling(!data || data.busy || checking || sending);
  }, [data, checking, sending]);
  const turnCount = data?.turns.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [turnCount, data?.busy]);

  if (isLoading) return <p className="text-sm text-typography-500">…</p>;
  if (isError || !data) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-destructive-700">
          {t.loadFailed}
        </p>
        <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
          {t.retry}
        </Button>
      </div>
    );
  }

  const send = async (words?: string) => {
    const text = (words ?? draft).trim();
    if (!text) return;
    try {
      await say({ id, text }).unwrap();
      if (words === undefined) setDraft("");
      setPolling(true);
    } catch {
      // The error note below says so; the draft stays.
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <section aria-label={data.title} className="flex min-h-[28rem] flex-col gap-3">
        <h2 className="text-base font-semibold text-typography-900">{data.title}</h2>
        <ol className="flex flex-col gap-3 overflow-y-auto max-h-[60vh] pr-1">
          {data.turns.length === 0 && <p className="text-sm text-typography-500">{t.first}</p>}
          {data.turns.map(turn => (
            <Turn key={turn.id} turn={turn} />
          ))}
          <div ref={end} />
        </ol>
        {published && (
          <p role="status" className="text-sm text-typography-500">
            {t.publishedBuild}
          </p>
        )}
        {data.offline && (
          <p role="alert" className="text-sm text-destructive-700">
            {t.offline}
          </p>
        )}
        {data.busy ? (
          <div className="flex items-center gap-3 text-sm text-typography-500" aria-live="polite">
            <span>{t.working}</span>
            <Button kind="tertiary" size="sm" onClick={() => void abort(id)}>
              {t.stop}
            </Button>
          </div>
        ) : overBudget ? (
          <div role="alert" className="flex items-center gap-3 text-sm text-destructive-700">
            <span>{t.overBudget(data.budgetUsd ?? 0)}</span>
            <Button
              kind="tertiary"
              size="sm"
              disabled={allowing}
              onClick={() => void allowMore({ id, addUsd: BUDGET_STEP_USD })}
            >
              {t.allowMore(BUDGET_STEP_USD)}
            </Button>
            <Help label={t.allowMoreHelp} />
          </div>
        ) : data.interrupted ? (
          <div role="alert" className="flex items-center gap-3 text-sm text-destructive-700">
            <span>{t.interrupted}</span>
            <Button
              kind="tertiary"
              size="sm"
              disabled={sending}
              onClick={() => void send(t.carryOnMessage)}
            >
              {t.carryOn}
            </Button>
          </div>
        ) : (
          unanswered(data) && (
            <p role="alert" className="text-sm text-destructive-700">
              {t.noAnswer}
            </p>
          )
        )}
        <div className="flex flex-col gap-2">
          <textarea
            className={fieldClass}
            disabled={frozen}
            rows={3}
            value={draft}
            maxLength={8000}
            placeholder={t.messagePlaceholder}
            aria-label={t.messagePlaceholder}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void send();
            }}
          />
          <div className="flex items-center gap-3">
            <Button
              kind="primary"
              size="sm"
              disabled={!draft.trim() || sending || data.busy || frozen || overBudget}
              onClick={() => void send()}
            >
              {t.send}
            </Button>
            {sendFailed && (
              <span role="alert" className="text-xs text-destructive-700">
                {t.sendFailed}
              </span>
            )}
            {data.costUsd > 0 && (
              <span className="text-xs text-typography-500">
                {data.budgetUsd ? t.budget(data.costUsd, data.budgetUsd) : t.cost(data.costUsd)}
              </span>
            )}
          </div>
        </div>
      </section>
      <aside className="flex flex-col gap-4 text-sm">
        <div>
          <h3 className="flex items-center gap-1 text-xs font-semibold text-typography-500">
            {t.roleplay} <Help label={t.codeHelp} />
          </h3>
          <p className="text-typography-900">
            {data.roleplay ? (
              <>
                <span className="font-mono">{data.roleplay.code}</span> · {data.roleplay.package}
              </>
            ) : (
              t.noRoleplay
            )}
          </p>
          {!data.roleplay && data.code && (
            <p className="text-xs text-typography-500">{t.codeKept(data.code)}</p>
          )}
          {data.codeProblem && (
            <p role="alert" className="mt-1 text-xs text-destructive-700">
              {data.codeProblem}
            </p>
          )}
        </div>
        <div>
          <h3 className="flex items-center gap-1 text-xs font-semibold text-typography-500">
            {t.branch} <Help label={t.branchHelp} />
          </h3>
          <p className="font-mono text-xs text-typography-900 break-all">{data.branch}</p>
        </div>
        <div>
          <h3 className="text-xs font-semibold text-typography-500">{t.files}</h3>
          {data.files.length === 0 ? (
            <p className="text-typography-500">{t.noFiles}</p>
          ) : (
            <ul className="flex flex-col gap-0.5 font-mono text-xs text-typography-900">
              {data.files.map(file => (
                <li key={file.path} className="break-all">
                  {file.status} {file.path.replace(/^ally-ai-learn\//, "")}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-col items-start gap-2">
          <div className="flex items-center gap-1">
            <Button
              kind="secondary"
              size="sm"
              disabled={!data.roleplay || data.busy || checking || verifying || frozen}
              onClick={() => {
                void verify(id);
                setPolling(true);
              }}
            >
              {checking || verifying ? t.checking : t.check}
            </Button>
            <Help label={t.checkHelp} />
          </div>
          {data.verify?.status === "done" && (
            <div className="w-full">
              <p
                className={`text-sm font-semibold ${data.verify.ok ? "text-success-700" : "text-destructive-700"}`}
              >
                {data.verify.ok ? t.ready : t.notReady}
              </p>
              <pre className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap rounded bg-neutral-50 p-2 text-xs text-typography-900">
                {data.verify.markdown}
              </pre>
            </div>
          )}
        </div>
        <div className="flex flex-col items-start gap-2">
          <div className="flex items-center gap-1">
            <Button
              kind="primary"
              size="sm"
              disabled={
                !(data.verify?.status === "done" && data.verify.ok) ||
                data.busy ||
                frozen ||
                publishing
              }
              onClick={() => void publish(id)}
            >
              {publishing ? t.publishing : t.publish}
            </Button>
            <Help label={t.publishHelp} />
          </div>
          {publishedAs && (
            <p role="status" className="text-sm text-success-700">
              {t.published(publishedAs.version)}
            </p>
          )}
          {publishError && (
            <p role="alert" className="text-sm text-destructive-700">
              {(publishError as { data?: { message?: string } }).data?.message ?? t.publishFailed}
            </p>
          )}
        </div>
      </aside>
    </div>
  );
};

/**
 * The Lab's Build tab: a person describes a roleplay and a coding agent writes it, asking
 * about the brief first (ally-ai-learn's builds.py drives OpenCode; ally-be keeps each build,
 * its chat and its files). The chat re-reads the build while the agent works. "Check the
 * build" runs the Lab's own checks; once they pass on the files as they are, Publish makes the
 * roleplay's next version, which the voice worker loads: no pull request or release.
 */
export const BuildView: React.FC<{ open: string | null; onOpen: (id: string) => void }> = ({
  open,
  onOpen,
}) => {
  const t = en.roleplayLab.build;
  const { data, isLoading, error, refetch } = useGetRoleplayLabBuildsQuery();
  const [create, { isLoading: creating, isError: createFailed }] =
    useCreateRoleplayLabBuildMutation();
  const [title, setTitle] = useState("");

  const off = (error as { status?: number } | undefined)?.status === 404;
  if (isLoading) return <p className="text-sm text-typography-500">…</p>;
  if (off) return <p className="text-sm text-typography-500">{t.off}</p>;
  if (error || !data) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-destructive-700">
          {t.loadFailed}
        </p>
        <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
          {t.retry}
        </Button>
      </div>
    );
  }

  const start = async () => {
    try {
      const made = await create({ title: title.trim() }).unwrap();
      setTitle("");
      onOpen(made.id);
    } catch {
      // The error note says so.
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-typography-500 max-w-[80ch]">{t.intro}</p>
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <nav aria-label={en.roleplayLab.views.build} className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-typography-500" htmlFor="new-build">
              {t.newTitle}
            </label>
            <input
              id="new-build"
              className={fieldClass}
              value={title}
              maxLength={120}
              placeholder={t.newPlaceholder}
              onChange={event => setTitle(event.target.value)}
            />
            <Button kind="primary" size="sm" disabled={creating} onClick={() => void start()}>
              {creating ? t.starting : t.start}
            </Button>
            {createFailed && (
              <p role="alert" className="text-xs text-destructive-700">
                {t.startFailed}
              </p>
            )}
          </div>
          {data.builds.length === 0 ? (
            <p className="text-sm text-typography-500">{t.empty}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {data.builds.map(build => (
                <li key={build.id}>
                  <button
                    type="button"
                    aria-current={open === build.id}
                    onClick={() => onOpen(build.id)}
                    className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
                      open === build.id ? "bg-primary-50" : "hover:bg-neutral-50"
                    }`}
                  >
                    <span className="block text-typography-900">
                      {build.title}
                      {build.status === "published" && (
                        <span className="ml-2 rounded bg-success-50 px-1.5 text-xs text-success-700">
                          {t.publishedTag}
                        </span>
                      )}
                    </span>
                    <span className="block text-xs text-typography-500">
                      {build.roleplay?.code ? `${build.roleplay.code} · ` : ""}
                      {t.by(build.createdBy.split("@")[0], formatDateTime(build.createdAt))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </nav>
        {open ? (
          <Conversation key={open} id={open} />
        ) : (
          <p className="text-sm text-typography-500">{t.pick}</p>
        )}
      </div>
    </div>
  );
};

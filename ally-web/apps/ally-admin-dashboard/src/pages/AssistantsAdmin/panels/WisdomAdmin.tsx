import React, { useState } from "react";

import { Button, Checkbox, InlineMessage, Input, PrimaryAction } from "@ally-ui-mono/design-system";
import {
  useAddPublicBenchmarkMutation,
  useDecideWisdomProposalMutation,
  useGetWisdomQuery,
  useRemovePublicBenchmarkMutation,
  useRunWisdomMutation,
} from "@api";
import type { PublicBenchmarkInput, WisdomProposal, WisdomScoreRow } from "@api";

import { WISDOM_COPY as T } from "../wisdomCopy";

const ALL = "*";
const day = (iso: string) => iso.slice(0, 10);
const usd = (micros: number | null) =>
  micros === null ? "—" : `$${(micros / 1_000_000).toFixed(4)}`;
const secs = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(1)} s`);

const EMPTY_BENCHMARK: PublicBenchmarkInput = {
  name: "",
  onDate: "",
  model: "",
  jobType: "",
  score: 0,
  link: null,
};

/**
 * MESH5 §2e: Models & routing → Proposals. Scores as the evidence rule allows (below it, counts
 * only and "Not enough evidence yet"), each proposal with its evidence, expected change, how many
 * bots it reaches and its rollback plan, and the public benchmarks, always labelled as such.
 */
export const WisdomPanel: React.FC = () => {
  const { data, error } = useGetWisdomQuery();
  const [runNow, running] = useRunWisdomMutation();
  const [decide] = useDecideWisdomProposalMutation();
  const [message, setMessage] = useState<{ kind: "info" | "error"; text: string } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [detail, setDetail] = useState(false);

  const run = async (fn: () => Promise<string | null>) => {
    setMessage(null);
    try {
      const text = await fn();
      if (text) setMessage({ kind: "info", text });
    } catch (e) {
      const body = (e as { data?: { message?: string } }).data;
      setMessage({ kind: "error", text: body?.message ?? T.failed });
    }
  };

  if (error || !data)
    return error ? <InlineMessage tone="warning">{T.failed}</InlineMessage> : null;

  const scores = data.scores.filter(s =>
    detail ? true : s.privacyLevel === ALL && s.language === ALL,
  );

  const act = (p: WisdomProposal, action: "approve" | "reject" | "snooze" | "rollback") =>
    run(async () => {
      await decide({ id: p.id, action, note: notes[p.id] || undefined }).unwrap();
      // A note belongs to one decision: the next one starts empty.
      setNotes(n => Object.fromEntries(Object.entries(n).filter(([k]) => k !== p.id)));
      return null;
    });

  return (
    <section data-testid="wisdom-panel">
      <p className="aa__lede">{T.lede}</p>
      <p className="aa__lede" data-testid="wisdom-rule">
        {T.rule(data.rule.minReplies, data.rule.minAccounts, data.windowDays)}
      </p>
      {message && (
        <InlineMessage
          tone={message.kind === "error" ? "danger" : "info"}
          onClose={() => setMessage(null)}
        >
          {message.text}
        </InlineMessage>
      )}
      <PrimaryAction
        disabled={running.isLoading}
        onClick={() =>
          run(async () => {
            const r = await runNow().unwrap();
            return T.ran(r.proposed);
          })
        }
      >
        {T.run}
      </PrimaryAction>

      <h3>{T.proposals}</h3>
      {!data.proposals.length && <p>{T.noProposals}</p>}
      {data.proposals.map(p => (
        <article key={p.id} className="aa-wisdom__proposal" data-testid={`proposal-${p.id}`}>
          <h4>{T.change(p.job, p.fromModel, p.toModel)}</h4>
          <p>
            {T.why[p.why]} ·{" "}
            <strong>
              {T.status[p.status]}
              {p.status === "snoozed" && p.snoozedUntil
                ? ` ${T.snoozedUntil(day(p.snoozedUntil))}`
                : ""}
            </strong>
          </p>
          <p>
            {T.expected}:{" "}
            {[
              p.expected.quality !== null ? T.quality(p.expected.quality) : null,
              p.expected.costPerReplyMicros !== null ? T.cost(p.expected.costPerReplyMicros) : null,
              p.expected.latencyP50Ms !== null ? T.speed(p.expected.latencyP50Ms) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p>
            {T.evidence}:{" "}
            {p.evidence.map(e => `${T.source[e.source]} · ${e.model} · ${e.day}`).join("; ")}
          </p>
          <p>{T.bots(p.bots)}</p>
          <p>{T.rollbackPlan(p.fromModel)}</p>
          {(p.status === "open" || p.status === "snoozed") && (
            <div className="aa-wisdom__actions">
              <Input
                aria-label={T.note}
                placeholder={T.note}
                value={notes[p.id] ?? ""}
                onChange={e => setNotes(n => ({ ...n, [p.id]: e.target.value }))}
              />
              <PrimaryAction onClick={() => act(p, "approve")}>{T.approve}</PrimaryAction>
              <Button variant="secondary" onClick={() => act(p, "reject")}>
                {T.reject}
              </Button>
              {p.status === "open" && (
                <Button variant="secondary" onClick={() => act(p, "snooze")}>
                  {T.snooze}
                </Button>
              )}
            </div>
          )}
          {p.status === "approved" && (
            <Button variant="secondary" onClick={() => act(p, "rollback")}>
              {T.rollback}
            </Button>
          )}
          {!!p.decisions.length && (
            <ul aria-label={T.decisions}>
              {p.decisions.map(d => (
                <li key={`${d.action}-${d.at}`}>
                  {T.action[d.action]} {T.by(d.byUserId)} · {day(d.at)}
                  {d.note ? ` · ${d.note}` : ""}
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}

      <h3>{T.scores}</h3>
      <Checkbox label={T.byPrivacy} checked={detail} onCheckedChange={setDetail} />
      {!scores.length ? (
        <p>{T.noScores}</p>
      ) : (
        <table className="aa-onboarding__table" data-testid="wisdom-scores">
          <thead>
            <tr>
              <th>{T.job}</th>
              <th>{T.model}</th>
              <th>{T.from}</th>
              {detail && <th>{T.privacy}</th>}
              {detail && <th>{T.language}</th>}
              <th>{T.replies}</th>
              <th>{T.accounts}</th>
              <th>{T.qualityCol}</th>
              <th>{T.costCol}</th>
              <th>{T.speedCol}</th>
            </tr>
          </thead>
          <tbody>
            {scores.map(s => (
              <ScoreRow
                key={`${s.job}-${s.model}-${s.privacyLevel}-${s.language}-${s.source}`}
                s={s}
                detail={detail}
              />
            ))}
          </tbody>
        </table>
      )}

      <Benchmarks benchmarks={data.benchmarks} onMessage={setMessage} />

      {!!data.history.length && (
        <>
          <h3>{T.history}</h3>
          <ul>
            {data.history.map(h => (
              <li key={`${h.job}-${h.at}`}>
                {day(h.at)} · {h.job}: {h.beforeModel ?? T.codeDefault} →{" "}
                {h.afterModel ?? T.codeDefault} · {T.historyWhy[h.why]} {T.by(h.byUserId)}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};

const ScoreRow: React.FC<{ s: WisdomScoreRow; detail: boolean }> = ({ s, detail }) => (
  <tr>
    <td>{s.job}</td>
    <td>{s.model}</td>
    <td>
      {T.source[s.source]} · {s.day}
    </td>
    {detail && <td>{s.privacyLevel === ALL ? T.all : s.privacyLevel || "—"}</td>}
    {detail && <td>{s.language === ALL ? T.all : s.language || "—"}</td>}
    <td>{s.replies}</td>
    <td>{s.source === "live" ? s.accounts : "—"}</td>
    {s.enough ? (
      <>
        <td>{s.quality === null ? "—" : `${Math.round(s.quality * 100)}%`}</td>
        <td>{usd(s.costPerReplyMicros)}</td>
        <td>
          {secs(s.latencyP50Ms)} / {secs(s.latencyP95Ms)}
        </td>
      </>
    ) : (
      <td colSpan={3}>{T.notEnough}</td>
    )}
  </tr>
);

const Benchmarks: React.FC<{
  benchmarks: Array<{
    id: string;
    name: string;
    onDate: string;
    model: string;
    jobType: string;
    score: number;
    link: string | null;
  }>;
  onMessage: (m: { kind: "info" | "error"; text: string } | null) => void;
}> = ({ benchmarks, onMessage }) => {
  const [add, adding] = useAddPublicBenchmarkMutation();
  const [remove] = useRemovePublicBenchmarkMutation();
  const [form, setForm] = useState<PublicBenchmarkInput>(EMPTY_BENCHMARK);
  const set = (k: keyof PublicBenchmarkInput) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [k]: k === "score" ? Number(e.target.value) : e.target.value }));
  const fail = (e: unknown) =>
    onMessage({
      kind: "error",
      text: (e as { data?: { message?: string } }).data?.message ?? T.failed,
    });

  return (
    <>
      <h3>{T.benchmarks}</h3>
      <p className="aa__lede">{T.benchmarksLede}</p>
      <ul data-testid="public-benchmarks">
        {benchmarks.map(b => (
          <li key={b.id}>
            {T.publicLabel(b.name, b.onDate)}: {b.model} · {b.jobType} · {Math.round(b.score * 100)}
            %
            {b.link && (
              <>
                {" "}
                <a href={b.link} target="_blank" rel="noreferrer noopener">
                  {b.link}
                </a>
              </>
            )}{" "}
            <Button variant="secondary" onClick={() => remove(b.id).unwrap().catch(fail)}>
              {T.remove}
            </Button>
          </li>
        ))}
      </ul>
      <div className="aa-wisdom__form">
        <Input
          aria-label={T.benchName}
          placeholder={T.benchName}
          value={form.name}
          onChange={set("name")}
        />
        <Input aria-label={T.benchDate} type="date" value={form.onDate} onChange={set("onDate")} />
        <Input
          aria-label={T.benchModel}
          placeholder={T.benchModel}
          value={form.model}
          onChange={set("model")}
        />
        <Input
          aria-label={T.benchJob}
          placeholder={T.benchJob}
          value={form.jobType}
          onChange={set("jobType")}
        />
        <Input
          aria-label={T.benchScore}
          type="number"
          min={0}
          max={1}
          step={0.01}
          value={String(form.score)}
          onChange={set("score")}
        />
        <Input
          aria-label={T.benchLink}
          placeholder={T.benchLink}
          value={form.link ?? ""}
          onChange={set("link")}
        />
        <PrimaryAction
          disabled={adding.isLoading || !form.name || !form.onDate || !form.model || !form.jobType}
          onClick={() =>
            add({ ...form, link: form.link || null })
              .unwrap()
              .then(() => setForm(EMPTY_BENCHMARK))
              .catch(fail)
          }
        >
          {T.addBenchmark}
        </PrimaryAction>
      </div>
    </>
  );
};

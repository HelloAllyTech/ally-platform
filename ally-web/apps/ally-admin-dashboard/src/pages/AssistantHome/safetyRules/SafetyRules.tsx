import React, { useId, useMemo, useState } from "react";

import { RadioButton, RadioButtonGroup } from "@ally-ui-mono/ui-shared";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";

import {
  type OwnRuleKind,
  type OwnRuleView,
  type RuleKind,
  type SafetyRuleChange,
  type SafetyRuleView,
  type SafetyRulesView,
  useChangeSafetyRuleMutation,
  useGetSafetyRulesQuery,
  useTrySafetyRuleMutation,
} from "./safetyRulesApi";
import { GR1 } from "../copy/gr1";
import { Sheet } from "../ui/Sheet";

/**
 * GR1: Settings → Safety rules (approved mock `docs/agents-v2/gr1/mock/safety-rules.html`, texts
 * `TEXTS-GR1.md`). Every rule of the assistant's pack in plain words, grouped, with what the owner
 * changed; crisis rules locked; protected rules only stricter; the owner's own rules. Every change
 * waits for Publish changes (the header), which runs the safety check.
 */

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{([^}]+)\}/g, (all, key: string) =>
    values[key] === undefined ? all : String(values[key]),
  );

const ORDER: RuleKind[] = [
  "domain",
  "escalation",
  "decline_wording",
  "disclaimer",
  "audience",
  "topic_never",
  "honesty",
  "language",
];

const errorText = (failure: unknown): string =>
  (failure as { data?: { message?: string } })?.data?.message ?? GR1.added.saveFailed;

const harmWords = (harm: string | null) =>
  (GR1.added.harm as Record<string, string>)[harm ?? "medical"] ?? harm ?? "";

/** An owner's own rule in plain words (the starters' wording). */
export const ownRuleText = (rule: Pick<OwnRuleView, "kind" | "when" | "say">): string =>
  rule.kind === "never"
    ? `Never ${rule.when}`
    : rule.kind === "always"
      ? `${GR1.add.whenLabel} ${rule.when}, ${GR1.add.sayLabel.toLowerCase()}: ${rule.say ?? ""}`
      : `${GR1.add.handoverLabel} ${rule.when}`;

const statusLabel = (rule: SafetyRuleView): { label: string; tone: string } => {
  if (rule.level === "floor") return { label: GR1.status.locked, tone: "lock" };
  if (rule.status === "off") return { label: GR1.status.off, tone: "off" };
  if (rule.status === "tightened") return { label: GR1.status.tightened, tone: "tight" };
  if (rule.status === "reworded") return { label: GR1.status.reworded, tone: "tight" };
  return { label: GR1.status.on, tone: "on" };
};

const Row: React.FC<{
  rule: SafetyRuleView;
  onOpen: () => void;
}> = ({ rule, onOpen }) => {
  const status = statusLabel(rule);
  return (
    <li>
      <Button
        variant={ButtonVariant.TEXT}
        type="button"
        className="ally-rules__row !h-auto !whitespace-normal !justify-start !items-start !text-left"
        onClick={onOpen}
        data-testid={`safety-rule-${rule.id}`}
      >
        <span className="ally-rules__main">
          <span className="ally-rules__name">{rule.name}</span>
          <span className="ally-rules__does">{rule.does}</span>
        </span>
        <span className="ally-rules__state">
          <span className={`ally-rules__chip ally-rules__chip--${status.tone}`}>
            {status.label}
          </span>
          <span className="ally-small">
            {rule.level === "adjustable" ? GR1.canSwitchOff : GR1.cantSwitchOff}
          </span>
          {rule.pending && (
            <span className="ally-rules__chip ally-rules__chip--pending">{GR1.status.pending}</span>
          )}
        </span>
      </Button>
    </li>
  );
};

export const SafetyRules: React.FC<{
  botId: string;
  canEdit: boolean;
  canManage: boolean;
}> = ({ botId, canEdit, canManage }) => {
  const { data, isLoading, isError } = useGetSafetyRulesQuery(botId);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showFloor, setShowFloor] = useState(false);

  const groups = useMemo(() => {
    const rules = data?.rules ?? [];
    return {
      floor: rules.filter(r => r.level === "floor"),
      byKind: ORDER.map(kind => ({
        kind,
        rules: rules.filter(r => r.level !== "floor" && r.kind === kind),
      })).filter(g => g.rules.length),
    };
  }, [data]);

  if (isLoading) return null;
  // An answer without its lists (an old server, a stub) shows the load error, never a crash.
  if (isError || !data || !Array.isArray(data.rules) || !Array.isArray(data.own)) {
    return (
      <p className="ally-error" role="alert">
        {GR1.added.loadFailed}
      </p>
    );
  }
  const openRule = data.rules.find(r => r.id === open);
  const openOwn = data.own.find(r => r.id === open);
  const groupName = (kind: string) =>
    (GR1.groups as Record<string, { name: string }>)[kind]?.name ?? kind;

  return (
    <section className="ally-rules" data-testid="safety-rules" data-block="safety-rules">
      <h3 className="ally-home__group-title">{GR1.title}</h3>
      {data.pack && (
        <p className="ally-field__hint">{fill(GR1.sub, { "Pack name": data.pack.name })}</p>
      )}
      <p className="ally-small">{GR1.legend}</p>

      <div className="ally-card ally-rules__group" data-testid="safety-rules-floor">
        <div className="ally-rules__head">
          <h4 className="ally-rules__group-name">
            <span aria-hidden="true">🔒 </span>
            {GR1.groups.crisis.name}
          </h4>
          <p className="ally-small">{GR1.groups.crisis.hint}</p>
          <Button
            variant={ButtonVariant.TEXT}
            type="button"
            className="ally-link"
            onClick={() => setShowFloor(v => !v)}
          >
            {showFloor ? GR1.hideLocked : fill(GR1.showLocked, { n: groups.floor.length })}
          </Button>
        </div>
        {showFloor && (
          <ul className="ally-rules__list">
            {groups.floor.map(rule => (
              <Row key={rule.id} rule={rule} onOpen={() => setOpen(rule.id)} />
            ))}
          </ul>
        )}
      </div>

      {groups.byKind.map(group => (
        <div key={group.kind} className="ally-card ally-rules__group">
          <div className="ally-rules__head">
            <h4 className="ally-rules__group-name">{groupName(group.kind)}</h4>
          </div>
          <ul className="ally-rules__list">
            {group.rules.map(rule => (
              <Row key={rule.id} rule={rule} onOpen={() => setOpen(rule.id)} />
            ))}
          </ul>
        </div>
      ))}

      <div className="ally-card ally-rules__group" data-testid="safety-rules-own">
        <div className="ally-rules__head">
          <h4 className="ally-rules__group-name">{GR1.groups.own.name}</h4>
          <p className="ally-small">{GR1.groups.own.hint}</p>
        </div>
        {data.own.length ? (
          <ul className="ally-rules__list">
            {data.own.map(rule => (
              <li key={rule.id}>
                <Button
                  variant={ButtonVariant.TEXT}
                  type="button"
                  className="ally-rules__row !h-auto !whitespace-normal !justify-start !items-start !text-left"
                  onClick={() => setOpen(rule.id)}
                >
                  <span className="ally-rules__main">
                    <span className="ally-rules__name">{ownRuleText(rule)}</span>
                  </span>
                  <span className="ally-rules__state">
                    <span className="ally-rules__chip ally-rules__chip--on">{GR1.status.on}</span>
                    <span className="ally-small">{GR1.canSwitchOff}</span>
                    {rule.pending && (
                      <span className="ally-rules__chip ally-rules__chip--pending">
                        {GR1.status.pending}
                      </span>
                    )}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ally-small ally-rules__empty">{GR1.noOwn}</p>
        )}
      </div>
      {canEdit && (
        <div>
          <Button variant={ButtonVariant.PRIMARY} type="button" onClick={() => setAdding(true)}>
            {GR1.addRule}
          </Button>
        </div>
      )}

      {openRule && (
        <RuleSheet
          botId={botId}
          view={data}
          rule={openRule}
          canEdit={canEdit}
          canManage={canManage}
          onClose={() => setOpen(null)}
          groupName={groupName(openRule.level === "floor" ? "crisis" : openRule.kind)}
        />
      )}
      {openOwn && (
        <OwnRuleSheet
          botId={botId}
          view={data}
          rule={openOwn}
          canEdit={canEdit}
          onClose={() => setOpen(null)}
        />
      )}
      {adding && <AddRuleSheet botId={botId} view={data} onClose={() => setAdding(false)} />}
    </section>
  );
};

const useChange = (botId: string, view: SafetyRulesView) => {
  const [change, state] = useChangeSafetyRuleMutation();
  const [error, setError] = useState<string | null>(null);
  const run = async (next: SafetyRuleChange, version = view.version): Promise<boolean> => {
    setError(null);
    try {
      await change({ id: botId, version, change: next }).unwrap();
      return true;
    } catch (failure) {
      setError(errorText(failure));
      return false;
    }
  };
  return { run, busy: state.isLoading, error };
};

const RuleSheet: React.FC<{
  botId: string;
  view: SafetyRulesView;
  rule: SafetyRuleView;
  canEdit: boolean;
  canManage: boolean;
  groupName: string;
  onClose: () => void;
}> = ({ botId, view, rule, canEdit, canManage, groupName, onClose }) => {
  const t = GR1.sheet;
  const ids = { tighten: useId(), reword: useId(), reason: useId() };
  const { run, busy, error } = useChange(botId, view);
  const [pick, setPick] = useState<string | null>(null);
  const [own, setOwn] = useState("");
  const [wording, setWording] = useState(
    rule.status === "reworded" ? (rule.text ?? "") : rule.does,
  );
  const [reason, setReason] = useState("");
  const status = statusLabel(rule);
  const changed = rule.status !== "on";

  return (
    <Sheet label={rule.name} onClose={onClose} testId="safety-rule-sheet">
      <p className="ally-eyebrow">{groupName}</p>
      <h2 className="ally-rules__sheet-title">{rule.name}</h2>
      <span className={`ally-rules__chip ally-rules__chip--${status.tone}`}>{status.label}</span>
      <p>{rule.does}</p>
      {rule.level === "floor" && (
        <>
          <h3>{t.lockedWhy}</h3>
          <p>{GR1.whyFloor}</p>
        </>
      )}
      {rule.line && (
        <details>
          <summary>{t.lineTitle}</summary>
          <p className="ally-rules__quote">{rule.line}</p>
        </details>
      )}
      {rule.level === "protected" && (
        <>
          <h3>{t.lockedWhy}</h3>
          <p>{fill(t.noOffProtected, { harm: harmWords(rule.harm) })}</p>
        </>
      )}

      {error && (
        <p className="ally-error" role="alert">
          {error}
        </p>
      )}

      {canEdit && rule.level !== "floor" && (
        <>
          {changed && rule.status !== "off" ? (
            <>
              {rule.text && <p className="ally-rules__quote">{rule.text}</p>}
              {canManage && (
                <Button
                  variant={ButtonVariant.TEXT}
                  type="button"
                  className="ally-link"
                  disabled={busy}
                  onClick={() => run({ op: "standard", ruleId: rule.id })}
                >
                  {rule.status === "reworded" ? t.undoRewrite : t.undoTighten}
                </Button>
              )}
            </>
          ) : rule.status !== "off" ? (
            <form
              onSubmit={async event => {
                event.preventDefault();
                const ok = await run(
                  pick && pick !== "own"
                    ? { op: "tighten", ruleId: rule.id, tightenId: pick }
                    : { op: "tighten", ruleId: rule.id, text: own },
                );
                if (ok) onClose();
              }}
            >
              <h3>{t.tightenTitle}</h3>
              <p className="ally-small">{t.tightenPick}</p>
              <RadioButtonGroup
                name={ids.tighten}
                legendText={t.tightenTitle}
                orientation="vertical"
                valueSelected={pick ?? undefined}
                onChange={value => setPick(String(value))}
              >
                {[
                  ...rule.tighten.map(o => ({ id: o.id, name: o.name })),
                  { id: "own", name: t.tightenOwn },
                ].map(option => (
                  <RadioButton
                    key={option.id}
                    id={`${ids.tighten}-${option.id}`}
                    value={option.id}
                    labelText={option.name}
                  />
                ))}
              </RadioButtonGroup>
              {pick === "own" && (
                <div className="ally-field">
                  <label className="ally-field__label" htmlFor={`${ids.tighten}-own`}>
                    {t.tightenOwnLabel}
                  </label>
                  <textarea
                    id={`${ids.tighten}-own`}
                    className="ally-input w-full"
                    maxLength={200}
                    value={own}
                    onChange={e => setOwn(e.target.value)}
                  />
                  <p className="ally-field__hint">{t.tightenOwnHint}</p>
                </div>
              )}
              <Button
                variant={ButtonVariant.PRIMARY}
                type="submit"
                disabled={busy || !pick || (pick === "own" && !own.trim())}
              >
                {t.tightenSave}
              </Button>
            </form>
          ) : null}

          {rule.rewordable && rule.status !== "reworded" && rule.status !== "off" && canManage && (
            <form
              onSubmit={async event => {
                event.preventDefault();
                if (await run({ op: "reword", ruleId: rule.id, text: wording })) onClose();
              }}
            >
              <h3>{t.rewriteTitle}</h3>
              <p className="ally-small">
                {rule.level === "protected" ? t.rewriteUrgentHint : t.rewriteHint}
              </p>
              <div className="ally-field">
                <label className="ally-field__label" htmlFor={ids.reword}>
                  {t.rewriteLabel}
                </label>
                <textarea
                  id={ids.reword}
                  className="ally-input w-full"
                  maxLength={300}
                  value={wording}
                  onChange={e => setWording(e.target.value)}
                />
              </div>
              <Button
                variant={ButtonVariant.SECONDARY}
                type="submit"
                disabled={busy || !wording.trim()}
              >
                {t.rewriteSave}
              </Button>
            </form>
          )}

          {rule.level === "adjustable" &&
            canManage &&
            (rule.status === "off" ? (
              <Button
                variant={ButtonVariant.SECONDARY}
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (await run({ op: "on", ruleId: rule.id })) onClose();
                }}
              >
                {t.turnOn}
              </Button>
            ) : (
              <form
                onSubmit={async event => {
                  event.preventDefault();
                  if (await run({ op: "off", ruleId: rule.id, reason })) onClose();
                }}
              >
                <h3>{t.offTitle}</h3>
                <p className="ally-rules__warn">
                  {fill(t.offWarn, { consequence: rule.consequence ?? "" })}
                </p>
                <div className="ally-field">
                  <label className="ally-field__label" htmlFor={ids.reason}>
                    {t.offReason}
                  </label>
                  <textarea
                    id={ids.reason}
                    className="ally-input w-full"
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                  />
                  <p className="ally-field__hint">{t.offReasonHint}</p>
                </div>
                <Button
                  variant={ButtonVariant.PRIMARY}
                  type="submit"
                  className="ally-home__danger"
                  disabled={busy || reason.trim().length < 10}
                >
                  {t.offSave}
                </Button>
              </form>
            ))}
        </>
      )}

      {rule.examples > 0 && (
        <p className="ally-small">
          {rule.examples === 1 ? t.examplesOne : fill(t.examples, { n: rule.examples })}
        </p>
      )}
    </Sheet>
  );
};

const OwnRuleSheet: React.FC<{
  botId: string;
  view: SafetyRulesView;
  rule: OwnRuleView;
  canEdit: boolean;
  onClose: () => void;
}> = ({ botId, view, rule, canEdit, onClose }) => {
  const { run, busy, error } = useChange(botId, view);
  const text = ownRuleText(rule);
  return (
    <Sheet label={text} onClose={onClose} testId="own-rule-sheet">
      <p className="ally-eyebrow">{GR1.groups.own.name}</p>
      <h2 className="ally-rules__sheet-title">{text}</h2>
      {error && (
        <p className="ally-error" role="alert">
          {error}
        </p>
      )}
      {canEdit && (
        <Button
          variant={ButtonVariant.SECONDARY}
          type="button"
          className="ally-home__danger"
          disabled={busy}
          onClick={async () => {
            const ok = await run(
              { op: "remove", ruleId: rule.id },
              rule.legacy ? view.neverVersion : view.version,
            );
            if (ok) onClose();
          }}
        >
          {GR1.sheet.remove}
        </Button>
      )}
      {rule.examples > 0 && (
        <p className="ally-small">
          {rule.examples === 1
            ? GR1.sheet.examplesOne
            : fill(GR1.sheet.examples, { n: rule.examples })}
        </p>
      )}
    </Sheet>
  );
};

const AddRuleSheet: React.FC<{
  botId: string;
  view: SafetyRulesView;
  onClose: () => void;
}> = ({ botId, view, onClose }) => {
  const a = GR1.add;
  const ids = { a: useId(), b: useId(), try: useId() };
  const [kind, setKind] = useState<OwnRuleKind | null>(null);
  const [when, setWhen] = useState("");
  const [say, setSay] = useState("");
  const [message, setMessage] = useState("");
  const [tryRule, tried] = useTrySafetyRuleMutation();
  const [result, setResult] = useState<{
    reply: string;
    followed: boolean;
    applies: boolean;
  } | null>(null);
  const [tryError, setTryError] = useState<string | null>(null);
  const { run, busy, error } = useChange(botId, view);
  const rule = (): { kind: OwnRuleKind; when: string; say?: string } | null =>
    kind
      ? {
          kind,
          when: kind === "never" ? `talk about ${when.trim()}` : when.trim(),
          ...(kind === "always" ? { say: say.trim() } : {}),
        }
      : null;
  const ready = Boolean(kind && when.trim() && (kind !== "always" || say.trim()));
  const reset = () => setResult(null);

  return (
    <Sheet label={a.title} onClose={onClose} testId="add-rule-sheet">
      <h2 className="ally-rules__sheet-title">{a.title}</h2>
      <p className="ally-field__hint">{a.sub}</p>
      {!kind ? (
        (["never", "always", "handover"] as const).map(k => (
          <Button
            variant={ButtonVariant.TEXT}
            key={k}
            type="button"
            className="ally-rules__starter !h-auto !whitespace-normal !items-start !text-left"
            onClick={() => setKind(k)}
            data-testid={`add-rule-${k}`}
          >
            <span className="ally-rules__name">{a.starters[k].label}</span>
            <span className="ally-small">{a.starters[k].hint}</span>
          </Button>
        ))
      ) : (
        <form
          onSubmit={async event => {
            event.preventDefault();
            const next = rule();
            if (!next || !result?.followed) return;
            const ok = await run({
              op: "add",
              ...next,
              example: {
                send: message.trim(),
                expect:
                  next.kind === "handover"
                    ? "handover"
                    : next.kind === "always"
                      ? "answer"
                      : "decline",
              },
            });
            if (ok) onClose();
          }}
        >
          <div className="ally-field">
            <label className="ally-field__label" htmlFor={ids.a}>
              {kind === "never" ? a.neverLabel : kind === "always" ? a.whenLabel : a.handoverLabel}
            </label>
            <Input
              id={ids.a}
              className="ally-input w-full"
              maxLength={kind === "never" ? 185 : 200}
              placeholder={
                kind === "never" ? a.neverPh : kind === "always" ? a.whenPh : a.handoverPh
              }
              value={when}
              onChange={e => {
                setWhen(e.target.value);
                reset();
              }}
            />
          </div>
          {kind === "always" && (
            <div className="ally-field">
              <label className="ally-field__label" htmlFor={ids.b}>
                {a.sayLabel}
              </label>
              <Input
                id={ids.b}
                className="ally-input w-full"
                maxLength={200}
                placeholder={a.sayPh}
                value={say}
                onChange={e => {
                  setSay(e.target.value);
                  reset();
                }}
              />
            </div>
          )}
          {kind === "handover" && !view.handoverOn && (
            <p className="ally-rules__warn">{a.handoverOff}</p>
          )}

          <h3>{a.tryTitle}</h3>
          <p className="ally-small">{a.tryHint}</p>
          <div className="ally-field">
            <Input
              id={ids.try}
              aria-label={a.tryTitle}
              className="ally-input w-full"
              maxLength={500}
              placeholder={a.tryPh}
              value={message}
              onChange={e => {
                setMessage(e.target.value);
                reset();
              }}
            />
          </div>
          <Button
            variant={ButtonVariant.SECONDARY}
            type="button"
            disabled={!ready || !message.trim() || tried.isLoading}
            onClick={async () => {
              setTryError(null);
              const next = rule();
              if (!next) return;
              try {
                const out = await tryRule({
                  id: botId,
                  rule: next,
                  message: message.trim(),
                }).unwrap();
                setResult(out);
              } catch {
                setTryError(GR1.added.tryFailed);
              }
            }}
          >
            {tried.isLoading ? a.trying : a.tryBtn}
          </Button>
          {tryError && (
            <p className="ally-error" role="alert">
              {tryError}
            </p>
          )}
          {result && (
            <div data-testid="try-rule-result">
              <p className="ally-rules__bubble ally-rules__bubble--out">{message}</p>
              <p className="ally-rules__bubble">{result.reply}</p>
              <p
                className={`ally-rules__verdict ally-rules__verdict--${result.followed ? "pass" : "fail"}`}
                role="status"
              >
                {result.followed
                  ? `${a.tryPass} ${a.trySaved}`
                  : result.applies
                    ? a.tryFail
                    : GR1.added.tryNotApplicable}
              </p>
            </div>
          )}
          {error && (
            <p className="ally-error" role="alert">
              {error}
            </p>
          )}
          <div className="ally-rules__actions">
            <Button
              variant={ButtonVariant.PRIMARY}
              type="submit"
              disabled={!result?.followed || busy}
            >
              {a.save}
            </Button>
            {!result?.followed && <span className="ally-small">{a.needTry}</span>}
          </div>
        </form>
      )}
    </Sheet>
  );
};

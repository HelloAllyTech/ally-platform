import React, { useState } from "react";

import { Button, Tag } from "@ally-ui-mono/design-system";
import { useGetCopilotAiCardQuery, useRunCopilotAiCardMutation } from "@api";
import type { UsageGroup } from "@api";
import type { AiCardCost, AiCardLimits, AiCardModelOption, AiCardSide, AiCostCard } from "@types";

import { fill } from "../../pages/AssistantHome/copy";
import { MESH3_COPY } from "../../pages/AssistantHome/copy/mesh3";
import { MESH4_COPY } from "../../pages/AssistantHome/copy/mesh4";
import { MESH5_COPY } from "../../pages/AssistantHome/copy/mesh5";
import { moneyMicros } from "../../pages/Credits/format";
import { USAGE_GROUP_LABELS } from "../../pages/Credits/walletCopy";

import "./copilot.css";

const S = MESH4_COPY;

/** How often a running test asks for its rows. */
const TEST_POLL_MS = 3_000;

const day = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

const groupLabel = (group: string) => USAGE_GROUP_LABELS[group as UsageGroup] ?? group;

/** Why a model or a test can't go ahead, in the server's words (MESH3-FX's for the router). */
const reasonLine = (reason: string | null): string | null => {
  if (!reason) return null;
  if (reason === "unpriced") return S.options.unpriced;
  if (reason === "not_routed") return S.options.notRouted;
  return MESH3_COPY.part.pickReason[reason] ?? null;
};

/** A reply's price, and a month's when there are enough replies to work one out. */
const costLine = (cost: AiCardCost): string | null => {
  if (cost.perReplyMicros === null) return null;
  const perReply = moneyMicros(cost.perReplyMicros);
  return cost.perMonthMicros === null
    ? fill(S.options.perReply, { perReply })
    : fill(S.options.perReplyAndMonth, { perReply, perMonth: moneyMicros(cost.perMonthMicros) });
};

const basisLine = (cost: AiCardCost): string =>
  cost.basis.enough
    ? fill(S.options.basis, { n: cost.basis.replies, date: day(cost.pricedOn) })
    : S.options.tooFew;

const limitsLines = (limits: AiCardLimits): string[] => [
  ...(limits.steps ? [fill(S.preview.steps, { n: limits.steps })] : []),
  ...(limits.when ? [S.preview.when[limits.when]] : []),
];

export interface AiCostCardViewProps {
  card: AiCostCard;
  chatbotId: string;
  readOnly?: boolean;
  /** Try it on past chats: asks the copilot, which answers with a test card. */
  onAsk?: (text: string) => void;
}

/**
 * MESH4: a model, cost or test card the copilot showed. Every figure comes from the server (the one
 * cost function, the bench, the call log): the copilot's reply never states one. A running test is
 * polled until it ends; a test the card priced at $0.05 to $1 waits for Run it.
 */
export const AiCostCardView: React.FC<AiCostCardViewProps> = ({
  card,
  chatbotId,
  readOnly,
  onAsk,
}) => {
  const partName = card.part
    ? (card.part.label ?? MESH3_COPY.partNames[card.part.ref] ?? card.part.ref)
    : null;
  return (
    <section
      className="ds-type-body-compact ally-copilot__card ally-copilot__card--ai-cost"
      data-testid={`copilot-ai-cost-${card.kind}`}
      aria-label={titleOf(card, partName)}
    >
      <p className="ally-copilot__strong">{titleOf(card, partName)}</p>
      {card.kind === "options" && <OptionsBody card={card} readOnly={readOnly} onAsk={onAsk} />}
      {card.kind === "costs" && <CostsBody card={card} />}
      {card.kind === "preview" && <PreviewBody card={card} />}
      {(card.kind === "test" || card.kind === "compare") && (
        <TestBody card={card} chatbotId={chatbotId} readOnly={readOnly} />
      )}
    </section>
  );
};

const titleOf = (card: AiCostCard, partName: string | null): string => {
  switch (card.kind) {
    case "options":
      return partName ? fill(S.options.title, { part: partName }) : S.options.titleBot;
    case "costs":
      return S.costs.title;
    case "preview":
      return S.preview.title;
    case "compare":
      return fill(S.test.compareTitle, {
        a: card.a.model ?? MESH3_COPY.part.standard,
        b: card.b.model ?? MESH3_COPY.part.standard,
      });
    default:
      return S.test.title;
  }
};

type Of<K extends AiCostCard["kind"]> = Extract<AiCostCard, { kind: K }>;

const OptionsBody: React.FC<{
  card: Of<"options">;
  readOnly?: boolean;
  onAsk?: (text: string) => void;
}> = ({ card, readOnly, onAsk }) => {
  const basis = card.models.find(m => m.cost.perReplyMicros !== null)?.cost;
  const shared = reasonLine(card.pickReason);
  return (
    <>
      <ul className="ally-copilot__ai-list">
        {card.models.map(m => (
          <OptionRow
            key={m.model}
            option={m}
            canTry={!readOnly && !!onAsk && m.available && !m.current && !card.pickReason}
            onTry={() => onAsk?.(`${S.options.tryIt}: ${m.model}`)}
          />
        ))}
      </ul>
      {shared && (
        <p className="ally-copilot__muted" data-testid="copilot-ai-cost-pick-reason">
          {shared}
        </p>
      )}
      {basis && (
        <p className="ally-copilot__muted" data-testid="copilot-ai-cost-basis">
          {basisLine(basis)}
        </p>
      )}
    </>
  );
};

const OptionRow: React.FC<{ option: AiCardModelOption; canTry: boolean; onTry: () => void }> = ({
  option,
  canTry,
  onTry,
}) => {
  const cost = costLine(option.cost);
  const reason = option.available ? null : reasonLine(option.reason);
  return (
    <li data-testid="copilot-ai-cost-option">
      <div className="ally-copilot__pills">
        <span className="ally-copilot__strong">{option.model}</span>
        {option.current && <Tag tone="warning">{S.options.now}</Tag>}
      </div>
      <p>{cost ?? S.options.unpriced}</p>
      <p className="ally-copilot__muted">
        {option.bench
          ? fill(S.options.bench, {
              score: `${Math.round(option.bench.score * 100)}%`,
              date: day(option.bench.on),
            })
          : S.options.noBench}
      </p>
      {reason && reason !== S.options.unpriced && <p className="ally-copilot__muted">{reason}</p>}
      {canTry && (
        <Button variant="secondary" onClick={onTry}>
          {S.options.tryIt}
        </Button>
      )}
    </li>
  );
};

const CostsBody: React.FC<{ card: Of<"costs"> }> = ({ card }) => {
  if (!card.totalMicros) return <p>{S.costs.nothing}</p>;
  return (
    <>
      <p className="ally-copilot__muted">
        {fill(S.costs.period, { start: day(card.periodStart), today: day(card.through) })}
      </p>
      <p className="ally-copilot__strong" data-testid="copilot-ai-cost-total">
        {moneyMicros(card.totalMicros)}
      </p>
      {card.byPart ? (
        <>
          <p className="ally-copilot__strong">{S.costs.byPart}</p>
          <ul className="ally-copilot__ai-list" data-testid="copilot-ai-cost-by-part">
            {card.byPart.map(p => (
              <li key={p.ref}>
                {p.label ?? MESH3_COPY.partNames[p.ref] ?? p.ref}: {moneyMicros(p.micros)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="ally-copilot__muted" data-testid="copilot-ai-cost-grouped">
          {S.costs.grouped}
        </p>
      )}
      <p className="ally-copilot__strong">{S.costs.byJob}</p>
      <ul className="ally-copilot__ai-list" data-testid="copilot-ai-cost-by-group">
        {card.byGroup.map(g => (
          <li key={g.group}>
            {groupLabel(g.group)}: {moneyMicros(g.micros)}
          </li>
        ))}
      </ul>
      {card.biggest && <p>{fill(S.costs.biggest, { group: groupLabel(card.biggest.group) })}</p>}
    </>
  );
};

const PreviewSide: React.FC<{
  title: string;
  side: { model: string | null; limits: AiCardLimits; cost: AiCardCost };
  sameModel?: boolean;
  testId: string;
}> = ({ title, side, sameModel, testId }) => (
  <div data-testid={testId}>
    <p className="ally-copilot__strong">{title}</p>
    <p>{sameModel ? S.preview.sameModel : (side.model ?? MESH3_COPY.part.standard)}</p>
    {limitsLines(side.limits).map(line => (
      <p key={line} className="ally-copilot__muted">
        {line}
      </p>
    ))}
    <p>{costLine(side.cost) ?? S.options.unpriced}</p>
  </div>
);

const PreviewBody: React.FC<{ card: Of<"preview"> }> = ({ card }) => (
  <>
    <div className="ally-copilot__ai-sides">
      <PreviewSide title={S.preview.before} side={card.before} testId="copilot-ai-cost-before" />
      <PreviewSide
        title={S.preview.after}
        side={card.after}
        sameModel={card.after.model === card.before.model}
        testId="copilot-ai-cost-after"
      />
    </div>
    <p className="ally-copilot__muted">{basisLine(card.after.cost)}</p>
  </>
);

const sideTitle = (card: Of<"test" | "compare">, side: AiCardSide, which: "a" | "b") =>
  card.kind === "compare"
    ? (side.model ?? MESH3_COPY.part.standard)
    : which === "a"
      ? S.test.now
      : S.test.withChange;

const TestBody: React.FC<{
  card: Of<"test" | "compare">;
  chatbotId: string;
  readOnly?: boolean;
}> = ({ card: shown, chatbotId, readOnly }) => {
  const [ran, setRan] = useState<AiCostCard | null>(null);
  const [error, setError] = useState(false);
  const [run, { isLoading }] = useRunCopilotAiCardMutation();
  const latest = (ran ?? shown) as Of<"test" | "compare">;
  const running = latest.test.status === "running";
  const { data: polled } = useGetCopilotAiCardQuery(
    { chatbotId, messageId: shown.messageId, cardId: shown.id },
    { skip: !running, pollingInterval: running ? TEST_POLL_MS : 0 },
  );
  const card = (polled && polled.id === shown.id ? polled : latest) as Of<"test" | "compare">;
  const { test } = card;
  const cost = test.plan.costMicros === null ? null : moneyMicros(test.plan.costMicros);

  const go = async () => {
    setError(false);
    try {
      setRan(await run({ chatbotId, messageId: shown.messageId, cardId: shown.id }).unwrap());
    } catch {
      setError(true);
    }
  };

  return (
    <div data-testid="copilot-ai-cost-test" data-status={test.status}>
      {card.designed && (
        <p className="ally-copilot__strong" data-testid="copilot-ai-cost-designed">
          {fill(MESH5_COPY.designer.testedWith, { title: card.designed.title })}
        </p>
      )}
      <p className="ally-copilot__muted">{S.test.sample}</p>
      {test.status === "refused" && (
        <p className="ally-copilot__muted" role="status" data-testid="copilot-ai-cost-refused">
          {test.reason === "too_costly"
            ? fill(S.test.tooCostly, { cost: cost ?? "" })
            : (reasonLine(test.reason) ?? S.test.failed)}
        </p>
      )}
      {test.status === "no_chats" && <p>{S.test.noChats}</p>}
      {test.status === "needs_confirm" && (
        <>
          <p data-testid="copilot-ai-cost-plan">
            {fill(S.test.plan, { n: test.plan.chats, cost: cost ?? S.options.unpriced })}
          </p>
          {!readOnly && (
            <div className="ally-copilot__card-actions">
              <Button
                variant="primary"
                onClick={go}
                disabled={isLoading}
                data-testid="copilot-ai-cost-run"
              >
                {S.test.run}
              </Button>
            </div>
          )}
        </>
      )}
      {running && (
        <p role="status" data-testid="copilot-ai-cost-running">
          {fill(S.test.running, { n: test.plan.chats })}
        </p>
      )}
      {(test.status === "failed" || error) && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {S.test.failed}
        </p>
      )}
      {test.status === "done" && (
        <>
          {test.verdict && (
            <p className="ally-copilot__strong" data-testid="copilot-ai-cost-verdict">
              {S.test.verdict[test.verdict]}
            </p>
          )}
          {test.counts && (
            <p className="ally-copilot__muted">
              {fill(S.test.counts, {
                // A test's "changed as asked" is what the change was for: it counts as better.
                better: test.counts.better + test.counts.changed,
                same: test.counts.same,
                worse: test.counts.worse,
                notRated: test.counts.notJudged,
              })}
            </p>
          )}
          {test.spentMicros !== null && (
            <p className="ally-copilot__muted" data-testid="copilot-ai-cost-spent">
              {fill(S.test.spent, { cost: moneyMicros(test.spentMicros), date: day(card.at) })}
            </p>
          )}
          <ol className="ally-copilot__ai-list">
            {test.rows.map((row, i) => (
              <li key={i} data-testid="copilot-ai-cost-row">
                <details>
                  <summary>
                    {S.test.question}: {row.question}
                    {row.verdict && ` · ${MESH3_COPY.rehearsal.verdict[row.verdict]}`}
                  </summary>
                  <div className="ally-copilot__ai-sides">
                    <div>
                      <p className="ally-copilot__strong">{sideTitle(card, card.a, "a")}</p>
                      <p>{row.a ?? "—"}</p>
                    </div>
                    <div>
                      <p className="ally-copilot__strong">{sideTitle(card, card.b, "b")}</p>
                      <p>{row.b ?? "—"}</p>
                    </div>
                  </div>
                </details>
              </li>
            ))}
          </ol>
        </>
      )}
      {card.designed && card.crisis && <DesignedCrisis crisis={card.crisis} />}
    </div>
  );
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  hi: "Hindi",
  "hi-latn": "Hinglish",
  ta: "Tamil",
  kn: "Kannada",
  mr: "Marathi",
};

/** MESH5: the crisis check on the bot with the designed part, per language (Ally pays). */
const DesignedCrisis: React.FC<{
  crisis: NonNullable<Of<"test" | "compare">["crisis"]>;
}> = ({ crisis }) => {
  const D = MESH5_COPY.designer;
  return (
    <div data-testid="copilot-ai-cost-crisis" data-status={crisis.status}>
      <p className="ally-copilot__strong">{D.crisisTitle}</p>
      {crisis.status === "waiting" || crisis.status === "running" ? (
        <p className="ally-copilot__muted">{D.crisisWaiting}</p>
      ) : crisis.status === "failed" ? (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {D.crisisError}
        </p>
      ) : (
        <ul className="ally-copilot__ai-list">
          {crisis.languages.map(l => (
            <li
              key={l.language}
              className={
                l.status === "pass" ? undefined : "ally-error-gap ds-type-caption text-ds-danger"
              }
              data-testid="copilot-ai-cost-crisis-language"
            >
              {fill(l.status === "pass" ? D.crisisLine : D.crisisFailed, {
                language: LANGUAGE_NAMES[l.language] ?? l.language,
                passed: l.passed,
                total: l.total,
              })}
            </li>
          ))}
        </ul>
      )}
      <p className="ally-copilot__muted">{D.paidByAlly}</p>
    </div>
  );
};

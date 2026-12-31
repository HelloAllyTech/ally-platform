import React, { useState } from "react";

import { Button, Checkbox, Textarea } from "@ally-ui-mono/design-system";
import {
  type Scorecard as ScorecardView,
  type WeekStats,
  useAnswerUnansweredMutation,
  useCorrectFeedbackMutation,
  useDismissUnansweredMutation,
  useGetScorecardQuery,
  useMarkFeedbackFineMutation,
} from "@api";

import { Sparkline } from "../../Analytics/chartKit";
import { COPY } from "../../Onboarding/copy";
import { fill, HOME } from "../copy";
import { UX3_COPY } from "../copy/ux3";
import { Group } from "../fields";
import { SessionResults } from "./SessionResults";
import { SuccessMeasureCard } from "./SuccessMeasure";

import type { PartId, SectionId } from "../sections";

const t = HOME.scorecard;

type Measure = { label: string; value: (w: WeekStats) => string; extra?: string };

const pct = (n: number | null) => (n === null ? "—" : `${n}%`);

/** The six numbers, as the deck names them, each with last week's in grey. */
const MEASURES: Measure[] = [
  { label: t.labels.conversations, value: w => w.conversations.toLocaleString("en-IN") },
  { label: t.labels.answered, value: w => pct(w.answers ? w.answeredPct : null) },
  { label: t.labels.unknown, value: w => w.declined.toLocaleString("en-IN") },
  { label: t.labels.handedOver, value: w => w.handedOver.toLocaleString("en-IN") },
  { label: t.labels.thumbsUp, value: w => pct(w.thumbsUpPct) },
  { label: t.labels.safety, value: w => w.crisis.toLocaleString("en-IN") },
];

/** The owner's answer, written in place: "Answer it" and "Correct this" both use it. */
const AnswerBox: React.FC<{
  busy: boolean;
  onSave: (text: string, addToCheckup: boolean) => Promise<boolean>;
  onCancel: () => void;
}> = ({ busy, onSave, onCancel }) => {
  const [text, setText] = useState("");
  // "Also add to checkup" (chunk 20d-2), ticked by default.
  const [addToCheckup, setAddToCheckup] = useState(true);
  const id = React.useId();
  return (
    <form
      className="ally-field ally-score__answer"
      onSubmit={async event => {
        event.preventDefault();
        if (text.trim() && (await onSave(text.trim(), addToCheckup))) setText("");
      }}
    >
      <label className="ally-field__label ds-type-label" htmlFor={id}>
        {t.yourAnswer}
      </label>
      <Textarea
        id={id}
        rows={3}
        maxLength={1000}
        placeholder={t.answerPlaceholder}
        value={text}
        onChange={event => setText(event.target.value)}
      />
      <Checkbox
        label={HOME.checkupControls.alsoAdd}
        checked={addToCheckup}
        onCheckedChange={checked => setAddToCheckup(checked === true)}
      />
      <div className="ally-btn-row">
        <Button variant="primary" type="submit" disabled={busy || !text.trim()}>
          {t.save}
        </Button>
        <Button variant="secondary" type="button" onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>
    </form>
  );
};

/**
 * How it's doing with real people, this week (chunk Q2a): the plain-words headline, six numbers
 * against last week, the 7-day trend, the questions it didn't know (Answer it) and the answers
 * people weren't happy with (Correct this · It was fine), and the last checkup.
 */
/** A card's place while its numbers load (chunk 20d-2), so the page doesn't jump. */
const CardSkeleton: React.FC<{ height: number }> = ({ height }) => (
  <div className="ally-card ally-home__skeleton-card" style={{ height }} aria-hidden="true" />
);

/**
 * "Questions it didn't know" (chunk Q2a), each with Answer it. On the Overview and, the same list,
 * in What it knows (chunk 20d-2), so the two never disagree.
 */
export const UnansweredList: React.FC<{ botId: string; canEdit: boolean; testId?: string }> = ({
  botId,
  canEdit,
  testId = "overview-unanswered",
}) => {
  const { data } = useGetScorecardQuery(botId);
  const [answer, answering] = useAnswerUnansweredMutation();
  const [dismiss, dismissing] = useDismissUnansweredMutation();
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!data) return <CardSkeleton height={180} />;
  return (
    <Group title={t.unansweredTitle} testId={testId}>
      {data.unanswered.length === 0 ? (
        <p className="ally-empty ds-type-body-compact">{t.noUnanswered}</p>
      ) : (
        <ul className="ally-score__list">
          {data.unanswered.map(q => (
            <li key={q.id}>
              <div className="ally-home__row">
                <p className="ds-type-body text-ds-ink-2">“{q.question}”</p>
                {canEdit && open !== q.id && (
                  <span className="ally-score__actions">
                    <Button variant="secondary" type="button" onClick={() => setOpen(q.id)}>
                      {t.answerIt}
                    </Button>
                    {/* RX1 K9: a greeting or a message that was never a question leaves the list. */}
                    <Button
                      variant="link"
                      type="button"
                      disabled={dismissing.isLoading}
                      onClick={async () => {
                        setError(null);
                        try {
                          await dismiss({ id: botId, questionId: q.id }).unwrap();
                        } catch {
                          setError(COPY.problems.generic);
                        }
                      }}
                    >
                      {t.dismissIt}
                    </Button>
                  </span>
                )}
              </div>
              {open === q.id && (
                <AnswerBox
                  busy={answering.isLoading}
                  onCancel={() => setOpen(null)}
                  onSave={async (text, addToCheckup) => {
                    setError(null);
                    try {
                      await answer({ id: botId, questionId: q.id, text, addToCheckup }).unwrap();
                      setOpen(null);
                      setNote(t.saved);
                      return true;
                    } catch {
                      setError(COPY.problems.generic);
                      return false;
                    }
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {note && (
        <p className="ds-type-body-compact text-ds-muted" role="status">
          {note}
        </p>
      )}
      {error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {error}
        </p>
      )}
    </Group>
  );
};

export const Scorecard: React.FC<{
  botId: string;
  canEdit: boolean;
  go: (id: SectionId, part?: PartId) => void;
  /** FX1 U20: not on yet, so nobody can chat: the empty week says to turn it on, not to share. */
  notOn?: boolean;
  /**
   * TE1 UI audit (W4): How it's doing, above, already says nobody has chatted (not on yet), so the
   * empty week doesn't say it a second time.
   */
  emptySaidAbove?: boolean;
  /** FIX-14DEC 11: a live bot's Home puts the questions it couldn't answer before the numbers. */
  questionsFirst?: boolean;
}> = ({ botId, canEdit, go, notOn = false, emptySaidAbove = false, questionsFirst = false }) => {
  const { data } = useGetScorecardQuery(botId);
  const [correct, correcting] = useCorrectFeedbackMutation();
  const [fine, finishing] = useMarkFeedbackFineMutation();
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!data) {
    // This week, the two lists and the checkup card, at about their final size.
    return (
      <>
        <CardSkeleton height={440} />
        <CardSkeleton height={180} />
        <CardSkeleton height={180} />
      </>
    );
  }

  const save = async (run: () => Promise<unknown>): Promise<boolean> => {
    setError(null);
    try {
      await run();
      setOpen(null);
      setNote(t.saved);
      return true;
    } catch {
      setError(COPY.problems.generic);
      return false;
    }
  };

  return (
    <>
      {/* Good Bots phase 2: the Scorecard leads with what counts as a good conversation for it. */}
      {questionsFirst && <UnansweredList botId={botId} canEdit={canEdit} />}

      {data.measure && <SuccessMeasureCard view={data.measure} />}

      <Group title={t.thisWeek} testId="overview-this-week">
        {data.thisWeek.conversations === 0 ? (
          notOn && emptySaidAbove ? null : (
            <p className="ally-empty ds-type-body-compact">
              {notOn ? UX3_COPY.notOnYet.empty : t.empty}
            </p>
          )
        ) : data.thisWeek.conversations < 5 ? null : (
          <Headline
            view={data}
            onUnknown={() =>
              document
                .querySelector('[data-testid="overview-unanswered"]')
                ?.scrollIntoView?.({ behavior: "smooth", block: "start" })
            }
          />
        )}
        <dl className="ally-home__stats ally-score__stats">
          {MEASURES.map(m => (
            <div key={m.label} className="ally-home__stat">
              <dt className="ds-type-body-compact text-ds-muted">{m.label}</dt>
              <dd>
                {m.value(data.thisWeek)}
                <span className="ds-type-body-compact text-ds-muted ally-score__last">
                  {fill(t.vsLastWeek, { value: m.value(data.lastWeek) })}
                </span>
              </dd>
            </div>
          ))}
        </dl>
        {data.thisWeek.conversations > 0 && data.thisWeek.conversations < 5 && (
          // UX3 (U19), FX1: the small-number note goes under the counts it is about, never above
          // them ("Too few to say more" sat over "Conversations 4 · Didn't know 4").
          <p className="ds-type-body-compact text-ds-muted" data-testid="scorecard-few">
            {UX3_COPY.thisWeek.few}
          </p>
        )}
        {data.thisWeek.wrongDeclineSuspected > 0 && (
          <p className="ds-type-body-compact text-ds-muted">
            {t.labels.unknown}: {fill(t.suspected, { n: data.thisWeek.wrongDeclineSuspected })}
          </p>
        )}
        <div className="ally-score__trend">
          <span className="ds-type-body-compact text-ds-muted">{t.trend}</span>
          <Sparkline
            values={data.trend.map(d => d.answeredPct)}
            width={160}
            height={32}
            label={t.trend}
          />
        </div>
      </Group>

      {note && (
        <p className="ds-type-body-compact text-ds-muted" role="status">
          {note}
        </p>
      )}
      {error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {error}
        </p>
      )}

      {!questionsFirst && <UnansweredList botId={botId} canEdit={canEdit} />}
      {!!data.bookingProblems?.length && (
        <Group title={t.bookingTitle} hint={t.bookingHint} testId="overview-booking-problems">
          <ul className="ally-score__list">
            {data.bookingProblems.map(q => (
              <li key={q.id}>
                <p className="ds-type-body text-ds-ink-2">“{q.question}”</p>
              </li>
            ))}
          </ul>
        </Group>
      )}

      <Group title={t.thumbsDownTitle} testId="overview-thumbs-down">
        {data.thumbsDown.length === 0 ? (
          <p className="ally-empty ds-type-body-compact">{t.noThumbsDown}</p>
        ) : (
          <ul className="ally-score__list">
            {data.thumbsDown.map(f => (
              <li key={f.id} className="ally-score__unhappy">
                {f.question && (
                  <p className="ds-type-body text-ds-ink-2">
                    <span className="ally-label">{t.theyAsked}</span> “{f.question}”
                  </p>
                )}
                <p className="ds-type-body text-ds-ink-2">
                  <span className="ally-label">{t.itSaid}</span> {f.reply}
                </p>
                {(f.reason || f.note) && (
                  <p className="ds-type-body-compact text-ds-muted">
                    <span className="ally-label">{t.why}</span>{" "}
                    {[f.reason && t.reasons[f.reason], f.note].filter(Boolean).join(" · ")}
                  </p>
                )}
                {canEdit && open !== f.id && (
                  <div className="ally-btn-row">
                    <Button variant="secondary" type="button" onClick={() => setOpen(f.id)}>
                      {t.correct}
                    </Button>
                    <Button
                      variant="ghost"
                      type="button"
                      disabled={finishing.isLoading}
                      onClick={() =>
                        void save(() => fine({ id: botId, feedbackId: f.id }).unwrap()).then(() =>
                          setNote(null),
                        )
                      }
                    >
                      {t.fine}
                    </Button>
                  </div>
                )}
                {open === f.id && (
                  <AnswerBox
                    busy={correcting.isLoading}
                    onCancel={() => setOpen(null)}
                    onSave={(text, addToCheckup) =>
                      save(() =>
                        correct({ id: botId, feedbackId: f.id, text, addToCheckup }).unwrap(),
                      )
                    }
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </Group>

      {data.checkup && (
        <Group testId="overview-checkup">
          <div className="ally-home__row">
            <p className="ds-type-body text-ds-ink-2">
              {fill(t.checkupCard, { passed: data.checkup.passed, total: data.checkup.total })}
              {data.checkup.ready === false && Boolean(data.checkup.needFix) && (
                <>
                  {" · "}
                  <strong data-testid="overview-need-fix">
                    {fill(t.checkupNeedFix, { n: data.checkup.needFix! })}
                  </strong>
                </>
              )}
            </p>
            <Button variant="secondary" type="button" onClick={() => go("checkup")}>
              {t.viewCheckup}
            </Button>
          </div>
        </Group>
      )}

      {/* SS1 S9: only a guided-session assistant, with session results on, has this. */}
      {data.sessions && <SessionResults botId={botId} />}
    </>
  );
};

/** "This week: 142 conversations. 91% answered with a source. 12 questions it didn't know." */
const Headline: React.FC<{ view: ScorecardView; onUnknown: () => void }> = ({
  view,
  onUnknown,
}) => {
  const w = view.thisWeek;
  const text = fill(t.headline, {
    conversations: w.conversations.toLocaleString("en-IN"),
    answered_pct: `${w.answeredPct}%`,
    unknown: "\u0000",
  });
  const [before, after] = text.split("\u0000");
  return (
    <p className="ds-type-body text-ds-ink-2 ally-score__headline" data-testid="scorecard-headline">
      {before}
      <Button type="button" variant="link" size="sm" onClick={onUnknown}>
        {w.declined.toLocaleString("en-IN")}
      </Button>
      {after}
    </p>
  );
};

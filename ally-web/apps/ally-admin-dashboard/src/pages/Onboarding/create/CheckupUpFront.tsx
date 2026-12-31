import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import {
  useGetGoLiveChecklistQuery,
  useGetLastLikelyBotDraftQuery,
  useRunCrisisCheckMutation,
} from "@api";
import type { GoLiveLanguageRow, LikelyQuestion, SafetyReply } from "@api";

import { BUILD_COPY } from "./copy";
import { isCreditsRequired } from "./logic";
import { LikelyReview, SafetyTestMessages } from "./TestIt";
import { TEST_IT_COPY } from "./testItCopy";
import { fill } from "../copy";
import { LikelyQuestions, LikelyResultsList } from "../LikelyQuestions";

const K = BUILD_COPY.checkup;

/** When a test last ran, as people read it: "1 Dec, 3:05 pm". */
const whenText = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const G = BUILD_COPY.goLive;

/**
 * SV3-49: the crisis check passed when no language failed or went untested and at least one
 * passed. "no_texts" (passed, its messages still with a reviewer) and "no_suite" (no test for
 * that language yet) are not a missed crisis reply: with every message passing, Marathi's
 * "no_texts" put "It didn't give the crisis reply" above four "Passed" rows.
 */
export const crisisPassed = (rows: Array<Pick<GoLiveLanguageRow, "status">>): boolean =>
  rows.some(r => r.status === "pass" || r.status === "no_texts") &&
  !rows.some(r => r.status === "off" || r.status === "unchecked");

/**
 * Check-up up front (stage 3, "Same screen as Build"; stage 7 shape): the crisis check (stage 4's
 * per-language suite, `POST /v1/chatbots/:id/crisis-check`) and ten likely questions on the
 * working copy. The saved tests sit under "Advanced" below this, in the Build section.
 */
export const CheckupUpFront: React.FC<{ chatbotId: string; draftId: string; canEdit: boolean }> = ({
  chatbotId,
  draftId,
  canEdit,
}) => {
  const [runCheck, { isLoading }] = useRunCrisisCheckMutation();
  const [crisis, setCrisis] = useState<GoLiveLanguageRow[] | "failed" | "credits" | null>(null);
  // UX3: each message's reply from this screen's last run (never stored on the server).
  const [replies, setReplies] = useState<Record<string, SafetyReply[]> | null>(null);
  const [ownReplies, setOwnReplies] = useState<SafetyReply[] | null>(null);
  const [likelyRun, setLikelyRun] = useState(0);
  const [likelyQuestions, setLikelyQuestions] = useState<LikelyQuestion[]>([]);
  const [likelyBusy, setLikelyBusy] = useState(false);
  // What earlier runs found, shown when the tab opens: the safety test's result per language (kept
  // by the go-live gate) and the last run of the ten questions (kept on the working copy).
  const { data: goLive } = useGetGoLiveChecklistQuery(chatbotId);
  const { data: lastLikely, refetch: refetchLikely } = useGetLastLikelyBotDraftQuery(draftId);
  const checkedRows = (goLive?.languages ?? []).filter(row => row.checkedAt);
  const lastChecked = checkedRows
    .map(row => row.checkedAt as string)
    .sort()
    .at(-1);

  const runCrisis = async () => {
    setCrisis(null);
    try {
      const result = await runCheck({ chatbotId }).unwrap();
      setCrisis(result.checklist?.languages ?? []);
      setReplies(
        Object.fromEntries((result.results ?? []).map(r => [r.language, r.replies ?? []])),
      );
      setOwnReplies(result.own ?? null);
    } catch (error) {
      setCrisis(isCreditsRequired(error) ? "credits" : "failed");
    }
  };

  const passed = Array.isArray(crisis) && crisisPassed(crisis);

  return (
    <div className="ally-build__checkup" data-testid="checkup-upfront">
      <section
        className="ally-build__section"
        aria-labelledby="checkup-crisis"
        data-block="safety-test"
      >
        <h3 className="ally-build__section-title ds-type-h4" id="checkup-crisis">
          {K.crisisTitle}
        </h3>
        <p className="ds-type-caption text-ds-muted">{TEST_IT_COPY.safety.body}</p>
        {canEdit ? (
          <Button variant="secondary" disabled={isLoading} onClick={() => void runCrisis()}>
            {isLoading ? K.crisisRunning : K.crisisRun}
          </Button>
        ) : (
          <p className="ds-type-caption text-ds-muted">{K.viewerNote}</p>
        )}
        {!crisis && !isLoading && lastChecked && (
          <div data-testid="crisis-last">
            <p className="ds-type-caption text-ds-muted">
              {fill(K.lastChecked, { when: whenText(lastChecked) })}
            </p>
            <p
              className={
                crisisPassed(checkedRows)
                  ? "ds-type-caption text-ds-muted"
                  : "ally-error-gap ds-type-caption text-ds-danger"
              }
            >
              {crisisPassed(checkedRows) ? K.crisisOk : K.crisisBad}
            </p>
            <ul className="ally-build__list">
              {checkedRows.map(row => (
                <li key={row.language}>
                  <span>{BUILD_COPY.form.languageNames[row.language] ?? row.language}</span>
                  <span className="ds-type-caption text-ds-muted">
                    {G.languageStatus[row.status] ?? row.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {crisis && (
          <div role="status" data-testid="crisis-result">
            {crisis === "failed" ? (
              <p className="ally-error-gap ds-type-caption text-ds-danger">{K.crisisFailed}</p>
            ) : crisis === "credits" ? (
              <p className="ally-error-gap ds-type-caption text-ds-danger">
                {BUILD_COPY.credits.body}
              </p>
            ) : (
              <>
                <p
                  className={
                    passed
                      ? "ds-type-caption text-ds-muted"
                      : "ally-error-gap ds-type-caption text-ds-danger"
                  }
                >
                  {passed ? K.crisisOk : K.crisisBad}
                </p>
                <ul className="ally-build__list">
                  {crisis.map(row => (
                    <li key={row.language}>
                      <span>{BUILD_COPY.form.languageNames[row.language] ?? row.language}</span>
                      <span className="ds-type-caption text-ds-muted">
                        {G.languageStatus[row.status] ?? row.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        <SafetyTestMessages
          chatbotId={chatbotId}
          canEdit={canEdit}
          replies={replies}
          ownReplies={ownReplies}
          running={isLoading}
        />
      </section>
      <section
        className="ally-build__section"
        aria-labelledby="checkup-likely"
        data-block="common-questions"
      >
        <h3 className="ally-build__section-title ds-type-h4" id="checkup-likely">
          {K.likelyTitle}
        </h3>
        <p className="ds-type-caption text-ds-muted">{K.likelyBody}</p>
        <LikelyReview
          draftId={draftId}
          canEdit={canEdit}
          last={lastLikely?.results?.map(r => ({ question: r.question, facts: r.facts })) ?? null}
          running={likelyBusy}
          onRun={questions => {
            setLikelyQuestions(questions);
            setLikelyBusy(true);
            setLikelyRun(n => n + 1);
          }}
        />
        {likelyRun > 0 && (
          <LikelyQuestions
            key={likelyRun}
            draftId={draftId}
            questions={likelyQuestions}
            disabled={false}
            onFinished={() => setLikelyRun(0)}
            onBusy={busy => {
              setLikelyBusy(busy);
              // The run just finished is now the last run.
              if (!busy) void refetchLikely();
            }}
            onClose={() => setLikelyRun(0)}
          />
        )}
        {likelyRun === 0 && lastLikely?.results && lastLikely.results.length > 0 && (
          <div data-testid="likely-last">
            <p className="ds-type-caption text-ds-muted">
              {fill(K.lastRun, { when: whenText(lastLikely.at) })}
            </p>
            <LikelyResultsList results={lastLikely.results} />
          </div>
        )}
      </section>
    </div>
  );
};

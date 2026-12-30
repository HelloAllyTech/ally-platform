import React, { useState } from "react";

import { toast } from "sonner";

import { Button, Dialog, InlineMessage, Tag } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubDraftPart,
  useCheckHubIdeaPageMutation,
  useSendHubIdeaAgainMutation,
} from "@api/productHubOwnerDecisions";
import type { HubIdeaPage, HubPageCheck, HubPrdEdit } from "@api/productHubShelf";

import { myPageCopy as c, prdCopy } from "./copy";
import { PrdEdit } from "./PrdEdit";
import { OnePageRead } from "./PrdPage";
import { DraftParts } from "../home/DraftParts";
import { HubLoadingLine } from "../hubLive";

const label: Record<HubPageCheck["key"], string> = {
  believable: prdCopy.critic.believable,
  objection_answered: prdCopy.critic.objectionAnswered,
  not_built: prdCopy.critic.notBuilt,
  checkable: prdCopy.critic.checkable,
};

/** As ally-ai decides: a bet it still doubts stops the page; any other "fix" is only advice. */
const resultOf = ({ key, answer }: HubPageCheck): keyof typeof c.answers =>
  answer === "yes" ? "passed" : answer === "fix" && key !== "believable" ? "better" : "fix";

const Checks: React.FC<{ checks: HubPageCheck[] }> = ({ checks }) => (
  <section aria-label={c.checks} className="flex flex-col gap-3">
    <h3 className="m-0 text-base font-semibold text-typography-900">{c.checks}</h3>
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {checks.map(x => {
        const result = resultOf(x);
        return (
          <li
            key={x.key}
            data-testid={`my-page-check-${x.key}`}
            className="flex flex-col items-start gap-1 border-0 border-t border-solid border-border-light pt-3"
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-typography-900">{label[x.key]}</span>
              <Tag tone={result === "fix" ? "danger" : result === "better" ? "accent" : "success"}>
                {c.answers[result]}
              </Tag>
            </span>
            <p className="m-0 break-words text-sm text-typography-900">{x.evidence}</p>
          </li>
        );
      })}
    </ul>
  </section>
);

/** Why it can't be submitted, or that it can. */
const Verdict: React.FC<{ page: HubIdeaPage }> = ({ page }) => {
  if (page.passed) return <InlineMessage tone="success">{c.passed}</InlineMessage>;
  if (page.against)
    return (
      <InlineMessage tone="danger" title={c.against}>
        {`“${page.against}” ${c.againstNext}`}
      </InlineMessage>
    );
  if (page.fault)
    return (
      <InlineMessage tone="danger" title={c.fault}>
        {page.fault}
      </InlineMessage>
    );
  return <InlineMessage tone="warning">{c.notPassed}</InlineMessage>;
};

/**
 * 12-29 (owner): "The checks run before a person can submit." What a settled interview ends with
 * once the Hub has metrics: the PRD on one page, each check with its answer, and Submit once all
 * pass. Its writer changes anything on it, and every change is checked again.
 */
export const MyPage: React.FC<{ ideaId: string; page: HubIdeaPage; parts: HubDraftPart[] }> = ({
  ideaId,
  page,
  parts,
}) => {
  const [mode, setMode] = useState<"read" | "edit" | "rewrite">("read");
  const [check, checking] = useCheckHubIdeaPageMutation();
  const [submit, submitting] = useSendHubIdeaAgainMutation();
  const fail = (e: unknown) => toast.error(hubErrorMessage(e, c.request));
  const again = (edit?: HubPrdEdit) => check({ ideaId, edit }).unwrap();
  const rewrite = () =>
    again()
      .then(() => setMode("read"))
      .catch(fail);
  const one = page.onePage;

  if (page.state === "preparing" || page.state === "working")
    return (
      <section className="flex flex-col gap-2 self-stretch" data-testid="my-page-working">
        <HubLoadingLine
          label={page.state === "preparing" ? c.preparing : one ? c.checking : c.working}
        />
        <p className="m-0 text-sm text-typography-700">{c.leave}</p>
      </section>
    );
  if (page.state === "no_budget" || page.state === "day_done")
    return (
      <div className="self-stretch" data-testid="my-page-later">
        <InlineMessage tone="warning">
          {page.state === "no_budget" ? c.noBudget : c.dayDone}
        </InlineMessage>
      </div>
    );
  const failed = page.state === "failed";
  return (
    <section
      className="flex flex-col gap-5 self-stretch"
      data-testid="my-page"
      aria-label={c.title}
    >
      <h2 className="m-0 font-serif text-xl font-normal text-typography-900">{c.title}</h2>
      <div role="status">
        {failed ? (
          <InlineMessage tone="warning">{c.failed}</InlineMessage>
        ) : (
          <Verdict page={page} />
        )}
      </div>
      {mode === "edit" && one ? (
        <PrdEdit
          title=""
          page={one}
          mini={page.miniPrd}
          metrics={page.metrics}
          saving={checking.isLoading}
          saveLabel={c.save}
          onSave={async edit => {
            await again(edit);
          }}
          onClose={() => setMode("read")}
        />
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              {page.passed && (
                <Button
                  variant="primary"
                  disabled={submitting.isLoading}
                  onClick={() => void submit(ideaId).unwrap().catch(fail)}
                >
                  {submitting.isLoading ? c.submitting : c.submit}
                </Button>
              )}
              {failed && (
                <Button
                  variant="primary"
                  loading={checking.isLoading}
                  // A page changed by hand is checked again as it is; otherwise a new one is written.
                  onClick={() => void again(one ? {} : undefined).catch(fail)}
                >
                  {c.tryAgain}
                </Button>
              )}
              {one && (
                <Button
                  variant={page.passed || failed ? "secondary" : "primary"}
                  onClick={() => setMode("edit")}
                >
                  {c.edit}
                </Button>
              )}
              {!failed && (
                <Button variant="secondary" onClick={() => setMode("rewrite")}>
                  {c.rewrite}
                </Button>
              )}
            </div>
            {page.passed && <p className="m-0 text-sm text-typography-700">{c.submitWhat}</p>}
          </div>
          {page.checks.length > 0 && <Checks checks={page.checks} />}
          {one && (
            <div className="flex flex-col">
              {/* What the critic still wants is under The checks, so not again here. */}
              <OnePageRead
                page={{ ...one, critic: null }}
                mini={page.miniPrd}
                none={{ existing: c.existing }}
              />
            </div>
          )}
          {parts.length > 0 && (
            <details data-testid="my-page-parts">
              <summary className="cursor-pointer text-sm text-primary-500">
                {c.whoWrote(parts.length)}
              </summary>
              <div className="pt-3">
                <DraftParts parts={parts} ideaId={ideaId} />
              </div>
            </details>
          )}
        </>
      )}
      {mode === "rewrite" && (
        <Dialog
          open
          size="sm"
          title={c.rewriteTitle}
          onOpenChange={o => {
            if (!o) setMode("read");
          }}
          footer={
            <>
              <Button variant="secondary" onClick={() => setMode("read")}>
                {c.cancel}
              </Button>
              <Button variant="primary" loading={checking.isLoading} onClick={() => void rewrite()}>
                {c.rewriteGo}
              </Button>
            </>
          }
        >
          <p className="m-0 text-sm text-typography-900">{c.rewriteBody}</p>
        </Dialog>
      )}
    </section>
  );
};

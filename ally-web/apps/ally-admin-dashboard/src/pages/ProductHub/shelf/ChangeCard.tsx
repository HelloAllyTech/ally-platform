import React, { useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button, Dialog, Field, InlineMessage, Tag, Textarea } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import { useDecideHubBetChangeMutation } from "@api/productHubOwnerDecisions";
import type { HubShelfItem } from "@api/productHubShelf";

import { shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { ChangedParts } from "./ChangedParts";
import { changeCopy as c } from "./copy";

type Change = Extract<HubShelfItem, { kind: "change" }>;
const COMMENT_MAX = 1000;

/** 12-30 (owner): a change to an approved PRD. It is short enough to be decided on its card. */
export const ChangeCard: React.FC<{ item: Change; canDecide: boolean }> = ({ item, canDecide }) => {
  const [keeping, setKeeping] = useState(false);
  const [comment, setComment] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [decide, deciding] = useDecideHubBetChangeMutation();
  const go = async (yes: boolean) => {
    if (deciding.isLoading) return;
    setProblem(null);
    try {
      await decide({
        id: item.decisionId,
        yes,
        comment: (!yes && comment.trim()) || undefined,
      }).unwrap();
      toast.success(yes ? c.approved : c.kept);
      setKeeping(false);
    } catch (e) {
      setProblem(hubErrorMessage(e, c.failed));
    }
  };
  const said = problem && <InlineMessage tone="danger">{problem}</InlineMessage>;
  return (
    <li
      data-testid="hub-shelf-change"
      className="flex min-w-0 flex-col gap-4 border border-solid border-border-medium bg-white p-4 sm:p-5"
    >
      <div className="flex flex-col items-start gap-2">
        <Tag tone="accent">{c.tag(item.code)}</Tag>
        <h3 className="m-0 break-words text-lg font-semibold leading-snug text-typography-900">
          {item.title}
        </h3>
      </div>
      <ChangedParts changed={item.changed} before={item.before} after={item} />
      <dl className="m-0 mt-auto flex flex-col gap-3 border-0 border-t border-solid border-border-light pt-4 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-typography-700">{c.why}</dt>
          <dd className="m-0 break-words text-typography-900">{item.why}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-typography-700">{c.askedBy}</dt>
          <dd className="m-0 break-words text-typography-900">
            {c.asked(item.from, shortDate(item.since) ?? "")}
          </dd>
        </div>
      </dl>
      {!keeping && said}
      {canDecide ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            loading={deciding.isLoading && !keeping}
            aria-label={`${c.approve}: ${item.title}`}
            onClick={() => void go(true)}
          >
            {c.approve}
          </Button>
          <Button
            variant="secondary"
            disabled={deciding.isLoading}
            aria-label={`${c.keep}: ${item.title}`}
            onClick={() => {
              setProblem(null);
              setKeeping(true);
            }}
          >
            {c.keep}
          </Button>
        </div>
      ) : (
        <p className="m-0 text-sm text-typography-700">{c.readerOnly}</p>
      )}
      <Link to={hubPath.opportunity(item.code)} className="text-sm text-primary-600">
        {c.open(item.code)}
      </Link>
      {keeping && (
        <Dialog
          open
          size="sm"
          title={c.keepTitle}
          onOpenChange={o => {
            if (!o) setKeeping(false);
          }}
          footer={
            <>
              <Button variant="secondary" onClick={() => setKeeping(false)}>
                {c.cancel}
              </Button>
              <Button variant="primary" loading={deciding.isLoading} onClick={() => void go(false)}>
                {c.keep}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="m-0 text-sm text-typography-900">{c.keepBody(item.from)}</p>
            <Field label={c.comment}>
              <Textarea
                autoGrow
                rows={2}
                value={comment}
                maxLength={COMMENT_MAX}
                onChange={e => setComment(e.target.value)}
              />
            </Field>
            {said}
          </div>
        </Dialog>
      )}
    </li>
  );
};

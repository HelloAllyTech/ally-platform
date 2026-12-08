import React, { useEffect, useRef, useState } from "react";

import { useGetFirstQuestionsQuery, useTestBotDraftMutation } from "@api";
import type { DraftTestResponse } from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";

import { FLOW_COPY } from "./copy";
import { Actions, fill } from "./parts";
import { isInternalSource } from "../create/logic";

import type { Flow } from "./useFlow";

const C = FLOW_COPY.tryIt;

interface Turn {
  question: string;
  says: string | null;
  reply: string | null;
  source: string | null;
  /** FX1 N15: the AI notice the first reply carries, shown apart from the answer. */
  notice: string | null;
  /** FX1 N15: the source is a document they gave, not their website. */
  fromDocument: boolean;
}

/** The fixed AI notice, in English, Hinglish or Hindi (ally-be's `AI_NOTICE`). */
const AI_NOTICE =
  /chatting with an AI assistant|chatting with an AI bot|AI assistant se baat|AI bot se baat|एआई सहायक से बात|एआई बॉट से बात/i;

/** FX1 N15: the reply without the AI notice glued to its end, and the notice itself. */
export const splitNotice = (reply: string): { answer: string; notice: string | null } => {
  const parts = reply.split(/\n{2,}/);
  const at = parts.findIndex(p => AI_NOTICE.test(p));
  if (at < 0 || parts.length < 2) return { answer: reply, notice: null };
  const notice = parts[at].trim();
  return {
    answer: parts
      .filter((_, i) => i !== at)
      .join("\n\n")
      .trim(),
    notice,
  };
};

/**
 * "sahara-shelter, page 2": the reply's first source, as the chat page shows it. FX1 N15: never
 * an internal one ("What we learned"); with only those, the document it read (`fallback`).
 */
export const sourceOf = (
  out: Pick<DraftTestResponse, "citations">,
  fallback: string | null,
): string | null => {
  const c = (out.citations ?? []).find(
    x => x.document_title && !isInternalSource(x.document_title),
  );
  if (!c) return out.citations?.length ? fallback : null;
  return c.page_from
    ? fill(C.source, { title: c.document_title, page: c.page_from })
    : c.document_title;
};

/**
 * UX3 Part 2, screen 5: the first win. The chat page as people will see it, three questions
 * written from what it read, and for the last one asked, "Your website says … → It answers …,
 * with its source". The first answer with a source is kept as the setup's first working answer.
 */
export const TryFirstScreen: React.FC<{
  flow: Flow;
  draftId: string;
  name: string;
  greeting: string;
  initial: string;
  onBack: () => void;
  onDone: () => void;
}> = ({ flow, draftId, name, greeting, initial, onBack, onDone }) => {
  // Written once something has been learned; asked again when the first facts arrive.
  const first = useGetFirstQuestionsQuery(draftId, { skip: flow.facts === 0 });
  const hadFacts = useRef(flow.facts > 0);
  useEffect(() => {
    if (flow.facts > 0 && !hadFacts.current) {
      hadFacts.current = true;
      void first.refetch?.();
    }
  }, [flow.facts]); // eslint-disable-line react-hooks/exhaustive-deps
  const [test] = useTestBotDraftMutation();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [own, setOwn] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  // Try it's own thread (`preview-<uuid>`, as ally-be checks it).
  const thread = useRef(`preview-${crypto.randomUUID()}`);
  const questions = first.data?.questions ?? [];

  const ask = async (question: string, says: string | null) => {
    if (busy || !question.trim()) return;
    setBusy(true);
    setProblem(null);
    // The question shows at once; the answer follows.
    setPending(question.trim());
    try {
      const out = await test({
        id: draftId,
        message: question.trim(),
        conversationId: thread.current,
      }).unwrap();
      // The one document it read, when there's no website: its source, and "Your document says".
      const documents = flow.items.filter(i => !i.key.startsWith("site:"));
      const onlyDocuments = documents.length > 0 && documents.length === flow.items.length;
      const source = sourceOf(out, onlyDocuments ? documents[0].title : null);
      const fromDocument =
        onlyDocuments || documents.some(d => source !== null && source.startsWith(d.title));
      const { answer, notice } = splitNotice(out.reply ?? "");
      setTurns(t => [
        ...t,
        { question: question.trim(), says, reply: answer, source, notice, fromDocument },
      ]);
      if (source) void flow.update({ event: "first_answer" });
    } catch {
      setProblem(FLOW_COPY.failed);
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const last = [...turns].reverse().find(t => t.says && t.reply);
  return (
    <section className="ally-flow__screen" data-testid="flow-try">
      <p className="ally-flow__eyebrow">{C.eyebrow}</p>
      <h1 className="ally-flow__title" tabIndex={-1}>
        {C.title}
      </h1>
      <p className="ally-flow__lede">{C.lede}</p>
      <div className="ally-flow__chat">
        <div className="ally-flow__chat-head">
          <span className="ally-flow__dot" aria-hidden="true">
            {initial}
          </span>
          <strong>{name}</strong>
        </div>
        <div className="ally-flow__chat-body" aria-live="polite">
          {greeting && <p className="ally-flow__bubble ally-flow__bubble--bot">{greeting}</p>}
          {turns.map((t, i) => (
            <React.Fragment key={i}>
              <p className="ally-flow__bubble ally-flow__bubble--me">{t.question}</p>
              <p className="ally-flow__bubble ally-flow__bubble--bot">
                {t.reply}
                {t.source && <span className="ally-flow__source">↗ {t.source}</span>}
              </p>
              {t.notice && <p className="ally-small ally-flow__notice">{t.notice}</p>}
            </React.Fragment>
          ))}
          {pending && (
            <>
              <p className="ally-flow__bubble ally-flow__bubble--me">{pending}</p>
              <p className="ally-small">{C.asking}</p>
            </>
          )}
        </div>
        <div className="ally-flow__asks">
          {flow.facts === 0 || first.isLoading || first.isFetching ? (
            <p className="ally-small">{C.writing}</p>
          ) : questions.length === 0 ? (
            <p className="ally-small">{C.none}</p>
          ) : (
            questions.map(q => (
              <Button
                key={q.question}
                variant={ButtonVariant.TERTIARY}
                type="button"
                className="ally-flow__ask"
                disabled={busy || turns.some(t => t.question === q.question)}
                onClick={() => void ask(q.question, q.says)}
              >
                {q.question}
              </Button>
            ))
          )}
          <form
            className="ally-flow__own"
            onSubmit={event => {
              event.preventDefault();
              void ask(own, null);
              setOwn("");
            }}
          >
            <label className="ally-sr-only" htmlFor="flow-own">
              {C.own}
            </label>
            <Input
              id="flow-own"
              className="ally-input"
              value={own}
              placeholder={C.ownPlaceholder}
              onChange={e => setOwn(e.target.value)}
            />
            <Button variant={ButtonVariant.SECONDARY} type="submit" disabled={busy || !own.trim()}>
              {C.send}
            </Button>
          </form>
        </div>
      </div>
      {last && (
        <div className="ally-flow__proof" role="status" data-testid="flow-proof">
          <div>
            <p className="ally-flow__proof-label">{last.fromDocument ? C.saysDocument : C.says}</p>
            <q>{last.says}</q>
          </div>
          <span className="ally-flow__proof-arrow" aria-hidden="true">
            →
          </span>
          <div>
            <p className="ally-flow__proof-label">{C.answers}</p>
            <q>{last.reply}</q>
            {last.source && <span className="ally-flow__source">↗ {last.source}</span>}
          </div>
        </div>
      )}
      {problem && (
        <p className="ally-error" role="alert">
          {problem}
        </p>
      )}
      <Actions
        onBack={onBack}
        skip={C.skip}
        onSkip={onDone}
        primary={C.good}
        disabled={!turns.length}
        onPrimary={onDone}
      />
    </section>
  );
};

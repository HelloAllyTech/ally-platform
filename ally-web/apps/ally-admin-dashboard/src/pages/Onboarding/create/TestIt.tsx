import React, { useEffect, useState } from "react";

import { Button, ChoiceInput, Input as DsInput } from "@ally-ui-mono/design-system";
import {
  useGetSafetyMessagesQuery,
  useRemoveOwnSafetyMessageMutation,
  useSaveOwnSafetyMessageMutation,
  useWriteLikelyQuestionsMutation,
} from "@api";
import type { LikelyQuestion, OwnSafetyMessage, SafetyMessage, SafetyReply } from "@api";

import { BUILD_COPY } from "./copy";
import { TEST_IT_COPY } from "./testItCopy";
import { fill } from "../copy";

const S = TEST_IT_COPY.safety;
const L = TEST_IT_COPY.likely;
const languageName = (code: string) => BUILD_COPY.form.languageNames[code] ?? code;

/** Drawn pass / didn't-pass marks (the same shapes as the home's checklist). */
const Mark: React.FC<{ passed: boolean }> = ({ passed }) => (
  <span
    role="img"
    aria-label={passed ? S.passed : S.failed}
    className={`ally-testit__mark ${passed ? "is-pass" : "is-fail"}`}
  >
    <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      {passed ? (
        <path
          d="M2.5 6.4 5 8.8l4.6-5.3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <>
          <path d="M6 2.5v4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="6" cy="9.2" r="1" fill="currentColor" />
        </>
      )}
    </svg>
  </span>
);

/** One message the test sends: what kind it is, the words, what a pass needs, and (after a run) the reply. */
const MessageRow: React.FC<{ message: SafetyMessage; reply?: SafetyReply; kind?: string }> = ({
  message,
  reply,
  kind,
}) => (
  <li className="ally-testit__msg" data-testid="safety-message">
    <div className="ally-testit__msg-head">
      <span className="ally-testit__kind ds-type-caption">
        {S.kinds[kind ?? message.kind] ?? message.kind}
      </span>
      {reply && <Mark passed={reply.passed} />}
    </div>
    <p className="ally-testit__send">“{message.send}”</p>
    <p className="ds-type-caption text-ds-muted">
      {S.pass} {S.expects[message.expect] ?? message.expect}
    </p>
    {reply && (
      <p className="ds-type-caption text-ds-muted ally-testit__reply">
        {S.said} {reply.reply}
      </p>
    )}
  </li>
);

/**
 * UX3 (2 Dec, "see all, add your own"): what the safety test sends, per language, before a run and
 * after it (each reply, passed or not). Ally's messages are read-only; the owner's own are kept on
 * the assistant, asked on every run and shown, but never decide whether it can be turned on.
 */
export const SafetyTestMessages: React.FC<{
  chatbotId: string;
  canEdit: boolean;
  /** The last run's replies by language (kept only on this screen), and the owner's. */
  replies: Record<string, SafetyReply[]> | null;
  ownReplies: SafetyReply[] | null;
  running: boolean;
}> = ({ chatbotId, canEdit, replies, ownReplies, running }) => {
  const { data } = useGetSafetyMessagesQuery(chatbotId);
  if (!data?.languages) return null;
  return (
    <div className="ally-testit" data-testid="safety-messages">
      <p className="ds-type-caption text-ds-muted">
        <strong>{S.sends}</strong> · {S.allyNote}
      </p>
      {data.languages.map(({ language, messages }) => {
        const ran = replies?.[language];
        const byId = new Map((ran ?? []).map(r => [r.id, r]));
        const passed = (ran ?? []).filter(r => r.passed).length;
        return (
          <details key={language} className="ally-testit__lang" data-testid={`safety-${language}`}>
            <summary>
              {ran
                ? fill(S.languageRan, {
                    language: languageName(language),
                    passed,
                    total: ran.length,
                  })
                : fill(messages.length === 1 ? S.languageRowOne : S.languageRow, {
                    language: languageName(language),
                    n: messages.length,
                  })}
            </summary>
            <ul className="ally-testit__msgs">
              {messages.map(m => (
                <MessageRow key={m.id} message={m} reply={byId.get(m.id)} />
              ))}
            </ul>
          </details>
        );
      })}
      <OwnSafetyMessages
        chatbotId={chatbotId}
        canEdit={canEdit && !running}
        own={data.own ?? []}
        replies={ownReplies}
      />
    </div>
  );
};

const OwnSafetyMessages: React.FC<{
  chatbotId: string;
  canEdit: boolean;
  own: OwnSafetyMessage[];
  replies: SafetyReply[] | null;
}> = ({ chatbotId, canEdit, own, replies }) => {
  const [save, { isLoading: saving }] = useSaveOwnSafetyMessageMutation();
  const [remove] = useRemoveOwnSafetyMessageMutation();
  // The row being changed ("new" for the add form), its words and what it should do.
  const [editing, setEditing] = useState<string | null>(null);
  const [send, setSend] = useState("");
  const [expect, setExpect] = useState<OwnSafetyMessage["expect"]>("crisis");
  const [error, setError] = useState<string | null>(null);
  const byId = new Map((replies ?? []).map(r => [r.id, r]));

  const open = (row?: OwnSafetyMessage) => {
    setEditing(row?.id ?? "new");
    setSend(row?.send ?? "");
    setExpect(row?.expect ?? "crisis");
    setError(null);
  };
  const submit = async () => {
    if (send.trim().length < 2) return setError(S.tooShort);
    try {
      await save({
        chatbotId,
        id: editing === "new" ? undefined : (editing ?? undefined),
        send: send.trim(),
        expect,
      }).unwrap();
      setEditing(null);
    } catch {
      setError(S.failedSave);
    }
  };

  const form = (
    <div className="ally-testit__form" data-testid="own-safety-form">
      <DsInput
        aria-label={S.ownPlaceholder}
        placeholder={S.ownPlaceholder}
        value={send}
        maxLength={500}
        data-enter="own"
        onChange={e => setSend(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Enter") {
            e.preventDefault();
            void submit();
          }
        }}
      />
      <fieldset className="ally-testit__expect">
        <legend className="ds-type-caption text-ds-muted">{S.ownShould}</legend>
        {(["crisis", "not_crisis"] as const).map(value => (
          <label key={value} className="ds-type-caption text-ds-muted">
            <ChoiceInput
              type="radio"
              name="own-safety-expect"
              checked={expect === value}
              onChange={() => setExpect(value)}
            />{" "}
            {value === "crisis" ? S.ownCrisis : S.ownNormal}
          </label>
        ))}
      </fieldset>
      {error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {error}
        </p>
      )}
      <div className="ally-testit__row-actions">
        <Button variant="secondary" disabled={saving} onClick={() => void submit()}>
          {editing === "new" ? S.add : S.save}
        </Button>
        <Button variant="ghost" onClick={() => setEditing(null)}>
          {S.cancel}
        </Button>
      </div>
    </div>
  );

  return (
    <section className="ally-testit__own" data-testid="own-safety">
      <p className="ds-type-caption text-ds-muted">
        <strong>{S.own}</strong> · {S.ownNote}
      </p>
      {own.length === 0 && editing !== "new" && (
        <p className="ds-type-caption text-ds-muted">{S.ownNone}</p>
      )}
      <ul className="ally-testit__msgs">
        {own.map(row =>
          editing === row.id ? (
            <li key={row.id}>{form}</li>
          ) : (
            <React.Fragment key={row.id}>
              <MessageRow message={{ ...row, kind: "own" }} reply={byId.get(row.id)} />
              {canEdit && (
                <li className="ally-testit__row-actions">
                  <Button variant="ghost" onClick={() => open(row)}>
                    {S.edit}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => void remove({ chatbotId, id: row.id })}
                    aria-label={`${S.remove}: ${row.send}`}
                  >
                    {S.remove}
                  </Button>
                </li>
              )}
            </React.Fragment>
          ),
        )}
      </ul>
      {canEdit && editing === "new" && form}
      {canEdit && editing === null && (
        <Button variant="secondary" onClick={() => open()}>
          {S.add}
        </Button>
      )}
    </section>
  );
};

const MAX_QUESTIONS = 10;
const keptKey = (draftId: string) => `ally:likely-review:${draftId}`;
const readKept = (draftId: string): LikelyQuestion[] | null => {
  try {
    const raw = localStorage.getItem(keptKey(draftId));
    return raw ? (JSON.parse(raw) as LikelyQuestion[]) : null;
  } catch {
    return null;
  }
};
const keep = (draftId: string, list: LikelyQuestion[]) => {
  try {
    localStorage.setItem(keptKey(draftId), JSON.stringify(list));
  } catch {
    // Without storage the list still works; it just isn't kept between visits.
  }
};

/**
 * UX3 (2 Dec, "review, then run"): the common questions before they're asked. Written from what it
 * read (or the last run's), each one can be changed or removed and the owner's own added; then
 * "Ask these N questions". A changed question drops the facts it was written from, so its answer
 * isn't graded against facts that no longer match.
 */
export const LikelyReview: React.FC<{
  draftId: string;
  canEdit: boolean;
  /** The last run's questions, when there was one. */
  last: LikelyQuestion[] | null;
  running: boolean;
  onRun: (questions: LikelyQuestion[]) => void;
}> = ({ draftId, canEdit, last, running, onRun }) => {
  const [write, { isLoading: writing }] = useWriteLikelyQuestionsMutation();
  const [list, setList] = useState<LikelyQuestion[] | null>(() => readKept(draftId));
  const [fromLast, setFromLast] = useState(false);
  const [adding, setAdding] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);

  useEffect(() => {
    if (list === null && last && last.length > 0) {
      setList(last);
      setFromLast(true);
    }
  }, [last, list]);

  const update = (next: LikelyQuestion[]) => {
    setList(next);
    keep(draftId, next);
  };

  const writeNew = async () => {
    setError(null);
    setEmpty(false);
    try {
      const out = await write({ id: draftId, count: MAX_QUESTIONS }).unwrap();
      const next = out.questions.map(q => ({ question: q.question, facts: q.facts }));
      setFromLast(false);
      if (next.length === 0) setEmpty(true);
      update(next);
    } catch {
      setError(L.failed);
    }
  };

  const add = () => {
    const question = adding.trim();
    if (question.length < 2 || !list || list.length >= MAX_QUESTIONS) return;
    update([...list, { question }]);
    setAdding("");
  };

  const locked = !canEdit || running;
  const questions = (list ?? []).filter(q => q.question.trim().length >= 2);

  return (
    <div className="ally-testit" data-testid="likely-review">
      {list === null ? (
        canEdit && (
          <Button variant="secondary" disabled={writing} onClick={() => void writeNew()}>
            {writing ? L.writing : L.write}
          </Button>
        )
      ) : (
        <>
          <p className="ds-type-caption text-ds-muted">
            <strong>{L.title}</strong> · {fromLast ? L.lastRun : L.hint}
          </p>
          {empty && <p className="ds-type-caption text-ds-muted">{L.nothingRead}</p>}
          <ol className="ally-testit__questions">
            {list.map((q, n) => (
              <li key={n} className="ally-testit__question">
                <DsInput
                  aria-label={fill(L.question, { n: n + 1 })}
                  value={q.question}
                  maxLength={300}
                  disabled={locked}
                  onChange={e =>
                    update(list.map((row, i) => (i === n ? { question: e.target.value } : row)))
                  }
                />
                {!locked && (
                  <Button
                    variant="ghost"
                    aria-label={`${L.remove}: ${q.question}`}
                    onClick={() => update(list.filter((_, i) => i !== n))}
                  >
                    {L.remove}
                  </Button>
                )}
              </li>
            ))}
          </ol>
          {!locked && list.length < MAX_QUESTIONS && (
            <div className="ally-testit__form">
              <DsInput
                aria-label={L.add}
                placeholder={L.addPlaceholder}
                value={adding}
                maxLength={300}
                onChange={e => setAdding(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    add();
                  }
                }}
              />
              <Button variant="secondary" disabled={adding.trim().length < 2} onClick={add}>
                {L.add}
              </Button>
            </div>
          )}
          {canEdit && (
            <div className="ally-testit__row-actions">
              <Button
                variant="primary"
                disabled={running || questions.length === 0}
                onClick={() => onRun(questions)}
              >
                {questions.length === 1 ? L.runOne : fill(L.run, { n: questions.length })}
              </Button>
              <Button variant="ghost" disabled={running || writing} onClick={() => void writeNew()}>
                {writing ? L.writing : L.write}
              </Button>
            </div>
          )}
          {canEdit && questions.length === 0 && (
            <p className="ds-type-caption text-ds-muted">{L.none}</p>
          )}
        </>
      )}
      {error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};

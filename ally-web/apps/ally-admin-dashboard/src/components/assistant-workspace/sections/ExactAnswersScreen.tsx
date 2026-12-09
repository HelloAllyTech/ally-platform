import React, { useId, useMemo, useState } from "react";

import { useGetAssistantConfigQuery, useSaveAssistantConfigFieldMutation } from "@api";
import {
  type ExactAnswerItem,
  type ExactAnswerLanguage,
  useDraftExactAnswerMutation,
} from "@api/assistantGaps";
import { Button } from "@components/button";
import { useConfirm } from "@components/confirm-dialog";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";
import { Skeleton, Switch } from "@components/v2";

import { outcomeOfError } from "../RegistryForm";
import { EA, STATES } from "./exactAnswersGapsCopy";
import "./ExactAnswersScreen.css";

import type { SectionScreenProps } from "./screenProps";

export type { SectionScreenProps };

const LANGUAGES: ExactAnswerLanguage[] = ["en", "hi", "hi-latn"];
const FIELD = "exactAnswers";

/** The stored list as the screen shows it; anything malformed is left out, never guessed. */
export const itemsOf = (value: unknown): ExactAnswerItem[] =>
  (Array.isArray(value) ? value : [])
    .filter(
      (raw): raw is ExactAnswerItem =>
        !!raw &&
        typeof raw === "object" &&
        typeof (raw as ExactAnswerItem).question === "string" &&
        typeof (raw as ExactAnswerItem).answers?.en === "string",
    )
    .map(item => ({
      ...item,
      wordings: Array.isArray(item.wordings) ? item.wordings : [],
      on: item.on !== false,
    }));

interface Draft {
  /** The saved item's id, or null for a new one. */
  id: string | null;
  question: string;
  wordings: string;
  answers: Record<ExactAnswerLanguage, string>;
  /** Filled by the copilot (E9 shows until saved). */
  drafted: boolean;
}

const emptyDraft = (): Draft => ({
  id: null,
  question: "",
  wordings: "",
  answers: { en: "", hi: "", "hi-latn": "" },
  drafted: false,
});

const draftOf = (item: ExactAnswerItem): Draft => ({
  id: item.id,
  question: item.question,
  wordings: item.wordings.join("\n"),
  answers: {
    en: item.answers.en,
    hi: item.answers.hi ?? "",
    "hi-latn": item.answers["hi-latn"] ?? "",
  },
  drafted: false,
});

const newId = () => `ea_${Math.random().toString(36).slice(2, 10)}`;

/** The draft as a list item, keeping the saved item's origin. */
export const itemFromDraft = (draft: Draft, before?: ExactAnswerItem): ExactAnswerItem => {
  const answers: ExactAnswerItem["answers"] = { en: draft.answers.en.trim() };
  if (draft.answers.hi.trim()) answers.hi = draft.answers.hi.trim();
  if (draft.answers["hi-latn"].trim()) answers["hi-latn"] = draft.answers["hi-latn"].trim();
  return {
    id: draft.id ?? newId(),
    question: draft.question.trim(),
    wordings: [
      ...new Set(
        draft.wordings
          .split("\n")
          .map(w => w.trim())
          .filter(Boolean),
      ),
    ],
    answers,
    on: before?.on ?? true,
    origin: before?.origin ?? "owner",
  };
};

type Notice = { tone: "ok" | "error"; text: string } | null;

/**
 * OX1 §3: Exact answers. The list (question, other ways people ask it, an answer per language,
 * on/off), added and edited by hand, removed with a confirm. Every write goes through the config
 * registry's `exactAnswers` field (the working copy; Publish changes takes it live), so the
 * registry's own checks apply (duplicates E15, crisis E16, roles). The copilot drafts other
 * wordings and the Hindi and Hinglish answers only for a saved answer, and the drafts reach people
 * only once someone saves them. Viewers see the list read-only.
 */
export const ExactAnswersScreen: React.FC<SectionScreenProps> = ({
  chatbotId,
  canEdit,
  openScreen,
  lead,
}) => {
  const config = useGetAssistantConfigQuery(chatbotId);
  const [saveField, saveState] = useSaveAssistantConfigFieldMutation();
  const [draftAnswer, draftState] = useDraftExactAnswerMutation();
  const { confirm, dialog } = useConfirm();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const formId = useId();

  const field = config.data?.fields.find(f => f.name === FIELD);
  const items = useMemo(() => itemsOf(field?.value), [field?.value]);
  const editable = canEdit && !field?.readOnly;

  const write = async (next: ExactAnswerItem[]): Promise<boolean> => {
    if (!field) return false;
    try {
      await saveField({ chatbotId, field: FIELD, value: next, version: field.version }).unwrap();
      setNotice({ tone: "ok", text: field.staged ? STATES.waiting : STATES.saved });
      return true;
    } catch (error) {
      const outcome = outcomeOfError(error);
      if (outcome.status === "stale") {
        void config.refetch();
        setNotice({ tone: "error", text: EA.stale });
      } else if (outcome.status === "refused") {
        setNotice({ tone: "error", text: outcome.message });
      } else {
        setNotice({ tone: "error", text: EA.saveFailed });
      }
      return false;
    }
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.question.trim() || !draft.answers.en.trim()) {
      setNotice({ tone: "error", text: EA.needsQuestionAndAnswer });
      return;
    }
    const before = items.find(i => i.id === draft.id);
    const item = itemFromDraft(draft, before);
    const next = before ? items.map(i => (i.id === before.id ? item : i)) : [...items, item];
    if (await write(next)) setDraft(null);
  };

  const toggle = (item: ExactAnswerItem, on: boolean) =>
    void write(items.map(i => (i.id === item.id ? { ...i, on } : i)));

  const remove = async (item: ExactAnswerItem) => {
    const ok = await confirm({
      title: EA.deleteTitle,
      consequence: EA.deleteConsequence,
      confirmLabel: EA.delete,
      cancelLabel: EA.cancel,
    });
    if (!ok) return;
    if ((await write(items.filter(i => i.id !== item.id))) && draft?.id === item.id) setDraft(null);
  };

  const suggest = async (need: ("wordings" | "hi" | "hinglish")[]) => {
    if (!draft?.id) return;
    try {
      const out = await draftAnswer({
        chatbotId,
        question: draft.question,
        answer: draft.answers.en,
        answerLanguage: "en",
        need,
      }).unwrap();
      setDraft(d => {
        if (!d) return d;
        const have = new Set(d.wordings.split("\n").map(w => w.trim().toLowerCase()));
        const extra = out.wordings.filter(w => !have.has(w.trim().toLowerCase()));
        return {
          ...d,
          wordings: [d.wordings.trim(), ...extra].filter(Boolean).join("\n"),
          answers: {
            ...d.answers,
            hi: d.answers.hi || out.answers.hi || "",
            "hi-latn": d.answers["hi-latn"] || out.answers["hi-latn"] || "",
          },
          drafted: true,
        };
      });
    } catch {
      setNotice({ tone: "error", text: EA.draftFailed });
    }
  };

  if (config.isLoading) {
    return (
      <section className="ally-ea" aria-busy="true" aria-label={STATES.loading}>
        <Skeleton />
      </section>
    );
  }
  if (!config.data || !field) {
    return (
      <section className="ally-ea" role="alert">
        <p className="ally-error">{STATES.loadFailed}</p>
        <Button variant={ButtonVariant.TERTIARY} size="sm" onClick={() => void config.refetch()}>
          {STATES.tryAgain}
        </Button>
      </section>
    );
  }

  const saved = draft?.id ? items.some(i => i.id === draft.id) : false;
  const busy = saveState.isLoading;

  return (
    <section className="ally-ea" aria-labelledby={`${formId}-title`} data-testid="exact-answers">
      <header className="ally-ea__head">
        <h2 id={`${formId}-title`} className="ally-ea__title">
          {EA.title}
        </h2>
        {editable && !draft && (
          <Button variant={ButtonVariant.PRIMARY} size="sm" onClick={() => setDraft(emptyDraft())}>
            {EA.add}
          </Button>
        )}
      </header>
      {lead && <p className="ally-ea__lead">{lead}</p>}

      {openScreen && (
        <div className="ally-ea__links">
          <Button variant={ButtonVariant.TEXT} size="sm" onClick={() => openScreen("gaps")}>
            {EA.openGaps}
          </Button>
        </div>
      )}
      {!editable && <p className="ally-ea__note">{STATES.viewOnly}</p>}
      {notice && (
        <p
          className={`ally-ea__notice ally-ea__notice--${notice.tone}`}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      )}

      {draft && !draft.id && (
        <DraftForm
          draft={draft}
          setDraft={setDraft}
          busy={busy}
          onSave={() => void save()}
          onCancel={() => setDraft(null)}
        />
      )}

      {items.length === 0 && !draft && <p className="ally-ea__empty">{EA.empty}</p>}

      <ul className="ally-ea__list">
        {items.map(item =>
          draft?.id === item.id ? (
            <li key={item.id} className="ally-ea__item ally-ea__item--editing">
              <DraftForm
                draft={draft}
                setDraft={setDraft}
                busy={busy}
                onSave={() => void save()}
                onCancel={() => setDraft(null)}
                drafting={draftState.isLoading}
                onSuggest={saved ? need => void suggest(need) : undefined}
              />
            </li>
          ) : (
            <li key={item.id} className={`ally-ea__item${item.on ? "" : " ally-ea__item--off"}`}>
              <div className="ally-ea__q">{item.question}</div>
              {item.wordings.length > 0 && (
                <div className="ally-ea__also">{EA.also(item.wordings)}</div>
              )}
              <dl className="ally-ea__answers">
                {LANGUAGES.filter(l => item.answers[l]).map(l => (
                  <div key={l} className="ally-ea__answer">
                    <dt className="ally-ea__tag">{EA.tags[l]}</dt>
                    <dd lang={l === "hi" ? "hi" : l === "hi-latn" ? "hi-Latn" : "en"}>
                      {item.answers[l]}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="ally-ea__row">
                <Switch
                  label={EA.useThis}
                  checked={item.on}
                  disabled={!editable || busy}
                  onChange={on => toggle(item, on)}
                />
                {editable && !draft && (
                  <span className="ally-ea__actions">
                    <Button
                      variant={ButtonVariant.TEXT}
                      size="sm"
                      onClick={() => setDraft(draftOf(item))}
                    >
                      {EA.edit}
                    </Button>
                    <Button
                      variant={ButtonVariant.TEXT}
                      size="sm"
                      onClick={() => void remove(item)}
                    >
                      {EA.delete}
                    </Button>
                  </span>
                )}
              </div>
            </li>
          ),
        )}
      </ul>
      {dialog}
    </section>
  );
};

const DraftForm: React.FC<{
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft | null>>;
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
  drafting?: boolean;
  /** Only for a saved answer (E6, E8). */
  onSuggest?: (need: ("wordings" | "hi" | "hinglish")[]) => void;
}> = ({ draft, setDraft, busy, onSave, onCancel, drafting, onSuggest }) => {
  const id = useId();
  const set = (patch: Partial<Draft>) => setDraft(d => (d ? { ...d, ...patch } : d));
  const setAnswer = (language: ExactAnswerLanguage, text: string) =>
    setDraft(d => (d ? { ...d, answers: { ...d.answers, [language]: text } } : d));
  return (
    <form
      className="ally-ea__form"
      onSubmit={event => {
        event.preventDefault();
        onSave();
      }}
    >
      <label className="ally-ea__label" htmlFor={`${id}-q`}>
        {EA.question}
      </label>
      <Input
        id={`${id}-q`}
        className="ally-ea__input"
        value={draft.question}
        placeholder={EA.questionPlaceholder}
        maxLength={300}
        onChange={event => set({ question: event.target.value })}
      />

      <label className="ally-ea__label" htmlFor={`${id}-w`}>
        {EA.wordings}
      </label>
      <span className="ally-ea__hint" id={`${id}-w-hint`}>
        {EA.wordingsHint}
      </span>
      <textarea
        id={`${id}-w`}
        className="ally-ea__text"
        rows={3}
        aria-describedby={`${id}-w-hint`}
        value={draft.wordings}
        onChange={event => set({ wordings: event.target.value })}
      />
      {onSuggest && (
        <Button
          type="button"
          variant={ButtonVariant.TEXT}
          size="sm"
          disabled={drafting || busy}
          onClick={() => onSuggest(["wordings"])}
        >
          {drafting ? EA.drafting : EA.suggestMore}
        </Button>
      )}

      {LANGUAGES.map(language => (
        <React.Fragment key={language}>
          <label className="ally-ea__label" htmlFor={`${id}-${language}`}>
            {EA.answerLabels[language]}
          </label>
          <textarea
            id={`${id}-${language}`}
            className="ally-ea__text"
            rows={3}
            maxLength={2000}
            lang={language === "hi" ? "hi" : language === "hi-latn" ? "hi-Latn" : "en"}
            value={draft.answers[language]}
            onChange={event => setAnswer(language, event.target.value)}
          />
        </React.Fragment>
      ))}
      {onSuggest && (
        <Button
          type="button"
          variant={ButtonVariant.TEXT}
          size="sm"
          disabled={drafting || busy}
          onClick={() => onSuggest(["hi", "hinglish"])}
        >
          {drafting ? EA.drafting : EA.writeOtherTwo}
        </Button>
      )}
      {draft.drafted && (
        <p className="ally-ea__hint" role="status">
          {EA.drafted}
        </p>
      )}

      <div className="ally-ea__form-actions">
        <Button variant={ButtonVariant.PRIMARY} size="sm" type="submit" disabled={busy}>
          {EA.save}
        </Button>
        <Button
          type="button"
          variant={ButtonVariant.TERTIARY}
          size="sm"
          onClick={onCancel}
          disabled={busy}
        >
          {EA.cancel}
        </Button>
      </div>
    </form>
  );
};

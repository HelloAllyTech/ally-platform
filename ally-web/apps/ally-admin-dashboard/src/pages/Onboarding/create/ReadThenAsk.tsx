import React, { useEffect, useMemo, useRef, useState } from "react";

import { ArrowLeft } from "lucide-react";

import {
  Button as DsButton,
  FileInput,
  type FileInputHandle,
  Input as DsInput,
} from "@ally-ui-mono/design-system";
import { useGetChatbotDocumentsQuery, useGetUseCaseAnswersMutation } from "@api";
import type { FoundSetupAnswer } from "@api";
import type { TemplateAnswers, TemplateCard } from "@types";

import { READ_FIRST_COPY as C } from "./copy";
import { useReportStage } from "./CreateProgress";
import { SOURCE_ACCEPT, filesOk, readableFiles } from "./useSources";
import { AboutTemplateButton } from "../../Templates/TemplateAbout";
import { SetupQuestion } from "../../Templates/TemplateSetup";
import { fill } from "../copy";

import type { BotDraftView } from "../types";

import "./readFirst.css";

/** A name that is still a placeholder, so the organisation's name is asked. */
const DEFAULT_NAME =
  /^(untitled assistant|untitled good bot|your assistant|your good bot|your new ally chatbot \d{7,})?$/i;

const empty = (value: TemplateAnswers[string] | undefined) =>
  value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

/**
 * UX2 (Shehbaz, 27 Nov: "upload the document first, then ask questions based on what is missing"):
 * after an example is chosen, two steps. 1 · What should it read about you? (a website, documents,
 * or neither), read live with what it learned. 2 · We found N answers, M still needed: each found
 * answer shown with where it came from and editable; only the rest asked, all skippable. Set it up
 * installs the example as before (`onSetUp`), so the owner has a working assistant in minutes and
 * refines it from its home for as long as they like.
 */
export const ReadThenAsk: React.FC<{
  draftId: string;
  template: TemplateCard;
  draft: BotDraftView | undefined;
  busy: boolean;
  problem: string | null;
  creditsOut: boolean;
  addAddress: (address: string) => Promise<{ failure?: { message: string } | null } | unknown>;
  addFiles: (files: File[]) => Promise<unknown>;
  onSetUp: (answers: TemplateAnswers, name: string | null) => void;
  onBack: () => void;
}> = ({
  draftId,
  template,
  draft,
  busy,
  problem,
  creditsOut,
  addAddress,
  addFiles,
  onSetUp,
  onBack,
}) => {
  const [step, setStep] = useState<"read" | "found">("read");
  const [address, setAddress] = useState("");
  const [adding, setAdding] = useState(false);
  const [readProblem, setReadProblem] = useState<string | null>(null);
  const [found, setFound] = useState<FoundSetupAnswer[] | null>(null);
  const [answers, setAnswers] = useState<TemplateAnswers>({});
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const [name, setName] = useState("");
  const fileRef = useRef<FileInputHandle>(null);
  const [getAnswers] = useGetUseCaseAnswersMutation();
  useReportStage(step === "read" ? "info" : "yours");

  const chatbotId = draft?.chatbotId ?? null;
  const documents = useGetChatbotDocumentsQuery(chatbotId ?? "", {
    skip: !chatbotId || step !== "read",
    pollingInterval: 4000,
  });
  const crawl = draft?.crawl;
  const facts = draft?.learned?.facts?.length ?? 0;
  const docs = documents.data ?? [];
  const reading =
    crawl?.status === "running" ||
    docs.some(d => d.status !== "indexed" && d.status !== "failed" && d.status !== "needs_review");
  const added = Boolean(crawl?.domain) || docs.length > 0;
  const currentName = (draft as { draft?: { name?: string } } | undefined)?.draft?.name ?? "";
  const askName = DEFAULT_NAME.test(currentName.trim());

  const toFound = async (lookUp: boolean) => {
    setStep("found");
    if (!lookUp) {
      setFound([]);
      return;
    }
    setFound(null);
    try {
      const out = await getAnswers({ draftId, template: template.id }).unwrap();
      setFound(out.answers);
      const first: TemplateAnswers = {};
      for (const a of out.answers) first[a.key] = a.value;
      setAnswers(first);
    } catch {
      // Nothing found reads as "ask everything": never a dead end.
      setFound([]);
    }
  };

  useEffect(() => {
    if (!askName && currentName && !name) setName(currentName);
  }, [askName, currentName]); // eslint-disable-line react-hooks/exhaustive-deps

  const foundByKey = useMemo(() => new Map((found ?? []).map(a => [a.key, a])), [found]);
  const questions = template.setup;
  const missing = questions.filter(q => !foundByKey.has(q.key));
  const answered = questions.filter(q => foundByKey.has(q.key));

  if (step === "read") {
    return (
      <div className="ally-readfirst" data-testid="read-first">
        <DsButton variant="link" icon={<ArrowLeft aria-hidden />} onClick={onBack}>
          {C.read.back}
        </DsButton>
        <h2 className="ally-readfirst__title ds-type-h1">{C.read.title}</h2>
        <p className="ally-readfirst__lede ds-type-body">{C.read.lede}</p>
        <AboutTemplateButton
          name={template.name}
          about={template.about}
          documents={template.documents}
          testId="read-first-about"
        />

        <form
          className="ally-readfirst__card ally-readfirst__card--primary"
          onSubmit={async event => {
            event.preventDefault();
            if (!address.trim() || adding) return;
            setAdding(true);
            setReadProblem(null);
            try {
              const result = (await addAddress(address)) as {
                failure?: { message: string } | null;
              };
              if (result?.failure) setReadProblem(result.failure.message);
              else setAddress("");
            } catch {
              setReadProblem(fill(C.read.siteFailed, { domain: address.trim() }));
            } finally {
              setAdding(false);
            }
          }}
        >
          <label className="ally-readfirst__label ds-type-label" htmlFor="read-first-website">
            {C.read.websiteLabel}
          </label>
          <div className="ally-readfirst__row">
            <DsInput
              id="read-first-website"
              inputMode="url"
              placeholder={C.read.websitePlaceholder}
              value={address}
              onChange={event => setAddress(event.target.value)}
              disabled={creditsOut}
            />
            <DsButton
              variant="primary"
              type="submit"
              disabled={!address.trim() || adding || creditsOut}
            >
              {C.read.readIt}
            </DsButton>
          </div>
        </form>

        <div
          className="ally-readfirst__card ally-readfirst__drop"
          onDragOver={event => event.preventDefault()}
          onDrop={event => {
            event.preventDefault();
            const { files } = readableFiles(Array.from(event.dataTransfer.files ?? []));
            if (files.length && filesOk(files)) void addFiles(files);
          }}
        >
          <p className="ally-readfirst__label ds-type-label">{C.read.filesTitle}</p>
          <p className="ds-type-caption text-ds-muted">{C.read.filesHint}</p>
          <FileInput
            ref={fileRef}
            multiple
            accept={SOURCE_ACCEPT}
            data-testid="read-first-files"
            onFiles={picked => {
              const { files } = readableFiles(picked);
              if (files.length && filesOk(files)) void addFiles(files);
            }}
          />
          <DsButton
            variant="secondary"
            type="button"
            disabled={creditsOut}
            onClick={() => fileRef.current?.open()}
          >
            {C.read.chooseFile}
          </DsButton>
        </div>

        {(added || readProblem) && (
          <ul
            className="ally-readfirst__progress"
            aria-live="polite"
            data-testid="read-first-progress"
          >
            {crawl?.domain && (
              <li
                data-state={
                  crawl.status === "running"
                    ? "busy"
                    : crawl.status === "failed"
                      ? "failed"
                      : "done"
                }
              >
                <span className="ally-readfirst__dot" aria-hidden="true" />
                <span>
                  {crawl.status === "running"
                    ? fill(C.read.readingSite, { domain: crawl.domain, n: crawl.pagesRead })
                    : crawl.status === "failed"
                      ? fill(C.read.siteFailed, { domain: crawl.domain })
                      : fill(C.read.readSite, { domain: crawl.domain, n: crawl.pagesRead })}
                </span>
              </li>
            )}
            {docs.map(doc => (
              <li
                key={doc.id}
                data-state={
                  doc.status === "indexed" || doc.status === "needs_review"
                    ? "done"
                    : doc.status === "failed"
                      ? "failed"
                      : "busy"
                }
              >
                <span className="ally-readfirst__dot" aria-hidden="true" />
                <span>
                  <strong>{doc.title}</strong> ·{" "}
                  {doc.status === "failed"
                    ? C.read.fileFailed
                    : doc.status === "indexed" || doc.status === "needs_review"
                      ? C.read.readFile
                      : C.read.readingFile}
                </span>
              </li>
            ))}
            {readProblem && (
              <li data-state="failed">
                <span className="ally-readfirst__dot" aria-hidden="true" />
                <span>{readProblem}</span>
              </li>
            )}
          </ul>
        )}
        {facts > 0 && (
          <p className="ally-readfirst__learned ds-type-h4" data-testid="read-first-learned">
            {facts === 1 ? C.read.learnedOne : fill(C.read.learned, { n: facts })}
          </p>
        )}

        <div className="ally-readfirst__actions">
          <DsButton
            variant="primary"
            type="button"
            disabled={!added || facts === 0}
            onClick={() => void toFound(true)}
            data-testid="read-first-next"
          >
            {reading ? C.read.nextWhileReading : C.read.next}
          </DsButton>
          <DsButton variant="ghost" type="button" onClick={() => void toFound(false)}>
            {C.read.none}
          </DsButton>
        </div>
      </div>
    );
  }

  if (found === null) {
    return (
      <div className="ally-readfirst" data-testid="read-first-looking" aria-busy="true">
        <p className="ally-readfirst__lede ally-readfirst__looking ds-type-body">
          {C.found.looking}
        </p>
      </div>
    );
  }

  const title =
    answered.length === 0
      ? C.found.titleNone
      : missing.length === 0
        ? fill(C.found.titleAll, { found: answered.length })
        : fill(C.found.titleSome, { found: answered.length, missing: missing.length });

  const question = (q: TemplateCard["setup"][number]) => {
    const source = foundByKey.get(q.key);
    return (
      <div
        key={q.key}
        className={`ally-readfirst__question${source ? " is-found" : ""}`}
        data-testid={source ? "found-answer" : "missing-answer"}
      >
        <SetupQuestion
          ask={q.ask}
          hint={source ? undefined : q.hint}
          kind={q.kind}
          choices={q.choices}
          value={answers[q.key]}
          hideSkipNote
          onChange={value => {
            const next = { ...answers };
            if (value === undefined) delete next[q.key];
            else next[q.key] = value;
            setAnswers(next);
            if (source) setEdited(new Set(edited).add(q.key));
          }}
        />
        {source && (
          <p className="ally-readfirst__source ds-type-body">
            {edited.has(q.key)
              ? C.found.changed
              : source.sources.map(s => fill(C.found.from, { title: s.title })).join(" · ")}
          </p>
        )}
      </div>
    );
  };

  return (
    <form
      className="ally-readfirst"
      data-testid="read-first-found"
      onSubmit={event => {
        event.preventDefault();
        const clean: TemplateAnswers = {};
        for (const [key, value] of Object.entries(answers)) if (!empty(value)) clean[key] = value;
        // RX1 H3: a phone typed by the owner counts as confirmed for crisis replies; one read from
        // their pages and left as found waits for their confirmation, so ally-be is told which.
        const read = questions
          .filter(q => q.kind === "phone" && clean[q.key] !== undefined)
          .filter(q => foundByKey.has(q.key) && !edited.has(q.key))
          .map(q => q.key);
        if (read.length) clean._read = read;
        onSetUp(clean, askName && name.trim() ? name.trim() : null);
      }}
    >
      <h2 className="ally-readfirst__title ds-type-h1">{title}</h2>
      <p className="ally-readfirst__lede ds-type-body">{C.found.lede}</p>
      <AboutTemplateButton
        name={template.name}
        about={template.about}
        documents={template.documents}
        testId="read-first-about"
      />

      {(askName || missing.length > 0) && (
        <section aria-label={C.found.missing}>
          <h3 className="ally-readfirst__heading ds-type-label">{C.found.missing}</h3>
          {askName && (
            <label className="ally-readfirst__question">
              <span className="ally-templates__ask">{C.found.name}</span>
              <DsInput
                value={name}
                maxLength={120}
                onChange={event => setName(event.target.value)}
                autoFocus
                data-testid="read-first-name"
              />
            </label>
          )}
          {missing.map(question)}
          <p className="ds-type-caption text-ds-muted">{C.found.skipNote}</p>
        </section>
      )}
      {answered.length > 0 && (
        <section aria-label={C.found.foundHeading}>
          <h3 className="ally-readfirst__heading ds-type-label">{C.found.foundHeading}</h3>
          {answered.map(question)}
        </section>
      )}

      {problem && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {problem}
        </p>
      )}
      <div className="ally-readfirst__actions">
        <DsButton variant="primary" type="submit" disabled={busy} data-testid="read-first-set-up">
          {busy ? C.found.settingUp : C.found.setUp}
        </DsButton>
        <DsButton variant="ghost" type="button" onClick={() => setStep("read")}>
          {C.found.back}
        </DsButton>
      </div>
    </form>
  );
};

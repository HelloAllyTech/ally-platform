import React, { useRef, useState } from "react";

import { ArrowLeft, ArrowRight, Files, Globe, LayoutTemplate, MessageSquare } from "lucide-react";

import { Button, Input as DsInput } from "@ally-ui-mono/design-system";
import { useGetTemplateCatalogueQuery } from "@api";
import type { BotTemplateCard } from "@api";
import { Input, PrimaryButton } from "@components/v2";
import type { TemplateAnswers, TemplateCard } from "@types";

import { BUILD_COPY } from "./copy";
import { useReportStage } from "./CreateProgress";
import { TemplateCatalog } from "./TemplateCatalog";
import { SOURCE_ACCEPT, filesOk, readableFiles } from "./useSources";
import { TF1_COPY } from "../../AssistantHome/copy/tf1";
import { TemplateSetup } from "../../Templates/TemplateSetup";
import { fill } from "../copy";

import type { LucideIcon } from "lucide-react";

const S = BUILD_COPY.start;

type View = "choose" | "template" | "library" | "website" | "documents";

/** Back to the choices: the same arrow and place on every sub-view. */
const Back: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <Button variant="ghost" onClick={onClick}>
    <ArrowLeft size={16} aria-hidden="true" />
    {S.back}
  </Button>
);

/**
 * The left panel of a new, blank chatbot. One screen: start from an example (the quickest way,
 * offered while the chatbot is blank), or build it from your own information with a website,
 * documents or an interview. The test chatbot is already on the right.
 */
export const StartPanel: React.FC<{
  busy: boolean;
  problem: string | null;
  /** $0: the own-information paths need AI, so they show the contact-Ally line; a template still works. */
  creditsOut: boolean;
  /** Hidden once the chatbot is no longer blank (409 `not_blank`). */
  templatesOffered: boolean;
  onTemplate: (
    template: BotTemplateCard,
    answers: Record<string, string | boolean | string[]>,
  ) => void;
  /**
   * TF1 S6: a use-case template (T1: For organisations, For businesses), applied whole to the
   * draft: purpose, pack, instructions, languages, lists, checkup questions and the answers.
   */
  onUseCase?: (templateId: string, answers: TemplateAnswers) => void;
  /** UX2: an example was chosen; the caller reads first, then asks only what's missing. */
  onChooseExample?: (template: TemplateCard) => void;
  onWebsite: (address: string) => void;
  onDocuments: (files: File[]) => void;
  onInterview: () => void;
  /** Book plan P5: open on the template catalogue (the two-choice start's "template"). */
  initialView?: "template";
  /** With `initialView`: the template picked on the landing page, its questions open. */
  initialTemplateId?: string | null;
  /** With `initialView`: back to the two choices instead of the old start's choices. */
  onBack?: () => void;
}> = ({
  busy,
  problem,
  creditsOut,
  templatesOffered,
  onTemplate,
  onUseCase,
  onChooseExample,
  onWebsite,
  onDocuments,
  onInterview,
  initialView,
  initialTemplateId,
  onBack,
}) => {
  const [view, setViewState] = useState<View>(initialView ?? "choose");
  const setView = (next: View) => (next === "choose" && onBack ? onBack() : setViewState(next));
  const [address, setAddress] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const useCases = useGetTemplateCatalogueQuery(undefined, {
    skip: view !== "template" || !onUseCase,
  });
  useReportStage(view === "website" || view === "documents" ? "info" : "start");

  const error = (problem || fileProblem) && (
    <p className="ally-error" role="alert">
      {problem ?? fileProblem}
    </p>
  );

  const addFiles = (chosen: File[]) => {
    const { files: picked, leftOut } = readableFiles(chosen);
    const next = [...files, ...picked];
    if (!filesOk(next)) {
      setFileProblem(S.fileLimits);
      return;
    }
    setFileProblem(leftOut.length ? fill(S.leftOut, { names: leftOut.join(", ") }) : null);
    setFiles(next);
  };

  if (view === "template" && templatesOffered && onUseCase) {
    return (
      <div className="ally-build__start ally-create" data-testid="start-use-cases">
        <TemplateSetup
          catalogue={useCases.data}
          loading={useCases.isLoading}
          failed={useCases.isError}
          onRetry={() => void useCases.refetch()}
          busy={busy}
          error={problem}
          onBack={() => setView("choose")}
          onSubmit={(template, answers) => onUseCase(template.id, answers)}
          onChoose={onChooseExample}
          initialId={initialTemplateId ?? undefined}
        />
        <button type="button" className="ally-link ally-small" onClick={() => setView("library")}>
          {TF1_COPY.create.moreStartingPoints}
        </button>
      </div>
    );
  }

  if ((view === "library" || view === "template") && templatesOffered) {
    return (
      <TemplateCatalog
        busy={busy}
        problem={problem}
        onApply={onTemplate}
        onBack={() => setView(onUseCase ? "template" : "choose")}
      />
    );
  }

  if (view === "website") {
    return (
      <form
        className="ally-build__start ally-create"
        onSubmit={event => {
          event.preventDefault();
          if (address.trim() && !busy) onWebsite(address);
        }}
      >
        <Back onClick={() => setView("choose")} />
        <h2 className="ally-create__title">{S.website}</h2>
        <p className="ally-create__lede">{S.websiteLede}</p>
        <div className="ally-readfirst__card ally-readfirst__card--primary">
          <label className="ally-readfirst__label" htmlFor="build-start-address">
            {S.addressLabel}
          </label>
          <div className="ally-readfirst__row">
            <DsInput
              id="build-start-address"
              inputMode="url"
              placeholder={S.addressPlaceholder}
              value={address}
              onChange={e => setAddress(e.target.value)}
              autoFocus
            />
            <PrimaryButton type="submit" disabled={!address.trim() || busy}>
              {S.read}
            </PrimaryButton>
          </div>
        </div>
        {error}
      </form>
    );
  }

  if (view === "documents") {
    return (
      <div className="ally-build__start ally-create">
        <Back onClick={() => setView("choose")} />
        <h2 className="ally-create__title">{S.documents}</h2>
        <p className="ally-create__lede">{S.documentsLede}</p>
        <div
          className={`ally-readfirst__card ally-readfirst__drop ally-create__drop${dragging ? " is-over" : ""}`}
          data-testid="start-drop"
          onDragOver={event => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={event => {
            event.preventDefault();
            setDragging(false);
            const dropped = Array.from(event.dataTransfer.files ?? []);
            if (dropped.length && !busy) addFiles(dropped);
          }}
        >
          <Files size={32} aria-hidden="true" className="ally-create__drop-icon" />
          <p className="ally-readfirst__label">{S.dropHere}</p>
          <p className="ally-small">{S.fileLimits}</p>
          <Input
            ref={fileRef}
            type="file"
            multiple
            hidden
            accept={SOURCE_ACCEPT}
            data-testid="start-upload"
            onChange={event => {
              const picked = Array.from(event.target.files ?? []);
              event.target.value = "";
              addFiles(picked);
            }}
          />
          <Button variant="secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
            {S.chooseFiles}
          </Button>
        </div>
        {files.length > 0 && (
          <ul className="ally-build__list ally-create__files">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`}>
                <span>{file.name}</span>
                <button
                  type="button"
                  className="ally-frame__close"
                  aria-label={fill(S.removeFile, { name: file.name })}
                  onClick={() => setFiles(files.filter((_, i) => i !== index))}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="ally-create__actions">
          <PrimaryButton disabled={!files.length || busy} onClick={() => onDocuments(files)}>
            {S.upload}
          </PrimaryButton>
        </div>
        {error}
      </div>
    );
  }

  const own: { id: string; title: string; hint: string; icon: LucideIcon; go: () => void }[] = [
    {
      id: "website",
      title: S.website,
      hint: S.websiteHint,
      icon: Globe,
      go: () => setView("website"),
    },
    {
      id: "documents",
      title: S.documents,
      hint: S.documentsHint,
      icon: Files,
      go: () => setView("documents"),
    },
    {
      id: "interview",
      title: S.interview,
      hint: S.interviewHint,
      icon: MessageSquare,
      go: onInterview,
    },
  ];

  return (
    <div className="ally-build__start ally-create" data-testid="start-panel">
      <h2 className="ally-create__title">{templatesOffered ? S.heading : S.scratch}</h2>
      <p className="ally-create__lede">{templatesOffered ? S.lede : S.scratchHint}</p>
      {templatesOffered && (
        <button
          type="button"
          className="ally-create__hero ally-press"
          data-testid="start-template"
          disabled={busy}
          onClick={() => setView("template")}
        >
          <span className="ally-create__hero-icon" aria-hidden="true">
            <LayoutTemplate size={24} />
          </span>
          <span className="ally-create__hero-body">
            <span className="ally-create__hero-title">
              {S.template}
              <span className="ally-create__badge">{S.quickest}</span>
            </span>
            <span className="ally-create__hint">{S.templateHint}</span>
          </span>
          <ArrowRight size={20} aria-hidden="true" className="ally-create__hero-arrow" />
        </button>
      )}
      {templatesOffered && <h3 className="ally-create__or">{S.orOwn}</h3>}
      {creditsOut && <p className="ally-small">{BUILD_COPY.credits.body}</p>}
      <ul className="ally-create__ways" data-testid="start-methods">
        {own.map(o => {
          const Icon = o.icon;
          return (
            <li key={o.id}>
              <button
                type="button"
                className="ally-create__way ally-press"
                data-testid={`start-${o.id}`}
                disabled={busy || creditsOut}
                onClick={o.go}
              >
                <Icon size={24} aria-hidden="true" className="ally-create__way-icon" />
                <span className="ally-create__way-title">{o.title}</span>
                <span className="ally-create__hint">{o.hint}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {error}
    </div>
  );
};

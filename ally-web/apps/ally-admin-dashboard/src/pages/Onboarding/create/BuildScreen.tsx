import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useNavigate, useSearchParams } from "react-router-dom";

import { Button, Orb } from "@ally-ui-mono/design-system";
import {
  useApplyBotTemplateMutation,
  useApplyDraftTemplateMutation,
  useGetAssistantCopilotThreadQuery,
  useGetAssistantInterviewQuery,
  useGetBotDraftQuery,
  useGetTemplateCatalogueQuery,
  useGetChatbotDocumentsQuery,
  usePatchBotDraftMutation,
  useSetBuildModeMutation,
  useStartAssistantInterviewMutation,
} from "@api";
import type { BotTemplateCard, BuildMode, StartPath } from "@api";
import { AssistantCopilotPanel } from "@components/assistant-copilot";
import { TemplateWelcome } from "@components/assistant-copilot";
import { BookStart, INTERVIEW_COPY, InterviewScreen } from "@components/assistant-interview";
import { AssistantWorkspace } from "@components/assistant-workspace";
import { SplitBuild } from "@components/good-bots";
import { useKnowledgeBookEnabled } from "@components/knowledge-book";
import { ROUTES } from "@constants";
import type { AssistantCopilotRequest, TemplateAnswers, TemplateCard } from "@types";

import { BuildBreadcrumb } from "./BuildBreadcrumb";
import { BuildShell } from "./BuildShell";
import { Copilot } from "./Copilot";
import { BUILD_COPY } from "./copy";
import { CREATE_STAGES, CreateProgress, CreateStageProvider } from "./CreateProgress";
import { DirectForm } from "./DirectForm";
import { GoLiveSection } from "./GoLive";
import {
  asList,
  asText,
  codeOf,
  crawlFailureText,
  defaultMode,
  isCreditsRequired,
  messageOf,
  modeAfterStart,
  showsStart,
  suggestionsFor,
} from "./logic";
import { PendingBar } from "./PendingBar";
import { ReadThenAsk } from "./ReadThenAsk";
import { SourcesSection } from "./Sources";
import { StartPanel } from "./StartPanel";
import { useDraftEvents } from "./useDraftEvents";
import { useSources } from "./useSources";
import { useWorkingCopy } from "./useWorkingCopy";
import { SPLIT_COPY, fill } from "../copy";
import { DraftTestPane } from "../DraftTestPane";
import { SCRATCH } from "../flow/groups";
import { createSplitBridge } from "../splitBridge";

import type { CreateStage } from "./CreateProgress";
import type { Narration } from "./useDraftEvents";
import type { FixTools } from "../FixThis";
import type { BotDraftView, PatchOp } from "../types";

import "./build.css";

/**
 * Build in minutes (25 Dec): a blank start opens in the builder too, Preview beside the Copilot,
 * and the Copilot asks the setup questions there. The full-screen step screen is no longer opened.
 */
const SCRATCH_IN_BUILDER = true;

const B = BUILD_COPY;

const snapshotKey = (draftId: string) => `ally.build.template.${draftId}`;
const readSnapshot = (draftId: string): Record<string, string> | null => {
  try {
    const raw = window.localStorage.getItem(snapshotKey(draftId));
    return raw ? (JSON.parse(raw) as Record<string, string>) : null;
  } catch {
    return null;
  }
};
const writeSnapshot = (draftId: string, value: Record<string, string>) => {
  try {
    window.localStorage.setItem(snapshotKey(draftId), JSON.stringify(value));
  } catch {
    // no storage: the "From template" tags last until the page closes
  }
};

/**
 * The Create and Build screen (stage 3): one screen for a new chatbot and an existing one. The test
 * chatbot is on the right from the first moment. On the left, a blank chatbot offers Pick a
 * template or Start from scratch (website, documents, interview); after that, Copilot or the form
 * (an icon toggle), both editing the same working copy. After go-live, edits stage and a pending
 * bar applies them.
 */
export const BuildScreen: React.FC<{
  draftId: string;
  canEdit?: boolean;
  /** The chatbot is archived: nothing can be tested. */
  archived?: boolean;
  /** The create screen shows the go-live section; Build shows it until the chatbot is live. */
  surface: "create" | "build";
  /** The working copy is gone (a blank deleted while this tab was open). */
  onGone?: () => void;
}> = ({ draftId, canEdit = true, archived = false, surface, onGone }) => {
  const copy = useWorkingCopy(draftId);
  const wc = copy.wc;
  const draft = useGetBotDraftQuery(draftId);
  const catalogue = useGetTemplateCatalogueQuery();
  const [welcomeAnswered, setWelcomeAnswered] = useState(false);
  // FX17 B4: a bot started from the gallery runs the library template built on the card's use case;
  // its welcome is the card's (`base`), with what the install made.
  const startedFrom = wc?.template
    ? catalogue.data?.groups
        ?.flatMap(g => g.templates)
        .find(t => t.id === (wc.template?.base ?? wc.template?.id))
    : undefined;
  const navigate = useNavigate();
  const [narration, setNarration] = useState<Narration[]>([]);
  // TF1 round 2 (Saathi B-7): after Go live the section stays, with "It's live", the link and the
  // budget set aside, instead of vanishing with no confirmation.
  const [wentLive, setWentLive] = useState(false);
  const [mode, setMode] = useState<BuildMode | null>(null);
  const [startedPath, setStartedPath] = useState<StartPath | null>(null);
  // Good Bots phase 3: Set up with forms leaves the start for the form pane.
  const [formsChosen, setFormsChosen] = useState(false);
  // A choice made on the Create tab or the landing page: a template is applied once, on landing,
  // with the copilot-and-preview screen already open; scratch starts the interview, once.
  const [params, setParams] = useSearchParams();
  const handedStart = params.get("start");
  const handedTemplate = handedStart && handedStart !== SCRATCH ? handedStart : null;
  const handedScratch = useRef(handedStart === SCRATCH);
  // UX2: the example being set up, read first then only the missing questions asked.
  const [example, setExample] = useState<TemplateCard | null>(null);
  const [startBusy, setStartBusy] = useState(false);
  const [startProblem, setStartProblem] = useState<string | null>(null);
  const [templatesOffered, setTemplatesOffered] = useState(true);
  const [templateNote, setTemplateNote] = useState<{ name: string; indexing: number } | null>(null);
  const [snapshot, setSnapshot] = useState<Record<string, string> | null>(() =>
    readSnapshot(draftId),
  );
  const [bridge] = useState(createSplitBridge);
  // The Create screen's four steps: the view on the left says which one it is (`useReportStage`),
  // and every step it shows in this visit is remembered, so a step a path skips reads as skipped.
  const [reportedStage, setReportedStage] = useState<CreateStage>("start");
  const [visited, setVisited] = useState<ReadonlySet<CreateStage>>(() => new Set());
  const reportStage = useCallback((next: CreateStage) => {
    setReportedStage(next);
    setVisited(seen => (seen.has(next) ? seen : new Set(seen).add(next)));
  }, []);
  const [setBuildMode] = useSetBuildModeMutation();
  const [applyTemplate] = useApplyBotTemplateMutation();
  const [applyUseCase] = useApplyDraftTemplateMutation();
  const [patchDraft] = usePatchBotDraftMutation();
  const sources = useSources(draftId, wc?.chatbotId ?? null);
  // Book plan P6: where the server reports the saved copilot on, the workspace (form, copilot and
  // test side by side) replaces this screen's two halves. Off (the default), nothing changes.
  const copilotThread = useGetAssistantCopilotThreadQuery(wc?.chatbotId ?? "", {
    skip: !wc?.chatbotId,
  });
  // Book plan P5: with the saved copilot on, a new assistant starts from two choices, and scratch
  // opens the interview full screen until its essentials are in. Off, nothing here changes.
  const copilotOn = Boolean(copilotThread.data?.enabled);
  const interviewQuery = useGetAssistantInterviewQuery(wc?.chatbotId ?? "", {
    skip: !wc?.chatbotId || !copilotOn,
  });
  const interview = interviewQuery.data?.enabled ? interviewQuery.data.state : null;
  const [startInterview] = useStartAssistantInterviewMutation();
  const book = useKnowledgeBookEnabled(wc?.chatbotId ?? "");
  // The interview stays full screen while locked, and after the unlock until the author leaves
  // it ("Try it now", "Finish for now"); a later visit to an unlocked assistant opens the workspace.
  const [inInterview, setInInterview] = useState(false);
  const [makeItYours, setMakeItYours] = useState<AssistantCopilotRequest | null>(null);
  useEffect(() => {
    if (SCRATCH_IN_BUILDER) return;
    if (interview?.started && interview.mode === "scratch" && !interview.unlocked) {
      setInInterview(true);
    }
  }, [interview?.started, interview?.mode, interview?.unlocked]);

  useEffect(() => {
    if (copy.gone) onGone?.();
  }, [copy.gone]); // eslint-disable-line react-hooks/exhaustive-deps

  // The remembered mode, once the working copy is read.
  useEffect(() => {
    if (wc && mode === null) setMode(defaultMode(wc));
  }, [wc, mode]);

  const refreshAll = useCallback(() => {
    void copy.refresh();
    void draft.refetch();
  }, [copy, draft]);

  useDraftEvents(draftId, {
    onNarration: n => setNarration(list => [...list, n]),
    onChanged: refreshAll,
  });

  // TF1 round 2: "Reading <document>…" gets its ending in Copilot once the document is ready
  // (the server narrates a site's end, not a file's), so Copilot agrees with the form's "Ready".
  const reading = narration.filter(n => n.stage === "document").map(n => n.text);
  const documents = useGetChatbotDocumentsQuery(wc?.chatbotId ?? "", {
    skip: !wc?.chatbotId || reading.length === 0,
    pollingInterval: 8000,
  });
  useEffect(() => {
    const done = new Set(narration.filter(n => n.stage === "document-read").map(n => n.text));
    const fresh = (documents.data ?? [])
      .filter(d => (d.status === "indexed" || d.status === "failed") && d.title)
      .filter(d => reading.some(text => text.startsWith(`Reading ${d.title}`)))
      .map(d => ({
        stage: "document-read",
        text: fill(d.status === "indexed" ? B.copilot.documentRead : B.copilot.documentFailed, {
          title: d.title,
        }),
      }))
      .filter(n => !done.has(n.text));
    if (fresh.length) setNarration(list => [...list, ...fresh]);
  }, [documents.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseMode = (next: BuildMode, path?: StartPath) => {
    setMode(next);
    return setBuildMode({ id: draftId, mode: next, ...(path ? { path } : {}) })
      .unwrap()
      .then(() => undefined)
      .catch(() => undefined);
  };

  /** True when it started; a refusal is shown as the start problem. */
  const begin = async (
    path: Exclude<StartPath, "scratch">,
    action: () => Promise<unknown>,
  ): Promise<boolean> => {
    setStartBusy(true);
    setStartProblem(null);
    try {
      await action();
      setStartedPath(path);
      // Stored before the re-read, so a reload straight after a template still opens the form.
      await chooseMode(modeAfterStart(path), path);
      refreshAll();
      return true;
    } catch (error) {
      if (isCreditsRequired(error)) {
        copy.markCreditsOut();
        setStartProblem(B.credits.body);
      } else if (codeOf(error) === "not_blank") {
        setTemplatesOffered(false);
        setStartProblem(B.templates.notBlank);
      } else if (path === "website") {
        setStartProblem(crawlFailureText(codeOf(error), messageOf(error)));
      } else {
        setStartProblem(messageOf(error) ?? B.templates.failedApply);
      }
      return false;
    } finally {
      setStartBusy(false);
    }
  };

  const onTemplate = (template: BotTemplateCard, answers: Record<string, unknown>) =>
    void begin("template", async () => {
      const result = await applyTemplate({
        id: draftId,
        templateId: template.id,
        answers,
      }).unwrap();
      const versions = Object.fromEntries(
        Object.entries(result.workingCopy.fields).map(([k, f]) => [k, f.version]),
      );
      writeSnapshot(draftId, versions);
      setSnapshot(versions);
      setTemplateNote({ name: result.template.name, indexing: result.sourcesIndexing });
      await afterTemplate();
    });

  // TF1 S6: a use-case template applies whole to the draft (T1 "one click in setup").
  const onUseCaseAsync = (templateId: string, answers: TemplateAnswers) =>
    begin("template", async () => {
      const { result } = await applyUseCase({ draftId, template: templateId, answers }).unwrap();
      setTemplateNote({ name: result.template.name, indexing: 0 });
      await afterTemplate();
    });
  const onUseCase = (templateId: string, answers: TemplateAnswers) =>
    void onUseCaseAsync(templateId, answers);

  // A template picked on the Create tab lands here already chosen: it is applied once, with the
  // copilot-and-preview screen already open, and `afterTemplate` then starts the interview. A
  // reload finds it applied (or no longer blank) and only drops the address parameter; a failure
  // keeps the parameter, so the screen offers Try again and a reload tries once more.
  const appliedStart = useRef(false);
  const startTemplateId = handedTemplate;
  const startCatalogue = useGetTemplateCatalogueQuery(undefined, { skip: !startTemplateId });
  const startName = startTemplateId
    ? (startCatalogue.data?.groups ?? [])
        .flatMap(g => g.templates)
        .find(t => t.id === startTemplateId)?.name
    : null;
  const consumeStart = () =>
    setParams(
      prev => {
        const next = new URLSearchParams(prev);
        next.delete("start");
        return next;
      },
      { replace: true },
    );
  const applyStartTemplate = async () => {
    if (!startTemplateId) return;
    if (await onUseCaseAsync(startTemplateId, {})) consumeStart();
  };
  useEffect(() => {
    if (!startTemplateId || appliedStart.current) return;
    if (!wc?.chatbotId || copilotThread.isLoading) return;
    appliedStart.current = true;
    if (!wc.blank || wc.template) {
      consumeStart();
      return;
    }
    void applyStartTemplate();
  });

  /**
   * A3, G5: after a template, the interview opens in "make it yours" mode in the copilot pane,
   * asking only what the template leaves open. Never blocks the template: a failure here leaves
   * the assistant as the template made it.
   */
  async function afterTemplate() {
    if (!copilotOn || !wc?.chatbotId) return;
    try {
      await startInterview({ chatbotId: wc.chatbotId, mode: "template" }).unwrap();
      // The Copilot opens with the template welcome; "Customise it" starts the questions.
    } catch {
      // the template stands; the author can still talk to the copilot
    }
  }

  // A2: scratch opens the interview at once, on a first question written by the server.
  const onScratch = async () => {
    if (!wc?.chatbotId) return;
    setStartBusy(true);
    setStartProblem(null);
    try {
      await startInterview({ chatbotId: wc.chatbotId, mode: "scratch" }).unwrap();
      if (SCRATCH_IN_BUILDER) {
        // The Copilot asks the first question in its panel, as it does after a template.
        setMakeItYours({
          id: `make-it-yours-${Date.now()}`,
          message: INTERVIEW_COPY.makeItYours,
          context: { screen: "workspace" },
          interview: { resume: true },
        });
      } else {
        setInInterview(true);
      }
      setStartedPath("interview");
      await chooseMode("copilot", "interview");
      refreshAll();
    } catch {
      setStartProblem(INTERVIEW_COPY.start.startFailed);
    } finally {
      setStartBusy(false);
    }
  };

  const onWebsite = (address: string) =>
    void begin("website", async () => {
      const result = await sources.addAddress(address);
      if (result.failure) {
        throw { data: { errorCode: result.failure.errorCode, message: result.failure.message } };
      }
    });

  const onDocuments = (files: File[]) => void begin("documents", () => sources.addFiles(files));
  const onInterview = () => {
    setStartedPath("interview");
    chooseMode("copilot", "interview");
  };

  // Fix this, Add a fact and the tone/rule fixes from the test pane, through the same field queue.
  const fix: FixTools = useMemo(
    () => ({
      edit: async (target: "draft" | "learned", ops: PatchOp[]) => {
        if (target === "draft") {
          for (const op of ops) {
            if (op.path === "/tone") {
              if ((await copy.commit("tone", op.value)).status !== "saved") return false;
            } else if (op.path === "/extraNever/-") {
              const rules = [...asList(copy.values.extraNever), String(op.value)];
              if ((await copy.commit("extraNever", rules)).status !== "saved") return false;
            } else return false;
          }
          return true;
        }
        const view = draft.data;
        if (view && view.status === "active") {
          try {
            await patchDraft({ id: draftId, target, ops, version: view.version }).unwrap();
            void draft.refetch();
            return true;
          } catch {
            // falls through to the notes below for an added fact
          }
        }
        // A live chatbot's facts: an added answer goes into the owner's notes (staged like any edit).
        const add = ops.find(op => op.op === "add" && op.path === "/facts/-");
        const text = (add?.value as { text?: string } | undefined)?.text;
        if (!text) return false;
        const notes = asText(copy.values.ownerNotes).trim();
        return (
          (await copy.commit("ownerNotes", notes ? `${notes}\n${text}` : text)).status === "saved"
        );
      },
      upload: async (files: File[]) => {
        try {
          await sources.addFiles(files);
          refreshAll();
          return true;
        } catch (error) {
          if (isCreditsRequired(error)) copy.markCreditsOut();
          return false;
        }
      },
    }),
    [copy, draft, draftId, patchDraft, sources, refreshAll],
  );

  const onForms = () => {
    setFormsChosen(true);
    void chooseMode("form");
  };

  const startShown = Boolean(
    wc && showsStart(wc) && !startedPath && !formsChosen && copilotThread.data?.enabled,
  );
  const interviewReady = Boolean(wc?.chatbotId && interviewQuery.data?.enabled);
  useEffect(() => {
    if (!handedScratch.current || !startShown || !interviewReady) return;
    handedScratch.current = false;
    void onScratch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startShown, interviewReady]);

  if (!wc) {
    return (
      <div
        data-look="good-bots"
        className="ally-v2 ally-gb ally-build ally-build--loading"
        data-testid="build-screen"
      >
        {copy.failed ? (
          <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
            {B.loadFailed}{" "}
            <Button variant="ghost" onClick={() => void copy.refresh()}>
              {B.retry}
            </Button>
          </p>
        ) : (
          <>
            <Orb size={48} working />
            <p className="ds-type-caption text-ds-muted">{B.loading}</p>
          </>
        )}
      </div>
    );
  }

  const knowledge = (draft.data?.draft as { knowledgeDocumentIds?: string[] } | undefined)
    ?.knowledgeDocumentIds;
  const hasSources =
    (knowledge?.length ?? 0) > 0 ||
    Boolean(draft.data?.crawl.domain) ||
    copy.pending.some(p => p.field === "sources");
  const suggestions = suggestionsFor(copy.values, hasSources);
  // A template already picked on the Create tab skips the start choices altogether.
  const start = showsStart(wc) && !startedPath && !formsChosen && !startTemplateId;
  const currentMode = mode ?? defaultMode(wc);

  const paneView = {
    ...(draft.data ?? ({} as BotDraftView)),
    id: draftId,
    chatbotId: wc.chatbotId,
    status: draft.data?.status ?? "active",
    version: draft.data?.version ?? 0,
    draft: {
      ...(draft.data?.draft ?? ({} as BotDraftView["draft"])),
      assistantName: asText(copy.values.assistantName),
      introduction: asText(copy.values.introduction),
      suggestedQuestions: asList(copy.values.suggestedQuestions),
      extraNever: asList(copy.values.extraNever),
    },
    learned: draft.data?.learned ?? { facts: [], dropped: 0 },
    crawl: draft.data?.crawl ?? (undefined as unknown as BotDraftView["crawl"]),
  } as BotDraftView;

  const usable = Boolean(wc.chatbotId) && !archived && draft.data?.status !== "abandoned";

  // On the Create screen the way back and the name sit in a row of their own under the page's top
  // bar, above the build area, not in the bar beside the logo. The name is edited there.
  const chatbotName = asText(copy.values.name) || B.title;
  const breadcrumb = (
    <BuildBreadcrumb
      name={chatbotName}
      onRename={async next => (await copy.commit("name", next)).status === "saved"}
    />
  );

  // Setting up (a start, reading, the questions) or, once started, trying it and turning it on.
  // Opened on a chatbot already past its start (nothing reported in this visit), every earlier
  // step reads as done.
  const stage: CreateStage = start || example ? reportedStage : "try";
  const seen = visited.size ? visited : new Set<CreateStage>(CREATE_STAGES);

  const left = (
    <div
      className={`ally-build__left${surface === "create" ? " ally-build__left--create" : ""}`}
      data-testid="build-left"
    >
      <header
        className={`ally-build__head${surface === "create" ? " ally-build__head--create" : ""}`}
      >
        {surface === "create" ? (
          <h2 className="ds-type-h4 ally-flush">{SPLIT_COPY.build.title}</h2>
        ) : (
          <h2 className="ds-type-h4 ally-flush">{chatbotName}</h2>
        )}
        {!start && !example && (
          <div className="ally-build__modes" role="group" aria-label={B.modes.label}>
            {(["copilot", "form"] as const).map(m => (
              <Button
                key={m}
                variant={currentMode === m ? "primary" : "secondary"}
                size="sm"
                wrap
                aria-pressed={currentMode === m}
                aria-label={B.modes[m]}
                title={B.modes[`${m}Hint`]}
                data-testid={`mode-${m}`}
                onClick={() => chooseMode(m)}
              >
                <span aria-hidden="true">{m === "copilot" ? "💬" : "☰"}</span>
                <span className="ally-build__mode-label">{B.modes[m]}</span>
              </Button>
            ))}
          </div>
        )}
      </header>
      {surface === "create" && <CreateProgress current={stage} visited={seen} />}
      {copy.creditsOut && (
        <div className="ally-build__credits" role="note" data-testid="build-credits">
          <strong>{B.credits.title}.</strong> {B.credits.body}
        </div>
      )}
      <PendingBar copy={copy} disabled={!canEdit} />
      {templateNote && (
        <p className="ds-type-caption text-ds-muted" role="status" data-testid="template-applied">
          {templateNote.indexing > 0
            ? fill(templateNote.indexing === 1 ? B.templates.indexingOne : B.templates.indexing, {
                name: templateNote.name,
                n: templateNote.indexing,
              })
            : fill(B.templates.applied, { name: templateNote.name })}
        </p>
      )}
      {example ? (
        <ReadThenAsk
          draftId={draftId}
          template={example}
          draft={draft.data}
          busy={startBusy}
          problem={startProblem}
          creditsOut={copy.creditsOut}
          addAddress={sources.addAddress}
          addFiles={sources.addFiles}
          onBack={() => setExample(null)}
          onSetUp={(answers, name) =>
            void (async () => {
              if (name) await copy.commit("name", name);
              if (await onUseCaseAsync(example.id, answers)) {
                setExample(null);
                // UX2 (§2): Set it up lands on the assistant's home, with its checklist.
                if (wc.chatbotId) navigate(ROUTES.CHATBOT_DETAIL.replace(":botId", wc.chatbotId));
              }
            })()
          }
        />
      ) : start ? (
        <StartPanel
          busy={startBusy}
          problem={startProblem}
          creditsOut={copy.creditsOut}
          templatesOffered={templatesOffered && wc.blank && !wc.template}
          onTemplate={onTemplate}
          onUseCase={onUseCase}
          onChooseExample={setExample}
          onWebsite={onWebsite}
          onDocuments={onDocuments}
          onInterview={onInterview}
        />
      ) : (
        <>
          <div hidden={currentMode !== "copilot"}>
            {(() => {
              const browserCopilot = (
                <Copilot
                  copy={copy}
                  draftId={draftId}
                  canEdit={canEdit}
                  interview={startedPath === "interview"}
                  narration={narration}
                  suggestions={suggestions}
                  addAddress={sources.addAddress}
                  addFiles={sources.addFiles}
                />
              );
              // Book plan P4: the saved copilot replaces the browser-only one wherever the server
              // has it switched on; while it is off (the default) the old Copilot stays.
              return wc.chatbotId ? (
                <AssistantCopilotPanel
                  chatbotId={wc.chatbotId}
                  context={{ screen: "build" }}
                  onTryIt={question => bridge.ask(question)}
                  onConfigChanged={refreshAll}
                  fallback={browserCopilot}
                />
              ) : (
                browserCopilot
              );
            })()}
          </div>
          <div hidden={currentMode !== "form"}>
            <DirectForm
              copy={copy}
              draftId={draftId}
              chatbotId={wc.chatbotId}
              canEdit={canEdit}
              templateSnapshot={wc.template ? snapshot : null}
              suggestions={suggestions}
              addAddress={sources.addAddress}
              addFiles={sources.addFiles}
              goLive={surface === "create" || !copy.live || wentLive}
              onWentLive={() => setWentLive(true)}
              accessMode={draft.data?.draft?.access?.mode}
            />
          </div>
        </>
      )}
    </div>
  );

  const testPane = (
    <DraftTestPane
      draftId={draftId}
      view={paneView}
      fix={canEdit ? fix : undefined}
      bridge={bridge}
      settingsHash={copy.settingsHash}
      usable={usable}
      placeholder={archived ? B.archived : undefined}
      aiOff={copy.creditsOut ? B.credits.body : null}
      onReplyHash={copy.noteReplyHash}
      onCreditsRequired={copy.markCreditsOut}
      // Book plan P8 (F2): in the workspace, a live assistant's test has the version switch.
      versions={Boolean(copilotThread.data?.enabled && copy.live)}
    />
  );

  // While the interview's state is read, nothing: neither the old start nor the old Copilot may
  // flash before the two choices or the interview.
  if (
    wc.chatbotId &&
    (copilotThread.isLoading || (copilotOn && !interviewQuery.data && !interviewQuery.isError))
  ) {
    return (
      <div
        data-look="good-bots"
        className="ally-v2 ally-gb ally-build ally-build--loading"
        data-testid="build-screen"
      >
        <Orb size={48} working />
      </div>
    );
  }

  if (copilotOn && start && wc.chatbotId && interviewQuery.data?.enabled) {
    return (
      <div
        data-look="good-bots"
        className="ally-v2 ally-gb ally-build ally-build--book"
        data-testid="build-screen"
      >
        {surface === "create" && <div className="ally-build__crumbrow">{breadcrumb}</div>}
        <BookStart
          busy={startBusy}
          problem={startProblem}
          onScratch={() => void onScratch()}
          onForms={onForms}
          // Build in minutes (25 Dec): the Copilot's first question offers the first templates
          // as chips; a tap applies one at once, and its questions come one at a time after.
          templates={
            templatesOffered && wc.blank && !wc.template
              ? (catalogue.data?.groups ?? [])
                  .flatMap(g => g.templates)
                  .map(t => ({ id: t.id, name: t.name }))
              : undefined
          }
          onPickTemplate={id => onUseCase(id, {})}
          renderTemplates={back => (
            <div className="ally-build__left ally-build__left--create">
              <StartPanel
                busy={startBusy}
                problem={startProblem}
                creditsOut={copy.creditsOut}
                templatesOffered={templatesOffered && wc.blank && !wc.template}
                onTemplate={onTemplate}
                onUseCase={onUseCase}
                onWebsite={onWebsite}
                onDocuments={onDocuments}
                onInterview={() => void onScratch()}
                // No separate question page: the template is applied on the tap.
                onChooseExample={card => onUseCase(card.id, {})}
                initialView="template"
                onBack={back}
              />
            </div>
          )}
        />
      </div>
    );
  }

  if (
    !SCRATCH_IN_BUILDER &&
    copilotOn &&
    wc.chatbotId &&
    interview?.started &&
    interview.mode === "scratch" &&
    !interview.finished &&
    (inInterview || !interview.unlocked)
  ) {
    return (
      <div
        data-look="good-bots"
        className="ally-v2 ally-gb ally-build ally-build--interview"
        data-testid="build-screen"
      >
        {surface === "create" && <div className="ally-build__crumbrow">{breadcrumb}</div>}
        <InterviewScreen
          chatbotId={wc.chatbotId}
          draftId={draftId}
          state={interview}
          bookEnabled={book.enabled}
          addFiles={sources.addFiles}
          addAddress={sources.addAddress}
          refresh={() => {
            void interviewQuery.refetch();
            refreshAll();
          }}
          onLeave={() => {
            setInInterview(false);
            void interviewQuery.refetch();
            refreshAll();
          }}
        />
      </div>
    );
  }

  if (copilotThread.data?.enabled && !start && wc.chatbotId) {
    const showGoLive = surface === "create" || !copy.live || wentLive;
    const startOnForm = formsChosen || wc.buildMode === "form";
    const notices = (
      <>
        {copy.creditsOut && (
          <div className="ally-build__credits" role="note" data-testid="build-credits">
            <strong>{B.credits.title}.</strong> {B.credits.body}
          </div>
        )}
        {startTemplateId && !wc.template && (startBusy || startProblem) && (
          <div
            className="ally-build__starting"
            role={startProblem ? "alert" : "status"}
            data-testid="template-starting"
          >
            {startProblem ? (
              <>
                <span className="ally-error-gap ds-type-caption text-ds-danger">
                  {startProblem}
                </span>
                <Button variant="secondary" onClick={() => void applyStartTemplate()}>
                  {B.retry}
                </Button>
              </>
            ) : (
              <span className="ds-type-caption text-ds-muted">
                {startName
                  ? fill(B.templates.settingUp, { name: startName })
                  : B.templates.settingUpPlain}
              </span>
            )}
          </div>
        )}
      </>
    );
    const workspace = (
      <AssistantWorkspace
        chatbotId={wc.chatbotId}
        // A good bot's home has History as a tab of its own; the Create screen has no such tab.
        changeCentre={surface === "create"}
        canEdit={canEdit && !archived}
        live={copy.live}
        testPane={testPane}
        // Without the knowledge book, today's sources list. With it on for this assistant the
        // workspace shows the book (P3) here instead, and drops this list.
        knowledge={
          <SourcesSection
            draftId={draftId}
            chatbotId={wc.chatbotId}
            pending={copy.pending}
            creditsOut={copy.creditsOut}
            disabled={!canEdit}
            addAddress={sources.addAddress}
            addFiles={sources.addFiles}
            onCreditsOut={copy.markCreditsOut}
          />
        }
        goLive={
          showGoLive ? (
            <GoLiveSection
              draftId={draftId}
              chatbotId={wc.chatbotId}
              live={copy.live}
              disabled={!canEdit}
              onLive={() => {
                setWentLive(true);
                void copy.refresh();
              }}
              onCreditsOut={copy.markCreditsOut}
              field={name => ({ name, copy, disabled: !canEdit })}
              accessMode={draft.data?.draft?.access?.mode}
            />
          ) : undefined
        }
        todoCount={suggestions.length}
        hasSources={hasSources}
        askTest={question => bridge.ask(question)}
        onConfigChanged={refreshAll}
        initialRequest={makeItYours}
        copilotWelcome={
          startedFrom ? (
            <TemplateWelcome
              card={startedFrom}
              made={wc?.template ?? undefined}
              onCustomise={
                welcomeAnswered || !copilotOn
                  ? undefined
                  : () => {
                      setWelcomeAnswered(true);
                      setMakeItYours({
                        id: `make-it-yours-${Date.now()}`,
                        message: INTERVIEW_COPY.makeItYours,
                        context: { screen: "workspace" },
                        interview: { resume: true },
                      });
                    }
              }
              onTryFirst={() => setWelcomeAnswered(true)}
            />
          ) : undefined
        }
        startOnForm={startOnForm}
      />
    );
    // TE1 UI: the Create screen is one shell, as a good bot's page is: one header, the setup menu,
    // the section and one side panel (the Copilot or Try it). A home's Edit is inside the home's.
    if (surface === "create") {
      return (
        <div
          data-look="good-bots"
          className="ally-v2 ally-gb ally-build ally-build--workspace ally-build--shell"
          data-testid="build-screen"
          data-live={copy.live ? "1" : "0"}
        >
          <BuildShell
            chatbotId={wc.chatbotId}
            name={chatbotName}
            onRename={async next => (await copy.commit("name", next)).status === "saved"}
            canEdit={canEdit && !archived}
            live={copy.live}
            initialPanel={startOnForm ? "try" : "copilot"}
            notices={notices}
          >
            {workspace}
          </BuildShell>
        </div>
      );
    }
    return (
      <div
        data-look="good-bots"
        className="ally-v2 ally-gb ally-build ally-build--workspace"
        data-testid="build-screen"
        data-live={copy.live ? "1" : "0"}
      >
        {notices}
        {workspace}
      </div>
    );
  }

  return (
    <div
      data-look="good-bots"
      className={`ally-v2 ally-gb ally-build${surface === "create" ? " ally-build--crumb" : ""}`}
      data-testid="build-screen"
      data-live={copy.live ? "1" : "0"}
    >
      {surface === "create" && <div className="ally-build__crumbrow">{breadcrumb}</div>}
      <SplitBuild
        build={<CreateStageProvider value={reportStage}>{left}</CreateStageProvider>}
        test={testPane}
        labels={SPLIT_COPY.layout}
      />
    </div>
  );
};

import React, { useCallback, useEffect, useId, useRef, useState } from "react";

import { toast } from "sonner";

import {
  useAbandonRoleplayInterviewMutation,
  useApproveRoleplayInterviewMutation,
  useEditRoleplayInterviewPlanStatesMutation,
  useGetRoleplayInterviewMutation,
  useLinkRoleplayInterviewMutation,
  useOpenRoleplayInterviewMutation,
} from "@api";
import { en, ROUTES } from "@constants";
import {
  RoleplayInterviewBrief,
  RoleplayInterviewGeneration,
  RoleplayInterviewPlan,
  RoleplayInterviewPlanStateEdit,
  RoleplayInterviewSession,
} from "@types";

import { useIsPlatformAdmin } from "../../hooks/useIsPlatformAdmin";
import { useRoleplayInterviewStream } from "../../hooks/useRoleplayInterviewStream";
import { absoluteAppUrl } from "../../utils/absoluteAppUrl";
import { AgentAnswerPayload, AgentReceipt, ChatComposer, ChatMessage } from "../agent-chat";
import { BROWSE_CHARACTER_VALUE, CharacterLibraryPicker } from "./CharacterLibraryPicker";
import {
  BROWSE_COMPETENCY_VALUE,
  CompetencyLibraryPicker,
  CREATE_COMPETENCY_VALUE,
  MAX_ROLEPLAY_COMPETENCIES,
} from "./CompetencyLibraryPicker";
import { LanguageVoiceChoice, LanguageVoicePicker } from "./LanguageVoicePicker";
import { LanguageVoiceQuestion } from "./LanguageVoiceQuestion";
import { RoleplayBriefPanel } from "./RoleplayBriefPanel";
import { RoleplayPlanCard } from "./RoleplayPlanCard";
import { RoleplayStagesPanel } from "./RoleplayStagesPanel";

// Stages is last and only for platform admins: a look behind the scenes, as in Course Copilot.
const ALL_PANEL_TABS = ["build", "brief", "stages"] as const;
type PanelTab = (typeof ALL_PANEL_TABS)[number];

interface RoleplayInterviewPanelProps {
  /** The roleplay being edited, once it has been saved: the interview is kept with it. */
  scenarioId?: number | null;
  /** The plan was approved: build the roleplay from these inputs. */
  onApproved: (
    generation: RoleplayInterviewGeneration,
    sessionId: string,
    /** The trainer's languages and voices from the Brief tab (languageId → voiceId, "" = agent). */
    languageVoices: LanguageVoiceChoice,
  ) => void;
  /** Use the six quick steps instead. */
  onUseSteps?: () => void;
  /** Kept for callers; the tabs work the same beside the form. */
  compact?: boolean;
}

/**
 * The roleplay interview, Course Copilot's way for one roleplay: the agent asks one choice
 * question at a time and fills the brief beside the chat; when nothing is still needed it
 * proposes a plan, and approving it builds the roleplay into the form.
 */
export const RoleplayInterviewPanel: React.FC<RoleplayInterviewPanelProps> = ({
  scenarioId,
  onApproved,
  onUseSteps,
}) => {
  const strings = en.roleplayInterview;
  const [session, setSession] = useState<RoleplayInterviewSession | null>(null);
  const [brief, setBrief] = useState<RoleplayInterviewBrief>({});
  const [stillNeeded, setStillNeeded] = useState<string[]>([]);
  // `stale`: the brief changed after the plan was drafted — still shown, not approvable as is.
  const [plan, setPlan] = useState<{
    plan: RoleplayInterviewPlan;
    version: number;
    stale?: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [openSession] = useOpenRoleplayInterviewMutation();
  const [getSession] = useGetRoleplayInterviewMutation();
  const [approve, { isLoading: approving }] = useApproveRoleplayInterviewMutation();
  const [editPlanStates] = useEditRoleplayInterviewPlanStatesMutation();
  const [link] = useLinkRoleplayInterviewMutation();
  const [abandon] = useAbandonRoleplayInterviewMutation();
  const feedEndRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<PanelTab>("build");
  const isPlatformAdmin = useIsPlatformAdmin();
  const PANEL_TABS: readonly PanelTab[] = isPlatformAdmin
    ? ALL_PANEL_TABS
    : ALL_PANEL_TABS.filter(name => name !== "stages");
  // Languages and voices: start from what the agent recorded, until the trainer changes them.
  const [languageVoices, setLanguageVoices] = useState<LanguageVoiceChoice>({});
  const [languagesTouched, setLanguagesTouched] = useState(false);
  useEffect(() => {
    if (languagesTouched) return;
    setLanguageVoices(previous =>
      Object.fromEntries(
        (brief.languages ?? []).map(l => [l.languageId, previous[l.languageId] ?? ""]),
      ),
    );
  }, [brief.languages, languagesTouched]);
  // The brief changed while the trainer was in the chat: a dot on the Brief tab.
  const [briefUnseen, setBriefUnseen] = useState(false);
  const tabRefs = useRef<Partial<Record<PanelTab, HTMLButtonElement | null>>>({});
  const idPrefix = useId();
  const selectTab = (next: PanelTab) => {
    setTab(next);
    if (next === "brief") setBriefUnseen(false);
  };

  const adopt = useCallback((next: RoleplayInterviewSession) => {
    setSession(next);
    setBrief(next.brief ?? {});
    setStillNeeded(next.stillNeeded ?? []);
    setPlan(
      next.plan
        ? {
            plan: next.plan,
            version: next.planVersion,
            stale: next.status === "INTERVIEWING",
          }
        : null,
    );
  }, []);

  const { messages, isStreaming, send, stop, hydrate, reset } = useRoleplayInterviewStream({
    sessionId: session?.id ?? null,
    onBrief: (nextBrief, nextStillNeeded, planStale) => {
      setBrief(nextBrief);
      setStillNeeded(nextStillNeeded);
      setBriefUnseen(true);
      // A changed brief retires the plan it was made from — it stays in view, marked out of date,
      // until the agent proposes a new one or the trainer edits it.
      if (planStale) setPlan(previous => (previous ? { ...previous, stale: true } : previous));
    },
    onPlan: (nextPlan, version) => {
      setPlan({ plan: nextPlan, version });
      setBriefUnseen(true);
    },
  });

  // Open (or resume) the interview for this roleplay.
  const openedRef = useRef(false);
  useEffect(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    (async () => {
      try {
        const opened = await openSession(scenarioId ? { scenarioId } : {}).unwrap();
        const detail = await getSession(opened.id).unwrap();
        adopt(detail.session);
        hydrate(detail.messages ?? []);
      } catch {
        toast.error(strings.openFailed);
      } finally {
        setLoading(false);
      }
    })();
  }, [adopt, getSession, hydrate, openSession, scenarioId, strings.openFailed]);

  // Keep the interview with the roleplay once the roleplay has been saved.
  useEffect(() => {
    if (session && scenarioId && session.scenarioId !== scenarioId) {
      void link({ id: session.id, scenarioId })
        .unwrap()
        .then(adopt)
        .catch(() => undefined);
    }
  }, [adopt, link, scenarioId, session]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length, plan]);

  // "Browse the Character Library" / "Browse the competency library" on their cards open a picker;
  // what is picked there is the card's answer. "Create a new competency" opens the Competencies
  // page in a new tab (no competency agent yet).
  const [browsing, setBrowsing] = useState<{
    kind: "character" | "competency";
    questionId: string;
    optionIds: string[];
  } | null>(null);
  // The picker opens below the card, often off-screen: bring it into view (Ankita's test).
  const pickerRef = useRef<HTMLDivElement>(null);
  // After the card has settled its own focus, so nothing pulls the page back up.
  useEffect(() => {
    if (!browsing) return undefined;
    const timer = window.setTimeout(() => {
      pickerRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      const picker = pickerRef.current;
      (
        picker?.querySelector<HTMLElement>("input") ?? picker?.querySelector<HTMLElement>("button")
      )?.focus({
        preventScroll: true,
      });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [browsing]);
  const handleAnswer = async (payload: AgentAnswerPayload): Promise<boolean | "open"> => {
    const question = messages.find(m => m.question?.id === payload.questionId)?.question;
    const chosen = payload.answer?.selectedOptionIds ?? [];
    const pickedWith = (value: string) =>
      question?.options?.find(o => o.value === value && chosen.includes(o.id));
    if (question?.field === "characterId" && pickedWith(BROWSE_CHARACTER_VALUE)) {
      setBrowsing({ kind: "character", questionId: payload.questionId, optionIds: chosen });
      return "open";
    }
    if (question?.field === "competencyIds") {
      if (pickedWith(CREATE_COMPETENCY_VALUE)) {
        window.open(absoluteAppUrl(ROUTES.COMPETENCIES), "_blank", "noopener");
        toast.info(strings.competencies.createOpened);
        return "open";
      }
      if (pickedWith(BROWSE_COMPETENCY_VALUE)) {
        setBrowsing({ kind: "competency", questionId: payload.questionId, optionIds: chosen });
        return "open";
      }
    }
    return send(payload.message, { questionId: payload.questionId, answer: payload.answer });
  };
  const handleBrowsePick = (picked: { id: string; name: string }) => {
    if (!browsing) return;
    const { questionId, optionIds } = browsing;
    setBrowsing(null);
    void send(strings.library.chose(picked.name), {
      questionId,
      answer: { selectedOptionIds: optionIds, characterId: picked.id },
    });
  };
  // Several competencies may be picked at once; they go back together with the card's ticks.
  const handleCompetencyPicks = (picked: { id: string; name: string }[]) => {
    if (!browsing || !picked.length) return;
    const { questionId, optionIds } = browsing;
    setBrowsing(null);
    void send(strings.competencies.chose(picked.map(p => p.name)), {
      questionId,
      answer: { selectedOptionIds: optionIds, competencyIds: picked.map(p => p.id) },
    });
  };
  // The card's own competency ticks count towards the five a roleplay can be scored on.
  const competencyPicksLeft = (() => {
    if (browsing?.kind !== "competency") return MAX_ROLEPLAY_COMPETENCIES;
    const question = messages.find(m => m.question?.id === browsing.questionId)?.question;
    const ticked = (question?.options ?? []).filter(
      o =>
        browsing.optionIds.includes(o.id) &&
        o.value !== BROWSE_COMPETENCY_VALUE &&
        o.value !== CREATE_COMPETENCY_VALUE,
    ).length;
    return Math.max(1, MAX_ROLEPLAY_COMPETENCIES - ticked);
  })();

  /**
   * The language question answered with the picker: the languages go back as the question's
   * options (by their language-id values), so the server records them in the brief; a language the
   * agent did not offer goes as text. The voices stay here, for the build.
   */
  const handleLanguageVoices = (
    question: { id: string; options?: { id: string; label: string; value?: string }[] },
    choice: LanguageVoiceChoice,
  ) => {
    setLanguagesTouched(true);
    setLanguageVoices(choice);
    const ids = Object.keys(choice);
    const options = question.options ?? [];
    const optionIds = options.filter(o => o.value && ids.includes(String(o.value))).map(o => o.id);
    const offered = new Set(options.map(o => String(o.value)));
    const extra = ids.filter(id => !offered.has(id));
    const labels = options.filter(o => optionIds.includes(o.id)).map(o => o.label);
    const summary = [...labels, ...(extra.length ? [strings.voices.otherIds(extra)] : [])].join(
      ", ",
    );
    void send(summary, {
      questionId: question.id,
      answer: {
        ...(optionIds.length ? { selectedOptionIds: optionIds } : {}),
        ...(extra.length ? { customValues: [strings.voices.otherIds(extra)] } : {}),
      },
    });
  };

  const handleApprove = async () => {
    if (!session || !plan) return;
    try {
      const approved = await approve({ id: session.id, planVersion: plan.version }).unwrap();
      adopt(approved.session);
      onApproved(approved.generation, approved.session.id, languageVoices);
    } catch (caught) {
      const status = (caught as { status?: number })?.status;
      toast.error(status === 409 ? strings.planChanged : strings.approveFailed);
    }
  };

  // The trainer's own edit of the states: a new plan version, ready to approve; the chat shows it.
  const handleSaveStates = async (
    states: RoleplayInterviewPlanStateEdit[],
  ): Promise<string[] | null> => {
    if (!session || !plan) return null;
    try {
      const saved = await editPlanStates({
        id: session.id,
        planVersion: plan.version,
        states,
      }).unwrap();
      adopt(saved.session);
      const detail = await getSession(session.id).unwrap();
      hydrate(detail.messages ?? []);
      toast.success(strings.plan.editStates.saved);
      return null;
    } catch (caught) {
      const failure = caught as { status?: number; data?: { errors?: string[]; message?: string } };
      if (failure?.status === 400 && failure.data?.errors?.length) return failure.data.errors;
      if (failure?.status === 409) return [failure.data?.message ?? strings.planChanged];
      toast.error(strings.plan.editStates.saveFailed);
      return [strings.plan.editStates.saveFailed];
    }
  };

  const handleStartOver = async () => {
    if (!session) return;
    try {
      await abandon(session.id).unwrap();
      const fresh = await openSession(scenarioId ? { scenarioId } : {}).unwrap();
      adopt(fresh);
      reset();
    } catch {
      toast.error(strings.openFailed);
    }
  };

  const started = messages.length > 0;
  const approved = session?.status === "APPROVED";

  const chat = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar flex flex-col gap-3 pb-3">
        {!started && !loading && (
          <div
            className="rounded-lg bg-background-secondary px-4 py-3 text-sm text-typography-700"
            data-testid="interview-welcome"
          >
            <p>{strings.welcome}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {en.agentBuilderSuggestions.ideas.map(idea => (
                <button
                  key={idea.label}
                  type="button"
                  title={idea.text}
                  onClick={() => void send(idea.text)}
                  className="rounded-full border border-border-light bg-white px-3 py-1 text-xs text-typography-800 hover:border-primary hover:bg-primary-50"
                >
                  {idea.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map(message => (
          <div key={message.id} className="flex flex-col gap-1">
            {message.question?.field === "languageIds" ? (
              <LanguageVoiceQuestion
                question={message.question}
                value={languageVoices}
                answered={Boolean(message.answeredWith || message.answeredAnswer)}
                disabled={isStreaming || approved}
                onConfirm={choice => handleLanguageVoices(message.question!, choice)}
              />
            ) : (
              <ChatMessage
                message={message}
                onAnswerQuestion={handleAnswer}
                disabled={isStreaming || approved}
              />
            )}
            {message.role === "assistant" && (message as { receipt?: unknown }).receipt ? (
              <AgentReceipt receipt={(message as { receipt?: unknown }).receipt} />
            ) : null}
          </div>
        ))}
        {plan && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary-200 bg-primary-50 px-4 py-3 text-sm"
            data-testid="plan-notice"
          >
            <span className="text-typography-900">
              {approved ? strings.tabs.planApproved : strings.tabs.planReady(plan.plan.title)}
            </span>
            <span className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => selectTab("brief")}
                className="text-primary-700 underline"
              >
                {strings.tabs.reviewPlan}
              </button>
              <button
                type="button"
                onClick={() => selectTab("brief")}
                className="text-primary-700 underline"
              >
                {strings.voices.chooseLink}
              </button>
              {!approved && (
                <button
                  type="button"
                  onClick={() => void handleApprove()}
                  disabled={approving || plan.stale}
                  title={plan.stale ? strings.plan.outOfDate : undefined}
                  className="rounded bg-primary px-3 py-1.5 text-white disabled:opacity-60"
                >
                  {approving ? strings.plan.approving : strings.plan.approve}
                </button>
              )}
            </span>
          </div>
        )}
        <div ref={pickerRef}>
          {browsing && !approved && browsing.kind === "character" && (
            <CharacterLibraryPicker onPick={handleBrowsePick} onClose={() => setBrowsing(null)} />
          )}
          {browsing && !approved && browsing.kind === "competency" && (
            <CompetencyLibraryPicker
              onPick={handleCompetencyPicks}
              onClose={() => setBrowsing(null)}
              maxPicks={competencyPicksLeft}
            />
          )}
        </div>
        <div ref={feedEndRef} />
      </div>
      {!approved && (
        <div className="shrink-0 border-t border-border-light pt-3">
          <ChatComposer
            onSend={text => void send(text)}
            onStop={stop}
            isStreaming={isStreaming}
            disabled={loading || !session}
            placeholder={started ? strings.placeholder : strings.firstPlaceholder}
          />
          <div className="mt-2 flex items-center justify-between text-xs text-typography-600">
            {onUseSteps ? (
              <button type="button" onClick={onUseSteps} className="hover:underline">
                {strings.useSteps}
              </button>
            ) : (
              <span />
            )}
            {started && (
              <button
                type="button"
                onClick={() => void handleStartOver()}
                className="hover:underline"
              >
                {strings.startOver}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const tabIds = (tab: PanelTab) => ({
    tab: `${idPrefix}-tab-${tab}`,
    panel: `${idPrefix}-panel-${tab}`,
  });
  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const index = PANEL_TABS.indexOf(tab);
    const next =
      event.key === "Home"
        ? PANEL_TABS[0]
        : event.key === "End"
          ? PANEL_TABS[PANEL_TABS.length - 1]
          : PANEL_TABS[
              (index + (event.key === "ArrowRight" ? 1 : -1) + PANEL_TABS.length) %
                PANEL_TABS.length
            ];
    selectTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="roleplay-interview">
      {/* Course Copilot's two panes for one roleplay: Build is the chat, Brief what it has
          gathered and the plan to approve. A dot marks the pane that changed out of sight. */}
      <div
        role="tablist"
        aria-label={strings.tabs.label}
        onKeyDown={handleTabKeyDown}
        className="flex shrink-0 gap-1 border-b border-neutral-200"
      >
        {PANEL_TABS.map(name => {
          const isActive = name === tab;
          return (
            <button
              key={name}
              ref={node => {
                tabRefs.current[name] = node;
              }}
              id={tabIds(name).tab}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={tabIds(name).panel}
              tabIndex={isActive ? 0 : -1}
              onClick={() => selectTab(name)}
              className={`-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500 ${
                isActive
                  ? "border-primary-500 font-medium text-primary-700"
                  : "border-transparent text-typography-800 hover:text-typography-900"
              }`}
            >
              {strings.tabs[name]}
              {name === "brief" && briefUnseen && (
                <span
                  role="img"
                  aria-label={strings.tabs.updated}
                  title={strings.tabs.updated}
                  className="inline-block h-1.5 w-1.5 rounded-full bg-primary-500"
                />
              )}
              {name === "brief" && stillNeeded.length > 0 && (
                <span className="rounded-full bg-amber-100 px-1.5 text-[11px] text-amber-900">
                  {strings.tabs.neededCount(stillNeeded.length)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={tabIds(tab).panel}
        aria-labelledby={tabIds(tab).tab}
        className={`flex min-h-0 flex-1 flex-col pt-3 ${tab !== "build" ? "overflow-y-auto custom-scrollbar" : ""}`}
      >
        {tab === "build" ? (
          chat
        ) : tab === "stages" && isPlatformAdmin ? (
          session ? (
            <RoleplayStagesPanel sessionId={session.id} busy={isStreaming} />
          ) : (
            <p className="text-sm text-typography-600">{strings.stagesTab.noSession}</p>
          )
        ) : (
          <div className="flex flex-col gap-4 pb-4">
            <RoleplayBriefPanel brief={brief} stillNeeded={stillNeeded} />
            <LanguageVoicePicker
              value={languageVoices}
              disabled={approved}
              onChange={next => {
                setLanguagesTouched(true);
                setLanguageVoices(next);
              }}
            />
            {plan ? (
              <RoleplayPlanCard
                plan={plan.plan}
                onApprove={approved ? undefined : handleApprove}
                approving={approving}
                approved={approved}
                outOfDate={plan.stale}
                onSaveStates={approved || isStreaming ? undefined : handleSaveStates}
              />
            ) : (
              <p className="text-sm text-typography-600">{strings.tabs.noPlanYet}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

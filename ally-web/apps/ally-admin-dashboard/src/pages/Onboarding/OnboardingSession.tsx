import React from "react";

import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import { useGetTemplateOriginQuery } from "@api";
import { AssistantLine, Orb, StepFrame, TellMeSomethingElse } from "@components/v2";
import { ROUTES } from "@constants";

import { CheckupScreen } from "./CheckupScreen";
import { COPY } from "./copy";
import { BuildScreen } from "./create/BuildScreen";
import { MakeItYoursScreen } from "./MakeItYours";
import { defaultsConfirmation } from "./purposes";
import {
  BuildingScreen,
  DesignScreen,
  InterviewScreen,
  LearnedScreen,
  LiveScreen,
  QuestionScreen,
  ReadingScreen,
  SafetyScreen,
} from "./Screens";
import { DraftTemplate } from "./screens/DraftTemplate";
import { ShareScreen } from "./screens/Share";
import { reached } from "./steps";
import { TEMPLATE_PARAM } from "./TemplateLanding";
import { CreateGate } from "../BuilderHome/CreateGate";

import type { OnboardingScreen } from "./flow";
import type { OnboardingSession as OnboardingSessionState } from "./useOnboardingSession";
import type { BrandEditor } from "../../hooks/brand/useBrandEditor";

/** Screens with cards side by side get the wider column (DESIGN.md §2 max widths). */
const WIDTH: Partial<Record<OnboardingScreen, "result" | "wide">> = {
  learned: "result",
  safety: "result",
  design: "wide",
  make: "wide",
  checkup: "result",
  live: "result",
};

/**
 * `/assistants/new/:draftId` (stage 3): the Create and Build screen for this chatbot. A setup that
 * was in progress before stage 3 lands here too, with its old step ignored. Below 1280px the
 * "open on a laptop" message shows instead, as on `/assistants/new`, unless the saved copilot is on.
 * A blank deleted while this tab was open starts a new one.
 *
 * `?template=<id>` is a template picked on the Create tab: the screen applies it once, then the
 * parameter is dropped so a reload does not ask again.
 */
export const OnboardingSession: React.FC = () => {
  const { draftId = "" } = useParams<{ draftId: string }>();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const startTemplateId = params.get(TEMPLATE_PARAM);
  return (
    <CreateGate>
      <BuildScreen
        key={draftId}
        draftId={draftId}
        surface="create"
        startTemplateId={startTemplateId}
        onStartConsumed={() =>
          setParams(
            previous => {
              const next = new URLSearchParams(previous);
              next.delete(TEMPLATE_PARAM);
              return next;
            },
            { replace: true },
          )
        }
        onGone={() => navigate(ROUTES.CHATBOT_NEW, { replace: true })}
      />
    </CreateGate>
  );
};

/**
 * The old one-screen-at-a-time flow drawn from its state. Superseded by the Create and Build
 * screen (stage 3); kept only for the dev harness (`/dev/onboarding`), which renders it from
 * fixtures.
 */
export const OnboardingView: React.FC<{
  s: OnboardingSessionState;
  editor?: BrandEditor;
  /** Unused now the shell header carries the way home; kept so the dev harness still compiles. */
  onLeave?: () => void;
  /** Back to the start, after "Try a different website" removed this unfinished assistant. */
  onStartOver?: () => void;
  onConnectWhatsApp: (chatbotId: string) => void;
}> = ({ s, editor, onStartOver, onConnectWhatsApp }) => {
  const view = s.view;
  const flow = s.flow;
  // T1: a template's examples still in a list are asked about before going live.
  const chatbotId = view?.chatbotId ?? "";
  const origin = useGetTemplateOriginQuery(chatbotId, { skip: !chatbotId }).data;

  if (!view || !flow) {
    return (
      <div
        className="ally-v2 ally-gb"
        style={{ height: "100%", display: "grid", placeItems: "center" }}
      >
        <Orb size={56} working />
      </div>
    );
  }

  const screen = flow.screen;
  const working = s.sending && screen !== "question" && screen !== "building";
  const builderLine = working ? (
    <AssistantLine working streaming={Boolean(s.streaming)}>
      {s.streaming || s.working || ""}
    </AssistantLine>
  ) : null;

  const body = (() => {
    switch (screen) {
      case "interview":
        return (
          <InterviewScreen
            view={view}
            busy={s.sending}
            working={s.working}
            streaming={s.streaming}
            onSend={s.say}
            onDone={() => s.pass("interview")}
          />
        );
      case "reading":
        return <ReadingScreen view={view} reading={s.reading} onDone={() => s.pass("reading")} />;
      case "learned":
        return (
          <>
            <LearnedScreen
              view={view}
              busy={s.sending}
              onPatch={s.edit}
              onConfirm={s.confirmLearned}
              onDescribe={s.describe}
              onUpload={s.upload}
              onStartOver={async () => {
                if (await s.discard()) onStartOver?.();
              }}
            />
            {view.step === "learned" && (
              <DraftTemplate busy={s.sending} onApply={s.applyTemplate} />
            )}
          </>
        );
      case "safety":
        return (
          <SafetyScreen
            view={view}
            line={flow.line}
            onContinue={() => s.pass("safety")}
            onChoosePack={s.choosePack}
            choosing={s.choosingPack}
          />
        );
      case "question":
        return (
          <QuestionScreen
            key={view.transcript.length}
            lead={flow.question.lead}
            title={flow.question.title}
            subtitle={flow.question.subtitle}
            eyebrow={flow.question.eyebrow}
            options={flow.options}
            multiSelect={flow.multiSelect}
            textAnswer={flow.textAnswer}
            busy={s.sending}
            working={s.working}
            streaming={s.streaming}
            onChoose={s.chooseChip}
            onSay={s.say}
          />
        );
      case "design":
        return (
          <DesignScreen
            designs={view.designs ?? []}
            chosen={view.draft.purpose ?? view.draft.design}
            canChoose={s.canChooseDesign}
            line={working ? undefined : flow.line}
            onChoose={id => {
              const card = view.designs?.find(d => d.id === id);
              if (card) s.chooseDesign(card);
            }}
            onDescribe={s.say}
          />
        );
      case "building":
        return (
          <BuildingScreen
            done={reached(view.step, "share")}
            onContinue={() => s.pass("built")}
            confirmation={defaultsConfirmation(view)}
          />
        );
      case "make":
        return (
          <MakeItYoursScreen
            view={view}
            onPatch={s.edit}
            onContinue={() => s.pass("make")}
            editor={editor}
          />
        );
      case "checkup":
        return <CheckupScreen view={view} onContinue={() => s.pass("checkup")} />;
      case "share":
        return (
          <ShareScreen
            view={view}
            examplesLeft={origin?.examples_left ?? null}
            publicAllowed={s.publicAllowed}
            publishing={s.publishing}
            onPublish={(access, emails) => void s.publish(access, emails)}
            safety={s.safety}
            onCheckAgain={s.checkSafetyAgain}
            onOpenCheckup={() => s.pass("checkup", false)}
            onCorrectPack={() => s.pass("safety", false)}
            mustPass={
              s.mustPass && {
                message: s.mustPass.message,
                questions: s.mustPass.questions,
                belowGate: s.mustPass.belowGate,
                onConfirm: () =>
                  void (s.mustPass!.belowGate
                    ? s.publish(
                        s.mustPass!.access,
                        s.mustPass!.emails,
                        Boolean(s.mustPass!.confirmedMustPass),
                        true,
                      )
                    : s.publish(s.mustPass!.access, s.mustPass!.emails, true)),
              }
            }
          />
        );
      case "live":
        return s.published ? (
          <LiveScreen
            view={view}
            published={s.published}
            onConnectWhatsApp={() => onConnectWhatsApp(view.chatbotId!)}
          />
        ) : (
          <Orb size={56} working />
        );
      default:
        return null;
    }
  })();

  const frame = (
    <StepFrame
      screenKey={screen === "question" ? `question-${view.transcript.length}` : screen}
      labels={{
        saved: COPY.frame.saved,
        back: COPY.frame.back,
        step: flow.stepLabel,
        progressSaved: COPY.frame.progressSaved,
        progressLabel: COPY.frame.progressLabel,
      }}
      breadcrumb={view.draft.name || COPY.newAssistant}
      progress={flow.step.progress}
      width={WIDTH[screen] ?? "question"}
      canGoBack={flow.canBack}
      onBack={() => void s.backScreen()}
      below={
        <>
          {builderLine}
          {s.error && (
            <p className="ally-error" role="alert">
              {s.error}
            </p>
          )}
          {s.note && <p className="ally-small">{s.note.text}</p>}
          {screen !== "live" && (
            <TellMeSomethingElse
              labels={{
                collapsed: COPY.frame.tellCollapsed,
                placeholder: COPY.frame.tellPlaceholder,
                send: COPY.frame.send,
                stop: COPY.frame.stop,
              }}
              busy={s.sending}
              disabled={view.status !== "active"}
              onSend={s.say}
              onStop={s.stop}
            />
          )}
        </>
      }
    >
      {body}
    </StepFrame>
  );

  return frame;
};

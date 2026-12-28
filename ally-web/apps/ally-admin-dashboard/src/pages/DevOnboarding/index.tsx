import React, { useEffect, useMemo, useState } from "react";

import { useSearchParams } from "react-router-dom";

import {
  baseView,
  PREVIEW_ACCENT,
  PREVIEW_ACCENT_CONTRAST,
  QUESTIONS,
  READING_FINDINGS,
  SAFETY_LINE,
  say,
} from "./fixtures";
import { flowFor, PassedScreens } from "../Onboarding/flow";
import { OnboardingView } from "../Onboarding/OnboardingSession";
import { OnboardingStart } from "../Onboarding/OnboardingStart";

import type { BrandEditor } from "../../hooks/brand/useBrandEditor";
import type { BotDraftView, PublishResult } from "../Onboarding/types";
import type { OnboardingSession } from "../Onboarding/useOnboardingSession";

/** The flow's stages, in order. `?screen=` opens one; the harness's actions step to the next. */
const STAGES = [
  "reading",
  "reading-done",
  "learned",
  "safety",
  "question-1",
  "question-2",
  "question-3",
  "question-4",
  "design",
  "building",
  "building-done",
  "make",
  "checkup",
  "share",
  "live",
] as const;
type Stage = (typeof STAGES)[number];

const PUBLISHED: PublishResult = {
  chatbotId: "dev-bot",
  slug: "sunrise-mind",
  link: "http://localhost:8081/b/sunrise-mind",
  access: "invite",
};

/** The draft as it stands at a stage, and what the browser has moved past. */
function stageState(stage: Stage): {
  view: BotDraftView;
  passed: PassedScreens;
  drafting: boolean;
} {
  const view = baseView();
  const index = STAGES.indexOf(stage);
  const passed: PassedScreens = {
    interview: true,
    reading: index >= STAGES.indexOf("learned"),
    safety: index >= STAGES.indexOf("question-1"),
    built: index >= STAGES.indexOf("make"),
    make: index >= STAGES.indexOf("checkup"),
    checkup: index >= STAGES.indexOf("share"),
  };
  if (index >= STAGES.indexOf("reading-done")) {
    view.step = "learned";
    view.crawl = { ...view.crawl, status: "done", finishedAt: "2026-11-08T10:00:38.000Z" };
  }
  if (index >= STAGES.indexOf("safety")) {
    view.step = "gaps";
    view.transcript.push(
      say("o-confirm", "owner", "Looks right"),
      say("b-safety", "builder", SAFETY_LINE),
    );
    const answered = Math.max(0, index - STAGES.indexOf("question-1"));
    const asked = Math.min(answered, QUESTIONS.length - 1);
    for (let i = 0; i <= asked; i += 1) {
      if (i > 0) view.transcript.push(say(`o-${i}`, "owner", QUESTIONS[i - 1].chips[1]));
      view.transcript.push(say(`b-q${i}`, "builder", QUESTIONS[i].text, QUESTIONS[i].chips));
    }
    view.conversation = { ...view.conversation, questionsLeft: QUESTIONS.length - asked };
  }
  if (index >= STAGES.indexOf("design")) {
    view.step = "design";
    view.transcript.push(
      say("o-last", "owner", QUESTIONS[QUESTIONS.length - 1].chips[0]),
      say(
        "b-design",
        "builder",
        "Based on what I learned, here's what I'd suggest. You can pick something else, and change it later.",
      ),
    );
    view.conversation = { ...view.conversation, questionsLeft: null };
  }
  if (index >= STAGES.indexOf("building-done")) {
    view.step = "share";
    // The draft's assistant exists from here: Make it yours' topics and the checkup use it.
    view.chatbotId = "dev-bot";
    view.draft.purpose = "enquiries";
    view.draft.prechat = [
      { id: "q1", label: "Name", type: "text", required: true },
      { id: "q2", label: "Phone", type: "phone", required: true },
      {
        id: "q3",
        label: "What are you looking for",
        type: "choice",
        required: false,
        options: ["Individual therapy", "Couples therapy"],
      },
    ];
  }
  if (stage === "live") {
    view.step = "published";
    view.status = "published";
  }
  return { view, passed, drafting: stage === "building" };
}

const noop = () => undefined;

/** A brand editor that holds still: Make it yours' controls and preview, without the API. */
const staticEditor: BrandEditor = {
  brand: {
    logo: null,
    accent: PREVIEW_ACCENT,
    accentContrast: PREVIEW_ACCENT_CONTRAST,
    headingStyle: "classic",
    theme: "light",
    coverImage: null,
    shareImage: null,
    landingImages: { hero: null, gallery: [] },
    peoplePhotos: {},
  },
  images: {},
  imageFor: () => null,
  uploading: {},
  errors: {},
  changed: false,
  saved: true,
  change: noop,
  upload: async () => undefined,
  remove: noop,
  uploadPerson: async () => undefined,
  personUploading: null,
  personError: null,
  undo: noop,
  dismissChanged: noop,
};

/**
 * Onboarding's screens from fixtures, for review and the browser tests (chunk 20d): the real
 * `OnboardingView`, fed by a scripted session whose every action moves to the next stage, so the
 * whole flow can be walked with the keyboard. Development builds only; nothing is sent anywhere.
 */
const DevOnboardingFlow: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const requested = params.get("screen") as Stage | null;
  const [stage, setStage] = useState<Stage>(
    requested && STAGES.includes(requested) ? requested : "reading",
  );
  const next = () => {
    const at = STAGES.indexOf(stage);
    const following = STAGES[Math.min(at + 1, STAGES.length - 1)];
    setStage(following);
    setParams(
      {
        screen: following,
        ...(params.get("split") ? { split: params.get("split") as string } : {}),
      },
      { replace: true },
    );
  };

  // The read and the build finish on their own, as they do for real.
  useEffect(() => {
    if (stage !== "reading" && stage !== "building") return undefined;
    if (params.get("hold") === "1") return undefined;
    const timer = setTimeout(next, 1500);
    return () => clearTimeout(timer);
  });

  const s = useMemo<OnboardingSession>(() => {
    const { view, passed, drafting } = stageState(stage);
    const advance = () => next();
    return {
      view,
      reading: {
        domain: view.crawl.domain,
        read: view.crawl.pagesRead,
        findings: READING_FINDINGS,
        done: stage === "reading" ? null : { n: 15, seconds: 38 },
        startedAt: null,
      },
      rows: [],
      note: null,
      sending: drafting,
      working: drafting ? "Writing your good bot" : null,
      streaming: "",
      error: null,
      questionsLeft: view.conversation.questionsLeft,
      sections: [],
      focusSection: null,
      building: drafting,
      canGoBack: false,
      canChooseDesign: view.step === "design",
      publicAllowed: false,
      published: stage === "live" ? PUBLISHED : null,
      publishing: false,
      // `?gate=below` (Q3-fast): Share as publishing below the checkup's quality gate answers.
      safety: null,
      checkSafetyAgain: () => undefined,
      choosePack: async () => undefined,
      choosingPack: false,
      mustPass:
        stage === "share" && params.get("gate") === "below"
          ? {
              message:
                "8 of 14 questions need a fix: your good bot answered 38% of its questions well, and we suggest at least 70% before you publish. Publish anyway?",
              questions: [],
              access: "invite",
              emails: ["asha@example.com"],
              belowGate: true,
            }
          : null,
      canvasVersion: 0,
      say: advance,
      chooseChip: advance,
      confirmLearned: advance,
      describe: async () => true,
      upload: async () => true,
      discard: async () => true,
      chooseDesign: advance,
      stop: noop,
      back: async () => undefined,
      edit: async () => true,
      publish: async () => advance(),
      flow: flowFor(view, passed, { sending: drafting, drafting, streaming: "" }),
      pass: advance,
      backScreen: async () => undefined,
      // T1: "Start from a template" after reading, answered with a fixed result.
      applyTemplate: async template => ({
        template: { id: template, name: "Services and eligibility" },
        added: ["Services", "Applications"],
        skipped: [],
        pack: { outcome: "none" as const },
        checkups: 7,
        examples: 0,
        channels: null,
      }),
    };
    // `next` changes every render; the stage is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  return (
    <div style={{ height: "100vh" }}>
      <OnboardingView s={s} editor={staticEditor} onLeave={noop} onConnectWhatsApp={noop} />
    </div>
  );
};

/**
 * `?screen=start` (T1): the real start screen, with its ways to begin, Start from a template among
 * them. Its requests go to the API (mocked in the browser tests).
 */
const DevOnboarding: React.FC = () => {
  const [params] = useSearchParams();
  return params.get("screen") === "start" ? (
    <OnboardingStart onLeave={noop} />
  ) : (
    <DevOnboardingFlow />
  );
};

export default DevOnboarding;

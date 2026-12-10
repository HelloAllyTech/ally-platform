import React, { useEffect, useMemo, useRef, useState } from "react";

import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import {
  useCreateBlankBotDraftMutation,
  useGetTemplateCatalogueQuery,
  useSaveOnboardingMutation,
} from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";
import { ROUTES } from "@constants";
import type { TemplateCard } from "@types";

import { FLOW_COPY } from "./copy";
import { SCRATCH } from "./groups";
import { KeepSafeScreen } from "./KeepSafe";
import { MissingScreen } from "./Missing";
import { Actions, fill } from "./parts";
import { forgetStart } from "./pendingStart";
import { ReadingLine } from "./ReadingLine";
import { ReadyScreen } from "./Ready";
import { StartGrid } from "./StartGrid";
import { startTemplates, templateById, tileOf, groupOf } from "./startList";
import { TryFirstScreen } from "./TryFirst";
import { useFlow } from "./useFlow";
import { useBrandEditor } from "../../../hooks/brand/useBrandEditor";
import { fileProblem } from "../../AssistantHome/sections/ReadsFrom";
import { AboutTemplateButton } from "../../Templates/TemplateAbout";
import { looksLikeAddress, messageOf } from "../create/logic";
import { useSources, SOURCE_ACCEPT, SOURCE_MAX_MB } from "../create/useSources";
import { useWorkingCopy } from "../create/useWorkingCopy";

import type { Flow } from "./useFlow";

import "./flow.css";

/** A placeholder name is not shown as the assistant's name. */
const PLACEHOLDER =
  /^(untitled assistant|untitled good bot|your assistant|your good bot|your new ally chatbot \d{7,})?$/i;

/**
 * UX3 Part 2 (`/assistants/new` and `/assistants/new/:draftId`): the new onboarding, one question
 * per screen in a narrow column, seven screens at most, a working answer in Try it in under five
 * minutes and on in under ten. Nothing on screens 1–5 asks about lists, tone, people, looks or
 * WhatsApp. The draft is made at the first answer; its place and answers are kept on it, so a
 * reload, Back or coming back later opens the same screen. Works from 390px up.
 */
export const OnboardingFlow: React.FC = () => {
  const { draftId = null } = useParams<{ draftId: string }>();
  const navigate = useNavigate();
  const flow = useFlow(draftId);
  const catalogue = useGetTemplateCatalogueQuery();
  const templates = useMemo(() => startTemplates(catalogue.data), [catalogue.data]);
  const screen = draftId ? Math.min(7, Math.max(1, flow.state.screen || 1)) : 1;
  const [direction, setDirection] = useState<"fwd" | "back">("fwd");
  const [previewOpen, setPreviewOpen] = useState(false);
  const heading = useRef<HTMLDivElement>(null);
  const copy = useWorkingCopy(draftId);

  useEffect(() => {
    heading.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    window.scrollTo?.(0, 0);
  }, [screen]);

  useEffect(() => {
    if (flow.gone) navigate(ROUTES.CHATBOT_NEW, { replace: true });
  }, [flow.gone, navigate]);

  const goTo = (next: number) => {
    setDirection(next < screen ? "back" : "fwd");
    void flow.update({ screen: next });
  };
  const home = () => {
    if (flow.chatbotId) navigate(ROUTES.CHATBOT_DETAIL.replace(":botId", flow.chatbotId));
    else navigate(ROUTES.WHATSAPP_BOT);
  };

  // Looked up in the whole catalogue: a setup begun on an earlier template list still opens.
  const template = templateById(catalogue.data, flow.state.template);
  // Scratch picks no template, so the template questions (screen 3) are skipped.
  const scratch = flow.state.group === SCRATCH;
  const rawName = String(copy.values.name ?? "").trim();
  const name = PLACEHOLDER.test(rawName) ? "" : rawName;
  const greeting = String(copy.values.introduction ?? "");
  const initial = (name || "?").charAt(0).toUpperCase();
  const preview = screen >= 3 && Boolean(draftId);

  if (flow.loading || catalogue.isLoading) {
    return (
      <div className="ally-v2 ally-gb ally-flow" aria-busy="true">
        <Frame screen={screen} />
      </div>
    );
  }

  const body = (() => {
    if (screen === 1 || !draftId) {
      return (
        <HelpWithScreen
          templates={templates}
          draftId={draftId}
          initialChoice={scratch ? SCRATCH : (flow.state.template ?? null)}
          onDone={() => setDirection("fwd")}
        />
      );
    }
    if (!template && !scratch) {
      return (
        <HelpWithScreen
          templates={templates}
          draftId={draftId}
          initialChoice={null}
          onDone={() => setDirection("fwd")}
        />
      );
    }
    switch (screen) {
      case 2:
        return (
          <LearnScreen
            flow={flow}
            draftId={draftId}
            onBack={() => goTo(1)}
            onDone={() => goTo(scratch ? 4 : 3)}
          />
        );
      case 3:
        if (!template) return null;
        return (
          <MissingScreen
            flow={flow}
            draftId={draftId}
            template={template}
            onBack={() => goTo(2)}
            onDone={() => {
              void copy.refresh();
              goTo(4);
            }}
          />
        );
      case 4:
        return (
          <NameScreen
            flow={flow}
            copy={copy}
            name={name}
            onBack={() => goTo(scratch ? 2 : 3)}
            onDone={() => goTo(5)}
          />
        );
      case 5:
        return (
          <TryFirstScreen
            flow={flow}
            draftId={draftId}
            name={name}
            greeting={greeting}
            initial={initial}
            onBack={() => goTo(4)}
            onDone={() => goTo(6)}
          />
        );
      case 6:
        return flow.chatbotId ? (
          <KeepSafeScreen
            flow={flow}
            chatbotId={flow.chatbotId}
            copy={copy}
            onBack={() => goTo(5)}
            onDone={() => goTo(7)}
          />
        ) : null;
      default:
        return flow.chatbotId ? (
          <ReadyScreen
            flow={flow}
            draftId={draftId}
            chatbotId={flow.chatbotId}
            name={name}
            onBack={() => goTo(6)}
            onHome={home}
          />
        ) : null;
    }
  })();

  return (
    <div className="ally-v2 ally-gb ally-flow">
      <Frame screen={screen} saved={Boolean(draftId)} />
      <div className={`ally-flow__layout${preview ? " ally-flow__layout--preview" : ""}`}>
        <main className="ally-flow__stage" ref={heading}>
          <div className="ally-flow__col ally-flow__slide" data-direction={direction} key={screen}>
            {body}
          </div>
        </main>
        {preview && (
          <aside
            className={`ally-flow__preview${previewOpen ? " is-open" : ""}`}
            id="flow-preview"
            aria-label={PREVIEW.label}
          >
            <Preview flow={flow} name={name} greeting={greeting} initial={initial} />
          </aside>
        )}
      </div>
      {preview && (
        <Button
          variant={ButtonVariant.PRIMARY}
          type="button"
          className="ally-flow__preview-toggle"
          aria-expanded={previewOpen}
          aria-controls="flow-preview"
          onClick={() => setPreviewOpen(o => !o)}
        >
          {previewOpen ? PREVIEW.hide : PREVIEW.show}
        </Button>
      )}
    </div>
  );
};

/** UX3 Part 2: the preview's words. // COPY: needs approval */
const PREVIEW = {
  label: "Your chat page · live preview",
  show: "Show the preview",
  hide: "Hide the preview",
  knows: "Knows {facts} facts",
  knowsOne: "Knows 1 fact",
  empty: "Your good bot",
} as const;

/**
 * The thin top bar and progress line: the Good Bots wordmark, and that it's saved. The step ("Step 2 of 7") is
 * the screen's own eyebrow, so the bar doesn't repeat it.
 */
const Frame: React.FC<{ screen: number; saved?: boolean }> = ({ screen, saved = false }) => (
  <>
    <header className="ally-flow__top">
      {/* Nothing is saved before the first answer makes the draft. */}
      {saved && <span className="ally-flow__saved">{FLOW_COPY.saved}</span>}
    </header>
    <div
      className="ally-flow__progress"
      role="progressbar"
      aria-label={FLOW_COPY.step.replace("{n}", String(screen))}
      aria-valuemin={1}
      aria-valuemax={7}
      aria-valuenow={screen}
    >
      <i style={{ width: `${(screen / 7) * 100}%` }} />
    </div>
  </>
);

/** From screen 3: the chat page as people will see it, filling in as it learns. */
const Preview: React.FC<{ flow: Flow; name: string; greeting: string; initial: string }> = ({
  flow,
  name,
  greeting,
  initial,
}) => (
  <div data-testid="flow-preview">
    <p className="ally-flow__preview-label">{PREVIEW.label}</p>
    <div className="ally-flow__phone">
      <div className="ally-flow__chat-head">
        <span className="ally-flow__dot" aria-hidden="true">
          {initial}
        </span>
        <strong>{name || PREVIEW.empty}</strong>
      </div>
      <div className="ally-flow__phone-body">
        {greeting && <p className="ally-flow__bubble ally-flow__bubble--bot">{greeting}</p>}
      </div>
      <p className="ally-flow__phone-foot">
        {flow.facts === 1 ? PREVIEW.knowsOne : fill(PREVIEW.knows, { facts: flow.facts })}
      </p>
    </div>
  </div>
);

/**
 * Screen 1: Start from scratch and every template, with search and "Show more". Continue makes the
 * draft (only now), keeps the choice and opens screen 2. A choice made before signing in arrives as
 * `?start=<template id or scratch>`, and `&go=1` carries on without another click.
 */
const HelpWithScreen: React.FC<{
  templates: TemplateCard[];
  draftId: string | null;
  initialChoice: string | null;
  onDone: () => void;
}> = ({ templates, draftId, initialChoice, onDone }) => {
  const C = FLOW_COPY.helpWith;
  const navigate = useNavigate();
  const [create] = useCreateBlankBotDraftMutation();
  const [save] = useSaveOnboardingMutation();
  const [params] = useSearchParams();
  const handed = draftId ? null : params.get("start");
  const handedOk = handed === SCRATCH || templates.some(t => t.id === handed);
  const [chosen, setChosen] = useState<string | null>(initialChoice ?? (handedOk ? handed : null));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const scratch = chosen === SCRATCH;
  const template = templates.find(t => t.id === chosen) ?? null;
  const tiles = useMemo(() => templates.map(tileOf), [templates]);

  const go = async () => {
    if ((!scratch && !template) || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      // The draft is made at the first answer, not on opening the screen.
      const id = draftId ?? (await create().unwrap()).id;
      await save(
        template
          ? { id, group: groupOf(template.id, template.group), template: template.id, screen: 2 }
          : { id, group: SCRATCH, template: null, screen: 2 },
      ).unwrap();
      onDone();
      if (!draftId) navigate(ROUTES.CHATBOT_NEW_SESSION(id), { replace: true });
    } catch (error) {
      setProblem(messageOf(error) ?? FLOW_COPY.failed);
    } finally {
      setBusy(false);
    }
  };

  // Once: a tile picked before signing in carries on, so they land on the next screen.
  const handedOn = useRef(false);
  useEffect(() => {
    if (handedOn.current || draftId || !handedOk || params.get("go") !== "1") return;
    handedOn.current = true;
    forgetStart();
    void go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="ally-flow__screen" data-testid="flow-help-with">
      <p className="ally-flow__eyebrow">{fill(FLOW_COPY.step, { n: 1 })}</p>
      <h1 className="ally-flow__title" tabIndex={-1}>
        {C.title}
      </h1>
      <p className="ally-flow__lede">{C.lede}</p>
      <StartGrid tiles={tiles} chosen={chosen} onChoose={setChosen} />
      {/* The picked template's note sits under the grid, never on the tiles [FP-1022]. */}
      {template && (
        <AboutTemplateButton
          key={template.id}
          name={template.name}
          about={template.about}
          documents={template.documents}
          testId="flow-about"
        />
      )}
      {problem && (
        <p className="ally-error" role="alert">
          {problem}
        </p>
      )}
      <Actions
        primary={busy ? C.starting : FLOW_COPY.continue}
        disabled={!template && !scratch}
        busy={busy}
        onPrimary={() => void go()}
      />
    </section>
  );
};

/**
 * Screen 2: one box for the website, or a document. Reading starts at once and the owner carries
 * on; a site that can't be read is said, and never stops them.
 */
const LearnScreen: React.FC<{
  flow: Flow;
  draftId: string;
  onBack: () => void;
  onDone: () => void;
}> = ({ flow, draftId, onBack, onDone }) => {
  const C = FLOW_COPY.learn;
  const { addAddress, addFiles } = useSources(draftId, flow.chatbotId);
  const [address, setAddress] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  // A failed read never blocks: it's said in its own words (a website, or a file by name), and
  // the main action becomes "Carry on".
  const [failed, setFailed] = useState(false);
  const read = async () => {
    if (failed) return onDone();
    setProblem(null);
    if (address.trim() && !looksLikeAddress(address)) return setProblem(C.notAddress);
    setBusy(true);
    const problems: string[] = [];
    if (address.trim()) {
      try {
        const out = (await addAddress(address)) as { failure?: unknown } | undefined;
        if (out?.failure) problems.push(C.siteFailed);
      } catch {
        problems.push(C.siteFailed);
      }
    }
    if (file) {
      try {
        await addFiles([file]);
      } catch {
        problems.push(fill(C.fileFailed, { name: file.name }));
      }
    }
    flow.refetch();
    setBusy(false);
    if (problems.length) {
      setProblem(problems.join(" "));
      setFailed(true);
    } else onDone();
  };

  return (
    <section className="ally-flow__screen" data-testid="flow-learn">
      <p className="ally-flow__eyebrow">{fill(FLOW_COPY.step, { n: 2 })}</p>
      <h1 className="ally-flow__title" tabIndex={-1}>
        {C.title}
      </h1>
      <p className="ally-flow__lede">{C.lede}</p>
      <ReadingLine what={flow.what} items={flow.items} facts={flow.facts} pages={flow.pages} />
      <label className="ally-field__label" htmlFor="flow-site">
        {C.website}
      </label>
      <Input
        id="flow-site"
        className="ally-input"
        inputMode="url"
        autoComplete="url"
        value={address}
        placeholder={C.websitePlaceholder}
        onChange={e => setAddress(e.target.value)}
      />
      <p className="ally-flow__or">{C.or}</p>
      <div className="ally-flow__drop">
        <Button
          variant={ButtonVariant.SECONDARY}
          type="button"
          onClick={() => picker.current?.click()}
        >
          {C.document}
        </Button>
        <p className="ally-small">
          {file ? fill(C.added, { name: file.name }) : fill(C.documentHint, { mb: SOURCE_MAX_MB })}
        </p>
        <Input
          ref={picker}
          type="file"
          className="ally-sr-only"
          accept={SOURCE_ACCEPT}
          aria-label={C.document}
          data-testid="flow-file"
          onChange={e => {
            const picked = e.target.files?.[0] ?? null;
            e.target.value = "";
            if (!picked) return;
            const wrong = fileProblem(picked);
            if (wrong) return setProblem(wrong);
            setProblem(null);
            setFile(picked);
          }}
        />
      </div>
      {problem && (
        <p className="ally-error" role="alert">
          {problem}
        </p>
      )}
      <Actions
        onBack={onBack}
        skip={C.none}
        onSkip={onDone}
        primary={busy ? FLOW_COPY.missing.settingUp : failed ? C.carryOn : C.read}
        disabled={!failed && !address.trim() && !file}
        busy={busy}
        onPrimary={() => void read()}
      />
    </section>
  );
};

/** Screen 4: its name, pre-filled from what it read; a logo if they have one. */
const NameScreen: React.FC<{
  flow: Flow;
  copy: ReturnType<typeof useWorkingCopy>;
  name: string;
  onBack: () => void;
  onDone: () => void;
}> = ({ flow, copy, name, onBack, onDone }) => {
  const C = FLOW_COPY.name;
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const editor = useBrandEditor(flow.chatbotId, FLOW_COPY.failed);
  const logo = editor.imageFor("logo");
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!value && name) setValue(name);
  }, [name]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = async () => {
    setBusy(true);
    try {
      if (value.trim() && value.trim() !== name) await copy.commit("name", value.trim());
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ally-flow__screen" data-testid="flow-name">
      <ReadingLine what={flow.what} items={flow.items} facts={flow.facts} pages={flow.pages} />
      <p className="ally-flow__eyebrow">{fill(FLOW_COPY.step, { n: 4 })}</p>
      <h1 className="ally-flow__title" tabIndex={-1}>
        {C.title}
      </h1>
      <p className="ally-flow__lede">{C.lede}</p>
      <label className="ally-field__label" htmlFor="flow-name">
        {C.label}
      </label>
      <Input
        id="flow-name"
        className="ally-input"
        value={value}
        maxLength={80}
        onChange={e => setValue(e.target.value)}
      />
      <div className="ally-flow__logo">
        {logo ? (
          <img className="ally-flow__logo-img" src={logo.urls[256]} alt="" />
        ) : (
          <span className="ally-flow__dot ally-flow__dot--big" aria-hidden="true">
            {(value || "?").charAt(0).toUpperCase()}
          </span>
        )}
        <Button
          variant={ButtonVariant.SECONDARY}
          size="sm"
          type="button"
          disabled={Boolean(editor.uploading.logo)}
          onClick={() => picker.current?.click()}
        >
          {editor.uploading.logo ? C.uploading : C.logo}
        </Button>
        <span className="ally-small">{editor.errors?.logo ?? C.logoHint}</span>
        <Input
          ref={picker}
          type="file"
          className="ally-sr-only"
          accept="image/png,image/jpeg,image/webp"
          aria-label={C.logo}
          onChange={e => {
            const picked = e.target.files?.[0];
            e.target.value = "";
            if (picked) void editor.upload("logo", picked);
          }}
        />
      </div>
      <Actions
        onBack={onBack}
        primary={FLOW_COPY.continue}
        disabled={!value.trim()}
        busy={busy}
        onPrimary={() => void done()}
      />
    </section>
  );
};

import React, { useEffect, useState } from "react";

import {
  ColorField,
  InlineMessage,
  ImagePicker,
  Input,
  PrimaryAction,
  Question,
  Swatch,
  TabStrip,
  Textarea,
  useEnterToSubmit,
  useToast,
} from "@ally-ui-mono/design-system";
import { PhonePreview } from "@components/good-bots";

import { BrandPreview } from "./BrandPreview";
import { COPY, MAKE_LOOK_COPY } from "./copy";
import { colourSwatches } from "../../utils/colourPicks";
import { AvoidTopics } from "../AssistantHome/AvoidTopics";

import type { BotDraftView, PatchOp } from "./types";
import type { BrandEditor } from "../../hooks/brand/useBrandEditor";

/** The last part of a URL's path: "https://site/img/logo.png" → "logo.png". */
const fileOf = (url: string | null | undefined) => {
  try {
    return url ? (new URL(url).pathname.split("/").pop() ?? "") : "";
  } catch {
    return "";
  }
};

/**
 * Logo and colour on "Make it yours" (copy §16): the brand editor's state drawn as the
 * screenshot's controls. Uploads and saves are the editor's.
 */
const BrandControls: React.FC<{ view: BotDraftView; editor: BrandEditor }> = ({ view, editor }) => {
  const toast = useToast();
  const { changed, undo, dismissChanged } = editor;
  useEffect(() => {
    if (!changed) return;
    toast(COPY.look.changed, "success", { label: COPY.look.undo, onAction: undo });
    dismissChanged();
  }, [changed, toast, undo, dismissChanged]);
  const brand = editor.brand;
  if (!brand) return null;
  const logo = editor.imageFor("logo");
  const siteLogo = fileOf(view.crawl.brand?.logoUrl);
  const logoNote = !logo
    ? COPY.make.logoInitials
    : siteLogo && logo.fileName === siteLogo
      ? COPY.make.logoFromSite
      : logo.fileName || COPY.make.logoFromSite;
  const swatches = colourSwatches(view.crawl.brand?.accentColour ?? brand.accent);
  const accent = brand.accent ?? swatches[0];
  return (
    <>
      <div className="ally-field">
        <ImagePicker
          title={COPY.make.images}
          hint={logoNote}
          buttonLabel={COPY.make.upload}
          removeLabel={COPY.make.remove}
          src={logo?.urls[256]}
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          disabled={editor.uploading.logo}
          onFile={file => void editor.upload("logo", file)}
          onRemove={() => editor.remove("logo")}
        />
        {editor.errors.logo && <InlineMessage tone="danger">{editor.errors.logo}</InlineMessage>}
        <span className="ally-field__hint ds-type-body-compact">{MAKE_LOOK_COPY.imageHint}</span>
      </div>
      <div className="ally-field">
        <span className="ally-field__label ds-type-label">
          {COPY.make.colour}{" "}
          <span className="ally-field__hint ds-type-body-compact">· {COPY.make.colourHint}</span>
        </span>
        <div className="ally-swatches" role="group" aria-label={COPY.make.colour}>
          {swatches.map(hex => (
            <Swatch
              key={hex}
              color={hex}
              aria-label={hex}
              selected={accent.toLowerCase() === hex.toLowerCase()}
              onClick={() => editor.change({ accent: hex.toUpperCase() })}
            />
          ))}
          <ColorField
            aria-label={COPY.make.colour}
            value={accent}
            onValueChange={hex => editor.change({ accent: hex.toUpperCase() })}
          />
        </div>
      </div>
    </>
  );
};

/** The phone on "Make it yours": the chat as visitors will open it, with the current settings. */
const MakePreview: React.FC<{
  view: BotDraftView;
  editor: BrandEditor;
  name: string;
  opening: string;
}> = ({ view, editor, name, opening }) =>
  editor.brand ? (
    <PhonePreview label={COPY.make.title}>
      <BrandPreview
        name={name}
        brand={editor.brand}
        logoSrc={editor.imageFor("logo")?.urls[256] ?? null}
        coverSrc={null}
        screen="chat"
        introduction={opening}
        suggestedQuestions={view.draft.suggestedQuestions.slice(0, 3)}
        statusLine={COPY.make.previewStatus}
      />
    </PhonePreview>
  ) : null;

/** The deck's three tones (copy §16) and the draft's tone values they set. */
export const TONES = [
  { id: "warm", label: COPY.make.tones.warm, value: "warm" },
  { id: "balanced", label: COPY.make.tones.balanced, value: "professional" },
  { id: "formal", label: COPY.make.tones.formal, value: "formal" },
] as const;
export type ToneId = (typeof TONES)[number]["id"];

export const toneOf = (value: string): ToneId =>
  TONES.find(t => t.value === value)?.id ?? (value === "friendly" ? "warm" : "balanced");

/**
 * "Make it yours" (chunk 20d §2): the built assistant's name, tone and opening line, each saved as
 * a draft patch as the owner leaves the field. Presentation over `useOnboardingSession.edit`.
 */
export const MakeItYoursScreen: React.FC<{
  view: BotDraftView;
  onPatch: (target: "draft", ops: PatchOp[]) => Promise<boolean>;
  onContinue: () => void;
  /** The page's look (logo, colour) and the live phone preview. */
  editor?: BrandEditor;
}> = ({ view, onPatch, onContinue, editor }) => {
  const draft = view.draft;
  const [name, setName] = useState(draft.assistantName);
  const [opening, setOpening] = useState(draft.introduction);
  const [tone, setTone] = useState<ToneId>(toneOf(draft.tone));
  useEnterToSubmit(onContinue);

  const save = (path: string, value: string, current: string) => {
    const next = value.trim();
    if (next && next !== current) void onPatch("draft", [{ op: "replace", path, value: next }]);
  };

  return (
    <div className="ally-make">
      <div className="ally-make__controls">
        <Question title={COPY.make.title} subtitle={COPY.make.subtitle} />
        <div className="ally-field">
          <label htmlFor="make-name">{COPY.make.name}</label>
          <Input
            id="make-name"
            value={name}
            maxLength={60}
            onChange={event => setName(event.target.value)}
            onBlur={() => save("/assistantName", name, draft.assistantName)}
          />
        </div>
        {editor && <BrandControls view={view} editor={editor} />}
        <div className="ally-field">
          <span className="ally-field__label ds-type-label" id="make-tone">
            {COPY.make.tone}
          </span>
          <TabStrip
            variant="pill"
            size="sm"
            label={COPY.make.tone}
            value={tone}
            items={TONES.map(t => ({ value: t.id, label: t.label }))}
            onValueChange={id => {
              setTone(id as typeof tone);
              const value = TONES.find(t => t.id === id)!.value;
              if (value !== draft.tone)
                void onPatch("draft", [{ op: "replace", path: "/tone", value }]);
            }}
          />
        </div>
        <div className="ally-field">
          <label htmlFor="make-opening">{COPY.make.opening}</label>
          <Textarea
            id="make-opening"
            value={opening}
            maxLength={600}
            onChange={event => setOpening(event.target.value)}
            onBlur={() => save("/introduction", opening, draft.introduction)}
          />
        </div>
        <AvoidTopics botId={view.chatbotId ?? null} />
        <PrimaryAction enterHint={COPY.frame.enterHint} onClick={onContinue}>
          {COPY.make.checkup}
        </PrimaryAction>
      </div>
      {editor && (
        <div className="ally-make__preview">
          <MakePreview view={view} editor={editor} name={name} opening={opening} />
        </div>
      )}
    </div>
  );
};

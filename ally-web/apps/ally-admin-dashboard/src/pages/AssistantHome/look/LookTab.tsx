import React, { useId, useState } from "react";

import { Button, ImagePicker, RowButton, Swatch, Tabs } from "@ally-ui-mono/design-system";
import {
  useGetBotImagesQuery,
  useGetBotPageQuery,
  useGetMediaLibraryQuery,
  useUploadBotImageMutation,
} from "@api";

import { SWATCHES, WHITE } from "./brandColours";
import { LookPreview, type PreviewDevice, type PreviewScreen } from "./LookPreview";
import { StartCardsEditor, previewStartCards } from "./StartCardsEditor";
import { useLookEditor } from "./useLookEditor";
import { useWelcomeMediaItems } from "./useWelcomeMediaItems";
import { PRESETS } from "../../../botPage/look/presets";
import { textOnColour } from "../../../botPage/look/style";
import { COPY } from "../../Onboarding/copy";
import { HOME, fill } from "../copy";
import { CP1_COPY } from "../copy/cp1";
import { START_CARDS_COPY } from "../copy/startCards";
import { Group, LinesField, TextField } from "../fields";
import { useGetCrisisNumbersQuery } from "../safety/crisisNumbersApi";
import { useHomeField, type HomeField } from "../useHomeField";

import "./look.css";

import type { BotImageKind, PageLook } from "../../../types/botPage";
import type { SectionProps } from "../sections/props";

const C = CP1_COPY;

const MAX_WELCOME = 140;
const MAX_BUBBLE = 24;

const SLOT_KIND: Record<"logo" | "coverImage" | "avatar", BotImageKind> = {
  logo: "logo",
  coverImage: "cover",
  avatar: "avatar",
};

/** A short either-or choice (a segmented control): the tabs carry no panels. */
const Choose = <T extends string>({
  label,
  options,
  value,
  disabled = false,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  disabled?: boolean;
  onChange: (next: T) => void;
}) => (
  <Tabs
    variant="segmented"
    label={label}
    items={options.map(o => ({ value: o.id, label: o.label, content: null, disabled }))}
    value={value}
    onValueChange={next => onChange(next as T)}
  />
);

/** A text box held on screen until it loses focus, as the home's `TextField` expects. */
const useLocalField = (
  saved: string,
  commit: (value: string) => string | null,
): HomeField<string> => {
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return {
    value: value ?? saved,
    set: next => setValue(next),
    flush: () => {
      if (value === null) return;
      const problem = commit(value);
      setError(problem);
      if (!problem) setValue(null);
    },
    saving: false,
    error,
    notice: null,
  };
};

/**
 * CP1: Share → Chat page → Look. Pick a preset, then adjust a few controls, with a live preview
 * beside it (phone or computer; on a phone, a Preview button). Before the assistant has gone live
 * each change saves as you go; after, the look waits for Publish changes in the header. The
 * assistant's name and suggested questions are its own fields, saved as on Personality.
 */
export const LookTab: React.FC<SectionProps> = ({ bot, home, canEdit }) => {
  const id = useId();
  const editor = useLookEditor(bot.id, HOME.saving.failed);
  const { data: page } = useGetBotPageQuery(bot.id);
  // FX17 B5 (T17-4): the support box shows the server's numbers, the crisis reply's own.
  const { data: crisisNumbers } = useGetCrisisNumbersQuery(bot.id);
  const { data: imageList } = useGetBotImagesQuery(bot.id);
  const [upload] = useUploadBotImageMutation();
  const media = useWelcomeMediaItems(bot.id);
  const { data: library } = useGetMediaLibraryQuery(bot.id);
  const files = library?.items ?? [];
  const name = useHomeField(bot.id, "assistantName", home.fields.assistantName, HOME.saving.failed);
  const questions = useHomeField(
    bot.id,
    "suggestedQuestions",
    home.fields.suggestedQuestions,
    HOME.saving.failed,
  );

  const [screen, setScreen] = useState<PreviewScreen>("start");
  const [device, setDevice] = useState<PreviewDevice>("phone");
  const [sheet, setSheet] = useState(false);
  const [picker, setPicker] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [slotError, setSlotError] = useState<Record<string, string | null>>({});
  // "Back to the preset" keeps what it replaced, for its Undo.
  const [backFrom, setBackFrom] = useState<PageLook | null>(null);

  const look = editor.look;
  const set = (patch: Partial<PageLook>) => {
    setBackFrom(null);
    editor.change(patch);
  };
  const accentNow = look ? (look.accent ?? PRESETS[look.preset].accent) : "";

  const welcome = useLocalField(look?.welcome ?? "", value => {
    if (value.trim() !== look?.welcome) set({ welcome: value.trim().slice(0, MAX_WELCOME) });
    return null;
  });
  const bubble = useLocalField(look?.bubbleLabel ?? "", value => {
    if (!value.trim()) return C.bubbleEmpty;
    if (value.trim() !== look?.bubbleLabel) set({ bubbleLabel: value.trim().slice(0, MAX_BUBBLE) });
    return null;
  });
  const exact = useLocalField(accentNow, value => {
    const raw = value.trim();
    const hex = (raw.startsWith("#") ? raw : `#${raw}`).toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(hex)) return C.colour.invalid;
    if (hex !== accentNow) set({ accent: hex });
    return null;
  });

  if (!look) return null;
  const disabled = !canEdit;
  const preset = PRESETS[look.preset];
  const presetName = C.presets.names[look.preset].name;
  const onAccent = textOnColour(accentNow);
  const src = (imageId: string | null) => {
    const row = imageId ? imageList?.find(i => i.id === imageId) : undefined;
    return row?.urls[768] ?? null;
  };
  const chosenMedia = media.find(m => m.id === look.welcomeMediaId) ?? null;

  const onFile = async (slot: "logo" | "coverImage" | "avatar", file: File) => {
    setUploading(slot);
    setSlotError(e => ({ ...e, [slot]: null }));
    try {
      const image = await upload({ id: bot.id, kind: SLOT_KIND[slot], file }).unwrap();
      if (slot === "coverImage" && image.width < 1200) {
        setSlotError(e => ({ ...e, [slot]: C.coverTooSmall }));
        return;
      }
      set({ [slot]: image.id } as Partial<PageLook>);
    } catch (err) {
      const message = (err as { data?: { message?: unknown } })?.data?.message;
      setSlotError(e => ({
        ...e,
        [slot]: typeof message === "string" ? message : HOME.saving.failed,
      }));
    } finally {
      setUploading(null);
    }
  };

  const preview = (
    <LookPreview
      look={{ ...look, welcome: welcome.value, bubbleLabel: bubble.value || look.bubbleLabel }}
      name={page?.settings.branding.title || bot.name}
      assistantName={name.value}
      questions={questions.value}
      logoSrc={src(look.logo)}
      coverSrc={src(look.coverImage)}
      avatarSrc={src(look.avatar)}
      welcomeMedia={chosenMedia}
      startCards={previewStartCards(look.startCards, page?.startCardOptions ?? [], files)}
      startPerson={look.startCards?.person !== false}
      helpline={Boolean(page?.helplineCrisis)}
      supportNumbers={crisisNumbers?.line ?? null}
      access={page?.access ?? "invite"}
      screen={screen}
      device={sheet ? "phone" : device}
      label={C.preview.label}
    />
  );
  const previewControls = (withDevice: boolean) => (
    <div className="cp1-pv__controls">
      <Choose
        label={C.preview.label}
        options={[
          { id: "start" as const, label: C.preview.start },
          { id: "chat" as const, label: C.preview.chat },
          { id: "bubble" as const, label: C.preview.bubble },
        ]}
        value={screen}
        onChange={setScreen}
      />
      {withDevice && (
        <Choose
          label={C.preview.label}
          options={[
            { id: "phone" as const, label: C.preview.phone },
            { id: "desktop" as const, label: C.preview.desktop },
          ]}
          value={device}
          onChange={setDevice}
        />
      )}
    </div>
  );

  const slot = (
    key: "logo" | "coverImage" | "avatar",
    title: string,
    labels: { add: string; change: string; remove: string },
  ) => (
    <div className="cp1-slot">
      <ImagePicker
        title={title}
        src={src(look[key]) ?? undefined}
        buttonLabel={src(look[key]) ? labels.change : labels.add}
        removeLabel={labels.remove}
        accept="image/png,image/jpeg,image/webp"
        disabled={disabled || uploading === key}
        data-testid={`slot-input-${key}`}
        onFile={file => void onFile(key, file)}
        onRemove={() => set({ [key]: null } as Partial<PageLook>)}
      />
      {slotError[key] && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {slotError[key]}
        </p>
      )}
    </div>
  );

  const pickShade = (hex: string) => {
    exact.set(hex);
    set({ accent: hex });
  };

  return (
    <div className="ally-v2 ally-gb cp1-look" data-look="good-bots" data-testid="look-tab">
      <div className="cp1-look__controls">
        <h2 className="ally-heading cp1-look__title">{C.title}</h2>
        <p className="ds-type-body-compact text-ds-muted">{C.lede}</p>
        {editor.error && (
          <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
            {editor.error}
          </p>
        )}

        <Group title={C.logo.title} hint={C.logo.hint} testId="look-logo">
          {slot("logo", C.logo.title, C.logo)}
        </Group>

        <Group title={C.colour.title} hint={C.colour.hint} testId="look-colour">
          <div className="cp1-swatches" role="group" aria-label={C.colour.title}>
            {[preset.accent, ...SWATCHES.filter(hex => hex !== preset.accent)].map((hex, i) => (
              <Swatch
                key={hex}
                color={hex}
                selected={accentNow.toUpperCase() === hex.toUpperCase()}
                aria-label={i === 0 ? fill(C.colour.presetColour, { preset: presetName }) : hex}
                disabled={disabled}
                onClick={() => set({ accent: hex })}
              />
            ))}
          </div>
          {onAccent && (
            <p className="ds-type-body-compact text-ds-muted cp1-ok">
              {onAccent === WHITE ? C.colour.readsWith.white : C.colour.readsWith.ink}
            </p>
          )}
          <details className="cp1-exact" open={Boolean(editor.refusal || exact.error) || undefined}>
            <summary>{C.colour.exact}</summary>
            <div className="cp1-row cp1-row--top">
              <div className="cp1-exact__field">
                <TextField
                  label={C.colour.exactLabel}
                  hint={C.colour.exactHint}
                  field={exact}
                  disabled={disabled}
                  maxLength={7}
                />
              </div>
              <Button variant="secondary" type="button" disabled={disabled} onClick={exact.flush}>
                {C.colour.use}
              </Button>
            </div>
            {editor.refusal && (
              <div className="cp1-refused" role="alert" data-testid="colour-refused">
                <p>{C.colour.refused}</p>
                <div className="cp1-row">
                  {editor.refusal.darker && (
                    <Button
                      variant="secondary"
                      type="button"
                      onClick={() => pickShade(editor.refusal!.darker!)}
                    >
                      <span
                        className="cp1-dot"
                        style={{ "--dot": editor.refusal.darker } as React.CSSProperties}
                        aria-hidden="true"
                      />
                      {C.colour.useDarker}
                    </Button>
                  )}
                  {editor.refusal.lighter && (
                    <Button
                      variant="secondary"
                      type="button"
                      onClick={() => pickShade(editor.refusal!.lighter!)}
                    >
                      <span
                        className="cp1-dot"
                        style={{ "--dot": editor.refusal.lighter } as React.CSSProperties}
                        aria-hidden="true"
                      />
                      {C.colour.useLighter}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </details>
        </Group>

        <Group title={C.cover.title} hint={C.cover.hint} testId="look-cover">
          {slot("coverImage", C.cover.title, C.cover)}
          {look.coverImage && (
            <p className="ds-type-body-compact text-ds-muted">{C.cover.cropNote}</p>
          )}
        </Group>

        <Group title={C.assistant.title} hint={C.assistant.hint} testId="look-assistant">
          <div className="cp1-row cp1-row--top">
            {slot("avatar", C.assistant.photo, C.assistant)}
            <div className="cp1-grow">
              {!look.avatar && (
                <p className="ds-type-body-compact text-ds-muted">{C.assistant.noPhoto}</p>
              )}
              <TextField label={C.assistant.name} field={name} disabled={disabled} maxLength={60} />
            </div>
          </div>
        </Group>

        <Group title={C.welcome.title} hint={C.welcome.hint} testId="look-welcome">
          <TextField
            label={C.welcome.label}
            hint={`${welcome.value.length} / ${MAX_WELCOME}`}
            field={welcome}
            disabled={disabled}
            maxLength={MAX_WELCOME}
          />
          <h3 className="ally-heading cp1-sub ds-type-label">{C.welcome.media}</h3>
          <p className="ds-type-body-compact text-ds-muted">{C.welcome.mediaHint}</p>
          <div className="cp1-row" data-testid={chosenMedia ? "welcome-media-chosen" : undefined}>
            {chosenMedia && (
              <span className="cp1-grow">
                <strong>{chosenMedia.title}</strong>
              </span>
            )}
            <Button
              variant="secondary"
              type="button"
              disabled={disabled}
              onClick={() => setPicker(true)}
            >
              {C.welcome.choose}
            </Button>
            {chosenMedia && (
              <Button
                variant="ghost"
                type="button"
                disabled={disabled}
                onClick={() => set({ welcomeMediaId: null })}
              >
                {C.welcome.remove}
              </Button>
            )}
          </div>
          {look.welcomeMediaId && !chosenMedia && (
            <p className="ds-type-body-compact text-ds-muted">{C.mediaGone}</p>
          )}
        </Group>

        <Group title={C.questions.title} hint={C.questions.hint} testId="look-questions">
          <LinesField
            label={C.questions.title}
            addLabel={C.questions.add}
            removeLabel={C.questions.remove}
            field={questions}
            max={4}
            maxLength={120}
            disabled={disabled}
          />
        </Group>

        <Group
          title={START_CARDS_COPY.title}
          hint={START_CARDS_COPY.hint}
          testId="look-start-cards"
        >
          <StartCardsEditor
            value={look.startCards}
            options={page?.startCardOptions ?? []}
            files={files}
            disabled={disabled}
            onChange={startCards => set({ startCards })}
          />
        </Group>

        <Group title={C.theme.title} hint={C.theme.hint} testId="look-theme">
          <Choose
            label={C.theme.title}
            options={[
              { id: "light" as const, label: C.theme.light },
              { id: "dark" as const, label: C.theme.dark },
              { id: "auto" as const, label: C.theme.auto },
            ]}
            value={look.theme}
            onChange={theme => !disabled && set({ theme })}
          />
        </Group>

        <Group title={C.bubble.title} hint={C.bubble.hint} testId="look-bubble">
          <span className="ally-field__label ds-type-label">{C.bubble.colour}</span>
          <Choose
            label={C.bubble.colour}
            options={[
              { id: "brand" as const, label: C.bubble.sameColour },
              { id: "ink" as const, label: C.bubble.ink },
            ]}
            value={look.bubbleColour}
            onChange={bubbleColour => !disabled && set({ bubbleColour })}
          />
          <span className="ally-field__label ds-type-label">{C.bubble.position}</span>
          <Choose
            label={C.bubble.position}
            options={[
              { id: "left" as const, label: C.bubble.left },
              { id: "right" as const, label: C.bubble.right },
            ]}
            value={look.bubblePosition}
            onChange={bubblePosition => !disabled && set({ bubblePosition })}
          />
          <div className="cp1-bubble-field">
            <TextField
              label={C.bubble.greeting}
              hint={C.bubble.greetingHint}
              field={bubble}
              disabled={disabled}
              maxLength={MAX_BUBBLE}
            />
          </div>
        </Group>

        {canEdit && (
          <div className="cp1-back">
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                const before = look;
                editor.backToPreset();
                exact.set(PRESETS[look.preset].accent);
                setBackFrom(before);
              }}
              data-testid="back-to-preset"
            >
              {C.back.button}
            </Button>
            <p className="ds-type-body-compact text-ds-muted">
              {fill(C.back.hint, { preset: presetName })}
            </p>
            {backFrom && (
              <p className="ds-type-body-compact text-ds-muted cp1-ok cp1-row" role="status">
                {fill(C.back.done, { preset: presetName }).replace(/\s*Undo$/, "")}
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    const { accent: a, font, theme, bubbleColour } = backFrom;
                    editor.change({ accent: a, font, theme, bubbleColour });
                    setBackFrom(null);
                  }}
                >
                  {COPY.look.undo}
                </Button>
              </p>
            )}
          </div>
        )}
      </div>

      <aside className="cp1-pv" aria-label={C.preview.label}>
        {previewControls(true)}
        <div className="cp1-pv__stage">{preview}</div>
        {editor.staged && (
          <p className="ds-type-body-compact text-ds-muted cp1-pv__note">{C.preview.draftNote}</p>
        )}
      </aside>

      <div className="cp1-mobile-preview">
        <Button variant="primary" fullWidth type="button" onClick={() => setSheet(true)}>
          {C.preview.open}
        </Button>
      </div>
      {sheet && (
        <div className="cp1-sheet" role="dialog" aria-modal="true" aria-label={C.preview.label}>
          <div className="cp1-sheet__head">
            {previewControls(false)}
            <Button variant="secondary" type="button" onClick={() => setSheet(false)}>
              {C.preview.close}
            </Button>
          </div>
          <div className="cp1-sheet__body">{preview}</div>
        </div>
      )}

      {picker && (
        <div className="cp1-modal" role="dialog" aria-modal="true" aria-labelledby={`${id}-pick`}>
          <div className="cp1-modal__card">
            <h2 id={`${id}-pick`} className="ally-heading">
              {C.welcome.pickTitle}
            </h2>
            <p className="ds-type-body-compact text-ds-muted">{C.welcome.pickHint}</p>
            {media.length ? (
              <div className="cp1-pick" role="group" aria-label={C.welcome.pickTitle}>
                {media.map(m => (
                  <RowButton
                    key={m.id}
                    onClick={() => {
                      set({ welcomeMediaId: m.id });
                      setPicker(false);
                    }}
                  >
                    {m.title}
                  </RowButton>
                ))}
              </div>
            ) : (
              <p className="ds-type-body text-ds-ink-2">{C.welcome.none}</p>
            )}
            <div className="cp1-row">
              <Button variant="secondary" type="button" onClick={() => setPicker(false)}>
                {C.welcome.cancel}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

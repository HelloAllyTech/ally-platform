import React, { useEffect, useId, useState } from "react";

import {
  useGetBotImagesQuery,
  useGetBotPageQuery,
  useGetMediaLibraryQuery,
  useUploadBotImageMutation,
} from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";
import { ChoiceRows, ImageSlot, PresetPicker, Segmented, SwatchPicker } from "@components/v2";

import { LookPreview, type PreviewDevice, type PreviewScreen } from "./LookPreview";
import { StartCardsEditor, previewStartCards } from "./StartCardsEditor";
import { useLookEditor } from "./useLookEditor";
import { useWelcomeMediaItems } from "./useWelcomeMediaItems";
import { loadFont } from "../../../botPage/look/fonts";
import { FONTS, FONT_IDS, PRESETS, PRESET_IDS } from "../../../botPage/look/presets";
import { textOnColour } from "../../../botPage/look/style";
import { COPY } from "../../Onboarding/copy";
import { HOME, fill } from "../copy";
import { CP1_COPY } from "../copy/cp1";
import { START_CARDS_COPY } from "../copy/startCards";
import { Group, LinesField, TextField } from "../fields";
import { useHomeField, type HomeField } from "../useHomeField";

import "./look.css";

import type { BotImageKind, PageFont, PagePreset, PageLook } from "../../../types/botPage";
import type { SectionProps } from "../sections/props";

const C = CP1_COPY;

/** Each preset's "Suggested for" templates (decided 7 Dec; template names, as the gallery shows them). */
const SUGGESTED_FOR: Record<PagePreset, string> = {
  calm: "Helpline front door, Wellbeing pulse",
  warm: "Community information",
  clinic: "Clinic front desk",
  bold: "Coworking, coaching, events",
  minimal: "A blank good bot",
};

/** The other swatches beside the preset's own colour. */
const SWATCHES = ["#B4441F", "#1F5FAF", "#5B2BD1", "#7A2E5B", "#17171C"];
const MAX_WELCOME = 140;
const MAX_BUBBLE = 24;

const SLOT_KIND: Record<"logo" | "coverImage" | "avatar", BotImageKind> = {
  logo: "logo",
  coverImage: "cover",
  avatar: "avatar",
};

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

  // The font samples draw in their own fonts.
  useEffect(() => {
    for (const f of FONT_IDS) loadFont(f);
  }, []);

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
      access={page?.access ?? "invite"}
      screen={screen}
      device={sheet ? "phone" : device}
      label={C.preview.label}
    />
  );
  const previewControls = (withDevice: boolean) => (
    <div className="cp1-pv__controls">
      <Segmented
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
        <Segmented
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
    labels: { add: string; change: string; remove: string },
    height: number,
  ) => (
    <ImageSlot
      name={key}
      labels={{ empty: labels.add, replace: labels.change, remove: labels.remove }}
      src={src(look[key])}
      accept="image/png,image/jpeg,image/webp"
      height={height}
      disabled={disabled || uploading === key}
      progress={uploading === key ? 60 : null}
      error={slotError[key]}
      onFile={file => void onFile(key, file)}
      onRemove={() => set({ [key]: null } as Partial<PageLook>)}
    />
  );

  const pickShade = (hex: string) => {
    exact.set(hex);
    set({ accent: hex });
  };

  return (
    <div className="ally-v2 ally-gb cp1-look" data-testid="look-tab">
      <div className="cp1-look__controls">
        <h2 className="ally-heading cp1-look__title">{C.title}</h2>
        <p className="ally-small">{C.lede}</p>
        {editor.error && (
          <p className="ally-error" role="alert">
            {editor.error}
          </p>
        )}

        <Group title={C.presets.title} hint={C.presets.hint} testId="look-presets">
          <PresetPicker
            value={look.preset}
            pickedLabel={C.presets.picked}
            disabled={disabled}
            onChange={p => set({ preset: p as PagePreset })}
            presets={PRESET_IDS.map(p => ({
              id: p,
              name: C.presets.names[p].name,
              desc: C.presets.names[p].desc,
              suggestedFor: fill(C.presets.defaultFor, { template: SUGGESTED_FOR[p] }),
              headFont: FONTS[PRESETS[p].font].head,
              headWeight: PRESETS[p].headWeight,
              lightBg: PRESETS[p].light.bg,
              darkBg: PRESETS[p].dark.bg,
              accent: PRESETS[p].accent,
              lightInk: PRESETS[p].light.ink,
              darkInk: PRESETS[p].dark.ink,
            }))}
          />
        </Group>

        <Group title={C.logo.title} hint={C.logo.hint} testId="look-logo">
          <div className="cp1-row">
            <div style={{ width: 96, flex: "none" }}>{slot("logo", C.logo, 96)}</div>
          </div>
        </Group>

        <Group title={C.colour.title} hint={C.colour.hint} testId="look-colour">
          <SwatchPicker
            label={C.colour.title}
            value={accentNow}
            disabled={disabled}
            onChange={hex => set({ accent: hex })}
            swatches={[preset.accent, ...SWATCHES.filter(s => s !== preset.accent)].map(
              (hex, i) => ({
                hex,
                name: i === 0 ? fill(C.colour.presetColour, { preset: presetName }) : hex,
              }),
            )}
          />
          {onAccent && (
            <p className="ally-small cp1-ok">
              {onAccent === "#FFFFFF" ? C.colour.readsWith.white : C.colour.readsWith.ink}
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
              <Button
                variant={ButtonVariant.TERTIARY}
                type="button"
                disabled={disabled}
                onClick={exact.flush}
              >
                {C.colour.use}
              </Button>
            </div>
            {editor.refusal && (
              <div className="cp1-refused" role="alert" data-testid="colour-refused">
                <p>{C.colour.refused}</p>
                <div className="cp1-row">
                  {editor.refusal.darker && (
                    <Button
                      variant={ButtonVariant.TERTIARY}
                      type="button"
                      onClick={() => pickShade(editor.refusal!.darker!)}
                    >
                      <span
                        className="cp1-dot"
                        style={{ background: editor.refusal.darker }}
                        aria-hidden="true"
                      />
                      {C.colour.useDarker}
                    </Button>
                  )}
                  {editor.refusal.lighter && (
                    <Button
                      variant={ButtonVariant.TERTIARY}
                      type="button"
                      onClick={() => pickShade(editor.refusal!.lighter!)}
                    >
                      <span
                        className="cp1-dot"
                        style={{ background: editor.refusal.lighter }}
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
          {slot("coverImage", C.cover, 120)}
          {look.coverImage && <p className="ally-small">{C.cover.cropNote}</p>}
        </Group>

        <Group title={C.assistant.title} hint={C.assistant.hint} testId="look-assistant">
          <div className="cp1-row cp1-row--top">
            <div style={{ width: 96, flex: "none" }}>{slot("avatar", C.assistant, 96)}</div>
            <div className="cp1-grow">
              {!look.avatar && <p className="ally-small">{C.assistant.noPhoto}</p>}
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
          <h3 className="ally-heading cp1-sub">{C.welcome.media}</h3>
          <p className="ally-small">{C.welcome.mediaHint}</p>
          <div className="cp1-row" data-testid={chosenMedia ? "welcome-media-chosen" : undefined}>
            {chosenMedia && (
              <span className="cp1-grow">
                <strong>{chosenMedia.title}</strong>
              </span>
            )}
            <Button
              variant={ButtonVariant.TERTIARY}
              type="button"
              disabled={disabled}
              onClick={() => setPicker(true)}
            >
              {C.welcome.choose}
            </Button>
            {chosenMedia && (
              <Button
                variant={ButtonVariant.TEXT}
                type="button"
                disabled={disabled}
                onClick={() => set({ welcomeMediaId: null })}
              >
                {C.welcome.remove}
              </Button>
            )}
          </div>
          {look.welcomeMediaId && !chosenMedia && <p className="ally-small">{C.mediaGone}</p>}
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

        <Group title={C.font.title} hint={C.font.hint} testId="look-font">
          <ChoiceRows
            label={C.font.title}
            radio
            value={look.font ?? preset.font}
            disabled={disabled}
            onChange={f => set({ font: f === preset.font ? null : (f as PageFont) })}
            rows={FONT_IDS.map(f => ({
              id: f,
              name: C.fonts[f],
              sample: C.font.sample,
              sampleFont: FONTS[f].head,
              note: f === preset.font ? fill(C.font.presetFont, { preset: presetName }) : undefined,
            }))}
          />
        </Group>

        <Group title={C.theme.title} hint={C.theme.hint} testId="look-theme">
          <Segmented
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
          <span className="ally-field__label">{C.bubble.colour}</span>
          <Segmented
            label={C.bubble.colour}
            options={[
              { id: "brand" as const, label: C.bubble.sameColour },
              { id: "ink" as const, label: C.bubble.ink },
            ]}
            value={look.bubbleColour}
            onChange={bubbleColour => !disabled && set({ bubbleColour })}
          />
          <span className="ally-field__label">{C.bubble.position}</span>
          <Segmented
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
              variant={ButtonVariant.TERTIARY}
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
            <p className="ally-small">{fill(C.back.hint, { preset: presetName })}</p>
            {backFrom && (
              <p className="ally-small cp1-ok cp1-row" role="status">
                {fill(C.back.done, { preset: presetName }).replace(/\s*Undo$/, "")}
                <Button
                  variant={ButtonVariant.TEXT}
                  size="sm"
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
        {editor.staged && <p className="ally-small cp1-pv__note">{C.preview.draftNote}</p>}
      </aside>

      <div className="cp1-mobile-preview">
        <Button
          variant={ButtonVariant.PRIMARY}
          fullWidth
          type="button"
          onClick={() => setSheet(true)}
        >
          {C.preview.open}
        </Button>
      </div>
      {sheet && (
        <div className="cp1-sheet" role="dialog" aria-modal="true" aria-label={C.preview.label}>
          <div className="cp1-sheet__head">
            {previewControls(false)}
            <Button variant={ButtonVariant.TERTIARY} type="button" onClick={() => setSheet(false)}>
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
            <p className="ally-small">{C.welcome.pickHint}</p>
            {media.length ? (
              <ChoiceRows
                label={C.welcome.pickTitle}
                rows={media.map(m => ({ id: m.id, name: m.title }))}
                onChange={mediaId => {
                  set({ welcomeMediaId: mediaId });
                  setPicker(false);
                }}
              />
            ) : (
              <p className="ally-body">{C.welcome.none}</p>
            )}
            <div className="cp1-row">
              <Button
                variant={ButtonVariant.TERTIARY}
                type="button"
                onClick={() => setPicker(false)}
              >
                {C.welcome.cancel}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import {
  Button,
  Card,
  ColorField,
  Field,
  Input,
  RadioGroup,
  Select,
  Textarea,
} from "@ally-ui-mono/design-system";
import { useSaveStorypotThemeMutation, type StorypotIngredient, type StorypotTheme } from "@api";

import { PAGES_COPY } from "../copy";

const COPY = PAGES_COPY.ingredients.theme;
type ColorName = "primary" | "secondary" | "accent";
const COLOR_NAMES: ColorName[] = ["primary", "secondary", "accent"];
const NO_LOGO = "none";
// A neutral starting point for the picker when a colour is not set yet. Not a brand colour.
const PICKER_START = ["#", "808080"].join("");

/** The organisation's theme: logo, colours, video style, characters, voice, music and tone. */
export const ThemePanel: React.FC<{
  theme: StorypotTheme;
  images: StorypotIngredient[];
  canEdit: boolean;
}> = ({ theme, images, canEdit }) => {
  const [draft, setDraft] = useState<StorypotTheme>(theme);
  const [save, saving] = useSaveStorypotThemeMutation();
  // A change made elsewhere (colours taken from the website) shows here too.
  useEffect(() => setDraft(theme), [theme]);

  const setColor = (name: ColorName, value: string | undefined) =>
    setDraft(d => ({ ...d, colors: { ...d.colors, [name]: value } }));

  const submit = async () => {
    try {
      await save(draft).unwrap();
      toast.success(COPY.saved);
    } catch (error) {
      const message = (error as { data?: { message?: string } })?.data?.message;
      toast.error(message || PAGES_COPY.ingredients.form.failed);
    }
  };

  return (
    <Card data-testid="storypot-theme">
      <form
        className="flex flex-col gap-ds-5"
        noValidate
        onSubmit={event => {
          event.preventDefault();
          if (canEdit) void submit();
        }}
      >
        <RadioGroup
          label={COPY.style}
          display="cards"
          disabled={!canEdit}
          value={draft.style ?? "paper"}
          onValueChange={value => setDraft(d => ({ ...d, style: value as "paper" | "blocks" }))}
          options={[
            { value: "paper", ...COPY.styles.paper },
            { value: "blocks", ...COPY.styles.blocks },
          ]}
        />

        <fieldset className="flex flex-col gap-ds-2">
          <legend className="ds-type-label text-ds-ink">{COPY.colors}</legend>
          <p className="ds-type-caption text-ds-muted">{COPY.colorHint}</p>
          <div className="grid gap-ds-3 sm:grid-cols-3">
            {COLOR_NAMES.map(name => {
              const value = draft.colors?.[name];
              return (
                <div key={name} className="flex flex-col gap-ds-1">
                  <span className="ds-type-caption text-ds-ink-2">{COPY[name]}</span>
                  <div className="flex items-center gap-ds-2">
                    <ColorField
                      aria-label={COPY[name]}
                      value={value ?? PICKER_START}
                      disabled={!canEdit}
                      onValueChange={hex => setColor(name, hex)}
                    />
                    {value ? (
                      canEdit && (
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          onClick={() => setColor(name, undefined)}
                        >
                          {COPY.clear}
                        </Button>
                      )
                    ) : (
                      <span className="ds-type-caption text-ds-muted">{COPY.notSet}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </fieldset>

        <Field label={COPY.logo} hint={COPY.logoHint}>
          <Select
            disabled={!canEdit}
            value={draft.logoIngredientId ?? NO_LOGO}
            onValueChange={value =>
              setDraft(d => ({ ...d, logoIngredientId: value === NO_LOGO ? null : value }))
            }
            options={[
              { value: NO_LOGO, label: COPY.logoNone },
              ...images.map(image => ({ value: image.id, label: image.title })),
            ]}
          />
        </Field>

        <Field label={COPY.characterStyle} hint={COPY.characterStyleHint}>
          <Input
            maxLength={200}
            disabled={!canEdit}
            value={draft.characterStyle ?? ""}
            onChange={event => setDraft(d => ({ ...d, characterStyle: event.target.value }))}
          />
        </Field>

        <Field label={COPY.tone} hint={COPY.toneHint}>
          <Textarea
            maxLength={300}
            rows={2}
            disabled={!canEdit}
            value={draft.tone ?? ""}
            onChange={event => setDraft(d => ({ ...d, tone: event.target.value }))}
          />
        </Field>

        <div className="grid gap-ds-3 sm:grid-cols-2">
          <Field label={COPY.voice} hint={COPY.voiceHint}>
            <Select
              disabled={!canEdit}
              value={draft.voice || "default"}
              onValueChange={value => setDraft(d => ({ ...d, voice: value }))}
              options={[{ value: "default", label: COPY.voiceOptions.default }]}
            />
          </Field>
          <Field label={COPY.music}>
            <Select
              disabled={!canEdit}
              value={draft.music || "style"}
              onValueChange={value => setDraft(d => ({ ...d, music: value }))}
              options={[
                { value: "style", label: COPY.musicOptions.style },
                { value: "none", label: COPY.musicOptions.none },
              ]}
            />
          </Field>
        </div>

        {canEdit && (
          <div>
            <Button type="submit" variant="primary" loading={saving.isLoading}>
              {COPY.save}
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
};

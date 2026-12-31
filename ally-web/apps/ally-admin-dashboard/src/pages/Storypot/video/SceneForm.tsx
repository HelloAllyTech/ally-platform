import React from "react";

import { Field, InlineMessage, Input, Select, Textarea } from "@ally-ui-mono/design-system";
import {
  CHARACTER_KINDS,
  EXPRESSIONS,
  SCENE_TYPES,
  type CharacterSpec,
  type Scene,
  type SceneType,
} from "@ally-ui-mono/storypot-player";

import { PAGES_COPY } from "../copy";
import { convertScene, DAYS } from "./scenes";

const COPY = PAGES_COPY.video.form;

const PersonFields: React.FC<{
  legend: string;
  value: CharacterSpec;
  disabled: boolean;
  onChange: (value: CharacterSpec) => void;
}> = ({ legend, value, disabled, onChange }) => (
  <fieldset className="flex flex-col gap-ds-2">
    <legend className="ds-type-label mb-ds-2 text-ds-ink">{legend}</legend>
    <div className="grid gap-ds-3 sm:grid-cols-3">
      <Field label={COPY.kind}>
        <Select
          disabled={disabled}
          value={value.kind}
          onValueChange={kind => onChange({ ...value, kind: kind as CharacterSpec["kind"] })}
          options={CHARACTER_KINDS.map(k => ({ value: k, label: COPY.kinds[k] }))}
        />
      </Field>
      <Field label={COPY.expression}>
        <Select
          disabled={disabled}
          value={value.expression}
          onValueChange={expression =>
            onChange({ ...value, expression: expression as CharacterSpec["expression"] })
          }
          options={EXPRESSIONS.map(e => ({ value: e, label: COPY.expressions[e] }))}
        />
      </Field>
      <Field label={COPY.holds}>
        <Select
          disabled={disabled}
          value={value.holds}
          onValueChange={holds => onChange({ ...value, holds: holds as CharacterSpec["holds"] })}
          options={(["none", "book"] as const).map(h => ({
            value: h,
            label: COPY.holdsOptions[h],
          }))}
        />
      </Field>
    </div>
  </fieldset>
);

/**
 * The form for one scene. It only edits the storyboard held by the page: nothing is saved until
 * the person presses Save, and saving goes through the same path the chat will use.
 */
export const SceneForm: React.FC<{
  scene: Scene;
  pictures: { id: string; title: string }[];
  disabled: boolean;
  onChange: (scene: Scene) => void;
}> = ({ scene, pictures, disabled, onChange }) => {
  const text = (
    label: string,
    value: string | undefined,
    max: number,
    set: (value: string) => Scene,
    hint?: string,
  ) => (
    <Field label={label} hint={hint}>
      <Input
        disabled={disabled}
        maxLength={max}
        value={value ?? ""}
        onChange={event => onChange(set(event.target.value))}
      />
    </Field>
  );
  /** An optional field is left out when empty, so the storyboard never holds an empty one. */
  const optional = <T extends Scene>(current: T, key: keyof T, value: string): Scene => {
    const next = { ...current };
    if (value) (next as unknown as Record<string, unknown>)[key as string] = value;
    else delete (next as unknown as Record<string, unknown>)[key as string];
    return next;
  };

  return (
    <div className="flex flex-col gap-ds-4" data-testid="storypot-scene-form">
      <Field label={COPY.type}>
        <Select
          disabled={disabled}
          value={scene.type}
          onValueChange={type => onChange(convertScene(scene, type as SceneType, pictures[0]?.id))}
          options={SCENE_TYPES.map(t => ({ value: t, label: COPY.types[t] }))}
        />
      </Field>

      <Field label={COPY.narration} hint={COPY.narrationHint}>
        <Textarea
          disabled={disabled}
          rows={3}
          maxLength={600}
          value={scene.narration}
          onChange={event => onChange({ ...scene, narration: event.target.value })}
        />
      </Field>
      {text(COPY.caption, scene.caption, 70, caption => ({ ...scene, caption }), COPY.captionHint)}

      {scene.type === "bigNumber" && (
        <div className="grid gap-ds-3 sm:grid-cols-3">
          {text(COPY.value, scene.value, 10, value => ({ ...scene, value }))}
          {text(COPY.unit, scene.unit, 20, unit => optional(scene, "unit", unit))}
          <Field label={COPY.icon}>
            <Select
              disabled={disabled}
              value={scene.icon}
              onValueChange={icon => onChange({ ...scene, icon: icon as "clock" | "none" })}
              options={(["none", "clock"] as const).map(i => ({ value: i, label: COPY.icons[i] }))}
            />
          </Field>
        </div>
      )}

      {scene.type === "oneCharacter" && (
        <PersonFields
          legend={COPY.person}
          value={scene.character}
          disabled={disabled}
          onChange={character => onChange({ ...scene, character })}
        />
      )}

      {scene.type === "twoCharacters" && (
        <>
          <PersonFields
            legend={COPY.leftPerson}
            value={scene.left}
            disabled={disabled}
            onChange={left => onChange({ ...scene, left })}
          />
          <PersonFields
            legend={COPY.rightPerson}
            value={scene.right}
            disabled={disabled}
            onChange={right => onChange({ ...scene, right })}
          />
        </>
      )}

      {scene.type === "list" && (
        <>
          {text(COPY.listTitle, scene.title, 60, title => ({ ...scene, title }))}
          <div className="grid gap-ds-3 sm:grid-cols-2">
            {[0, 1, 2, 3].map(i =>
              text(COPY.item(i + 1), scene.items[i], 60, value => {
                const items = [...scene.items];
                items[i] = value;
                // Empty rows at the end are dropped; the first two always stay.
                while (items.length > 2 && !items[items.length - 1]) items.pop();
                return { ...scene, items: items.map(item => item ?? "") };
              }),
            )}
          </div>
          <p className="ds-type-caption text-ds-muted">{COPY.itemsHint}</p>
        </>
      )}

      {scene.type === "quote" && (
        <>
          <Field label={COPY.quoteText}>
            <Textarea
              disabled={disabled}
              rows={3}
              maxLength={180}
              value={scene.text}
              onChange={event => onChange({ ...scene, text: event.target.value })}
            />
          </Field>
          {text(COPY.attribution, scene.attribution, 50, value =>
            optional(scene, "attribution", value),
          )}
        </>
      )}

      {scene.type === "image" &&
        (pictures.length === 0 ? (
          <InlineMessage tone="warning">{COPY.noPictures}</InlineMessage>
        ) : (
          <>
            <Field label={COPY.picture}>
              <Select
                disabled={disabled}
                value={scene.src.replace("ingredient:", "") || undefined}
                onValueChange={id => onChange({ ...scene, src: `ingredient:${id}` })}
                options={pictures.map(p => ({ value: p.id, label: p.title }))}
              />
            </Field>
            {text(COPY.alt, scene.alt, 200, alt => ({ ...scene, alt }), COPY.altHint)}
            {text(COPY.headlineOptional, scene.headline, 60, value =>
              optional(scene, "headline", value),
            )}
          </>
        ))}

      {scene.type === "calendar" && (
        <div className="grid gap-ds-3 sm:grid-cols-2">
          <Field label={COPY.day}>
            <Select
              disabled={disabled}
              value={scene.day}
              onValueChange={day => onChange({ ...scene, day })}
              options={DAYS.map(d => ({ value: d, label: COPY.days[d] }))}
            />
          </Field>
          {text(COPY.headline, scene.headline, 40, headline => ({ ...scene, headline }))}
        </div>
      )}

      {scene.type === "callToAction" && (
        <>
          <div className="grid gap-ds-3 sm:grid-cols-2">
            {text(COPY.headline, scene.headline, 50, headline => ({ ...scene, headline }))}
            {text(COPY.action, scene.action, 28, action => ({ ...scene, action }))}
          </div>
          {text(COPY.detail, scene.detail, 70, value => optional(scene, "detail", value))}
        </>
      )}
    </div>
  );
};

import React, { useId, useState } from "react";

import { Button, Checkbox, Field, Input, RadioGroup } from "@ally-ui-mono/design-system";
import type { WidgetSettings } from "@types";

import { fill } from "../../Onboarding/copy";
import { HOME } from "../copy";
import { LIVE_ACCESS_COPY } from "../copy/overview";
import { Collapsed, Group } from "../fields";

import type { HomeField } from "../useHomeField";

const t = HOME.website;
const API_ORIGIN = (() => {
  try {
    return new URL(import.meta.env.VITE_API_BASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();

/** The line an owner pastes into their site (chunk 13): the loader on the bot page's own origin. */
export const widgetSnippet = (pageLink: string, slug: string): string => {
  // UX2 (run, 29 Nov): an assistant whose page isn't saved yet has no link; Share used to crash.
  let origin = "";
  try {
    origin = new URL(pageLink).origin;
  } catch {
    origin = "";
  }
  return `<script src="${origin}/widget.js" data-assistant="${slug}" async></script>`;
};

/**
 * On your website (chunk 13): the line to copy and how the bubble looks. Since stage 7 it may
 * appear on any website; the sites it has appeared on are listed in Channels (WidgetSites).
 */
export const WebsiteGroup: React.FC<{
  field: HomeField<WidgetSettings>;
  slug: string;
  pageLink: string;
  publicAllowed: boolean;
  disabled: boolean;
}> = ({ field, slug, pageLink, publicAllowed, disabled }) => {
  const id = useId();
  const [copied, setCopied] = useState(false);
  const value = field.value;
  const set = (patch: Partial<WidgetSettings>, now = false) =>
    field.set({ ...value, ...patch }, { now });
  const snippet = widgetSnippet(pageLink, slug);
  const seconds = value.autoOpenSeconds ?? 10;

  const copy = () => {
    void navigator.clipboard?.writeText(snippet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <Group title={t.title} hint={t.body} testId="share-website">
      <div className="ally-home__snippet">
        <code id={`${id}-snippet`}>{snippet}</code>
        <Button variant="secondary" type="button" onClick={copy} aria-describedby={`${id}-snippet`}>
          {copied ? t.copied : t.copy}
        </Button>
      </div>
      {!publicAllowed && (
        <p className="ally-field__hint ds-type-body-compact">{LIVE_ACCESS_COPY.widgetNote}</p>
      )}

      {/* Stage 7: the bubble may appear on any website ("Sites it has loaded on" lists them), so
          there is no list of allowed websites to keep. Chatting still needs sign-in. */}

      <fieldset className="ally-field" disabled={disabled}>
        <legend className="ally-field__label ds-type-label">{t.position}</legend>
        <RadioGroup
          label={t.position}
          display="list"
          disabled={disabled}
          value={value.position}
          options={[
            { value: "right", label: t.right },
            { value: "left", label: t.left },
          ]}
          onValueChange={side => set({ position: side === "left" ? "left" : "right" }, true)}
        />
      </fieldset>

      <Field label={t.label}>
        <Input
          value={value.label}
          maxLength={24}
          disabled={disabled}
          onChange={event => set({ label: event.target.value })}
          onBlur={field.flush}
        />
      </Field>

      <div className="ally-home__times">
        <Checkbox
          label={fill(t.openAfter, { n: seconds })}
          checked={value.autoOpenSeconds !== null}
          disabled={disabled}
          onCheckedChange={on => set({ autoOpenSeconds: on ? seconds : null }, true)}
        />
        {value.autoOpenSeconds !== null && (
          <Input
            type="number"
            aria-label={t.seconds}
            min={3}
            max={120}
            value={value.autoOpenSeconds}
            disabled={disabled}
            onChange={event => set({ autoOpenSeconds: Number(event.target.value) })}
            onBlur={field.flush}
          />
        )}
      </div>

      <Checkbox
        label={t.phones}
        checked={value.showOnPhones}
        disabled={disabled}
        onCheckedChange={on => set({ showOnPhones: on }, true)}
      />

      {field.error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {field.error}
        </p>
      )}

      <Collapsed summary={t.help.wordpress}>
        <p className="ds-type-body text-ds-ink-2">{t.help.wordpressBody}</p>
      </Collapsed>
      <Collapsed summary={t.help.wix}>
        <p className="ds-type-body text-ds-ink-2">{t.help.wixBody}</p>
      </Collapsed>
      <Collapsed summary={t.help.shopify}>
        <p className="ds-type-body text-ds-ink-2">{t.help.shopifyBody}</p>
      </Collapsed>
      <Collapsed summary={t.help.any}>
        <p className="ds-type-body text-ds-ink-2">{t.help.anyBody}</p>
        <p className="ds-type-body text-ds-ink-2">
          {fill(t.help.csp, {
            scriptOrigin: new URL(pageLink).origin,
            apiOrigin: API_ORIGIN || new URL(pageLink).origin,
          })}
        </p>
      </Collapsed>
    </Group>
  );
};

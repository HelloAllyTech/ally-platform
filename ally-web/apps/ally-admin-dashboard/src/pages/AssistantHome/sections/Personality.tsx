import React from "react";

import { Button, Tabs } from "@ally-ui-mono/design-system";
import type { BotPageLanguage } from "@types";

import { TONES, toneOf } from "../../Onboarding/MakeItYours";
import { HOME } from "../copy";
import { Group, LinesField, SectionHead, TextField } from "../fields";
import { useHomeField } from "../useHomeField";

import type { SectionProps } from "./props";

const t = HOME.personality;
const LANGUAGES: { id: BotPageLanguage; label: string }[] = [
  { id: "en", label: t.languageOptions.en },
  { id: "hi", label: t.languageOptions.hi },
  { id: "auto", label: t.languageOptions.auto },
];

/**
 * How the assistant introduces itself and talks (chunk 20d): name, introduction, tone, languages,
 * suggested questions, what it says when it doesn't know, and — collapsed — the
 * owner's extra instructions, which the safety rules always come before.
 */
export const PersonalitySection: React.FC<SectionProps> = ({ bot, home, canEdit, go }) => {
  const f = home.fields;
  const failed = HOME.saving.failed;
  const name = useHomeField(bot.id, "assistantName", f.assistantName, failed);
  const introduction = useHomeField(bot.id, "introduction", f.introduction, failed);
  const tone = useHomeField(bot.id, "tone", f.tone, failed);
  const language = useHomeField(bot.id, "language", f.language, failed);
  const suggested = useHomeField(bot.id, "suggestedQuestions", f.suggestedQuestions, failed);
  const decline = useHomeField(bot.id, "declineText", f.declineText, failed);
  const readOnly = !canEdit;

  return (
    <>
      <SectionHead
        title={HOME.sections.personality}
        subtitle={HOME.subtitles.personality}
        help={HOME.help.personality}
      />

      <Group testId="personality-voice">
        <TextField
          label={t.name}
          hint={t.nameHint}
          field={name}
          disabled={readOnly}
          maxLength={60}
        />
        <TextField
          label={t.introduction}
          hint={t.introductionHint}
          field={introduction}
          disabled={readOnly}
          multiline
          maxLength={600}
        />
        <div className="ally-field">
          <span className="ally-field__label ds-type-label">{t.tone}</span>
          {readOnly ? (
            <p className="ds-type-body text-ds-ink-2">
              {TONES.find(x => x.id === toneOf(tone.value))?.label}
            </p>
          ) : (
            <Tabs
              variant="segmented"
              label={t.tone}
              items={TONES.map(x => ({ value: x.id, label: x.label, content: null }))}
              value={toneOf(tone.value)}
              onValueChange={id => tone.set(TONES.find(x => x.id === id)!.value, { now: true })}
            />
          )}
          {tone.error && (
            <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
              {tone.error}
            </p>
          )}
        </div>
        <div className="ally-field">
          <span className="ally-field__label ds-type-label">{t.languages}</span>
          {readOnly ? (
            <p className="ds-type-body text-ds-ink-2">
              {LANGUAGES.find(x => x.id === language.value)?.label}
            </p>
          ) : (
            <Tabs
              variant="segmented"
              label={t.languages}
              items={LANGUAGES.map(x => ({ value: x.id, label: x.label, content: null }))}
              value={language.value}
              onValueChange={id => language.set(id as BotPageLanguage, { now: true })}
            />
          )}
          {language.error && (
            <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
              {language.error}
            </p>
          )}
        </div>
      </Group>

      <Group testId="personality-questions">
        <LinesField
          label={t.suggested}
          hint={t.suggestedHint}
          addLabel={t.addQuestion}
          removeLabel={HOME.safety.remove}
          field={suggested}
          max={4}
          maxLength={120}
          disabled={readOnly}
        />
      </Group>

      <Group testId="personality-decline">
        <TextField
          label={t.decline}
          hint={t.declineHint}
          field={decline}
          disabled={readOnly}
          multiline
          maxLength={500}
        />
        {/* "Your instructions" live in How it works now, with everything else it follows (20d-2). */}
        <div>
          <Button type="button" variant="link" size="sm" onClick={() => go("settings")}>
            {HOME.seeAll}
          </Button>
        </div>
      </Group>
    </>
  );
};

import React, { useState } from "react";

import { DateField, Field, Tabs } from "@ally-ui-mono/design-system";
import { useGetOutboundSettingsQuery } from "@api";

import { FOLLOW_UPS_COPY as C } from "./copy";
import {
  type FollowUpLanguage,
  followUpsView,
  howItGoes,
  languagesOf,
  quietWindowsOf,
  textFor,
  whenItGoes,
} from "./followUpsTiming";

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_m, key: string) => String(values[key] ?? ""));

/** The most check-ins a good bot may have (`FOLLOW_UPS_LIMITS.checkIns.max` in ally-be). */
const MAX_CHECK_INS = 3;
/** The example session's end: an evening, when a lot of sessions end. */
export const EXAMPLE_END = "20:00";

const hours = (n: number) => (n === 1 ? C.hours.one : fill(C.hours.other, { n }));

const sentOn = (day: number, at: string) =>
  fill(day === 0 ? C.sendsAt[0] : day === 1 ? C.sendsAt[1] : C.sendsAt.other, { day, at });

/**
 * Good Bots phase 5: what the follow-ups setting sends and when, read-only, beside the setting. It
 * reads the setting's saved value (so it follows every save, the copilot's too) and the good bot's
 * WhatsApp quiet hours, which a check-in waits out unless it has its own. Each check-in shows in a
 * chosen language with the text a person writing in it would get, and when it goes for a session
 * that ends at an example time, after quiet hours and night mode.
 */
export const FollowUpsPreview: React.FC<{ chatbotId: string; value: unknown }> = ({
  chatbotId,
  value,
}) => {
  const view = followUpsView(value);
  // The good bot's other WhatsApp messages' quiet hours: used when the follow-ups set none. While
  // they load, or if they can't be read, the usual 21:00 to 08:00 stands in (as on the server).
  const outbound = useGetOutboundSettingsQuery(chatbotId, { skip: !view.on || !!view.quietHours });
  const botQuiet = outbound.data?.quietHours ?? null;
  const windows = quietWindowsOf(view, botQuiet);
  const written = languagesOf(view.checkIns);
  const [picked, setPicked] = useState<FollowUpLanguage>("en");
  const language = written.includes(picked) || !written.length ? picked : written[0];
  const [endsAt, setEndsAt] = useState(EXAMPLE_END);

  return (
    <aside
      className="ally-ws__session-preview"
      aria-label={C.label}
      data-testid="follow-ups-preview"
    >
      <p className="ds-type-label text-ds-muted">{C.label}</p>
      <p className="ds-type-body-compact text-ds-muted ally-ws__hint">{C.hint}</p>

      {!view.on ? (
        <p className="ds-type-body-compact text-ds-muted">{C.off}</p>
      ) : (
        <>
          {written.length > 1 && (
            <Tabs
              variant="segmented"
              label={C.languages}
              value={language}
              items={written.map(l => ({ value: l, label: C.languageNames[l], content: null }))}
              onValueChange={value => setPicked(value as FollowUpLanguage)}
            />
          )}
          <Field label={C.example}>
            <DateField
              kind="time"
              value={endsAt}
              step={3600}
              onChange={event => setEndsAt(event.target.value || endsAt)}
            />
          </Field>

          <ol className="ally-ws__follow-ups">
            {view.checkIns.map((checkIn, index) => {
              const shown = textFor(checkIn, language);
              const when = whenItGoes(endsAt, checkIn.delayHours, windows);
              const how = howItGoes(checkIn, when.hoursAfter);
              return (
                <li
                  key={checkIn.id}
                  className="ally-ws__follow-up"
                  data-testid={`follow-up-${index}`}
                >
                  <p className="ds-type-body-compact text-ds-muted ally-home__strong">
                    {fill(C.checkIn, { n: index + 1, delay: hours(checkIn.delayHours) })}
                  </p>
                  <div className={`ally-ws__bubble${how === "skipped" ? " is-skipped" : ""}`}>
                    <p className="ds-type-body-compact text-ds-muted">{shown.text || C.noText}</p>
                  </div>
                  {shown.language && shown.language !== language && (
                    <p className="ds-type-body-compact text-ds-muted ally-ws__hint">
                      {fill(C.fallback, {
                        wanted: C.languageNames[language],
                        used: C.languageNames[shown.language],
                      })}
                    </p>
                  )}
                  <p
                    className="ds-type-body-compact text-ds-muted"
                    data-testid={`follow-up-${index}-when`}
                  >
                    {sentOn(when.day, when.at)} {when.moved ? C.moved : ""}
                  </p>
                  <p
                    className="ds-type-body-compact text-ds-muted ally-ws__hint"
                    data-testid={`follow-up-${index}-how`}
                  >
                    {fill(C.how[how], { name: checkIn.templateName ?? "" })}
                  </p>
                </li>
              );
            })}
          </ol>

          <p className="ds-type-label text-ds-muted">{C.rules}</p>
          <ul className="ds-type-body-compact text-ds-muted ally-ws__follow-up-rules">
            <li className="ally-ws__follow-up-rule">{C.rule.after}</li>
            <li className="ally-ws__follow-up-rule">{C.rule.skip}</li>
            <li className="ally-ws__follow-up-rule">
              {fill(view.quietHours ? C.rule.quiet : C.rule.quietBot, {
                start: windows[0].start,
                end: windows[0].end,
              })}
            </li>
            {view.nightMode && <li className="ally-ws__follow-up-rule">{C.rule.night}</li>}
            <li className="ally-ws__follow-up-rule">{C.rule.zone}</li>
            {view.checkIns.length < MAX_CHECK_INS && (
              <li className="ally-ws__follow-up-rule">{fill(C.rule.more, { n: MAX_CHECK_INS })}</li>
            )}
          </ul>
        </>
      )}
    </aside>
  );
};

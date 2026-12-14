import React from "react";

import { characterName, overviewSkills } from "./labCall";
import { LAB_CALL_STRINGS } from "./strings";

import type { LabTone } from "./LabCallPanels";
import type { LabVoiceInfo } from "./labProtocol";
import type { LabCallRoleplay } from "./types";

const TONE: Record<LabTone, { heading: string; body: string; meta: string }> = {
  light: {
    heading: "text-xs text-typography-500",
    body: "text-typography-900",
    meta: "text-typography-600",
  },
  dark: { heading: "text-xs text-white/60", body: "text-white", meta: "text-white/75" },
};

/**
 * What a counselor knows going into the call, on the join screen and in the call's Overview
 * panel: who is calling and why (the roleplay's brief), the focus skills in plain words with the
 * helpful behaviours to aim for, and the safety reminder. Never a secret or how to open one: the
 * brief is written to leave them out, and nothing else of the roleplay's design is shown.
 */
export const CallOverview: React.FC<{
  roleplay: LabCallRoleplay;
  voice?: LabVoiceInfo | null;
  tone?: LabTone;
}> = ({ roleplay, voice, tone = "light" }) => {
  const t = LAB_CALL_STRINGS.overview;
  const c = TONE[tone];
  const skills = overviewSkills(roleplay);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <section className="flex flex-col gap-1">
        <h3 className={c.heading}>{t.whoIsCalling}</h3>
        <p className={`${c.body} max-w-[65ch]`}>
          {roleplay.brief || t.noBrief(characterName(roleplay.title))}
        </p>
      </section>
      {skills.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className={c.heading}>{t.focusTitle}</h3>
          <ul className="flex flex-col gap-3">
            {skills.map(skill => (
              <li key={skill.code} className="flex flex-col gap-1">
                <p className={c.body}>{skill.name}</p>
                {skill.definition && <p className={c.meta}>{skill.definition}</p>}
                {skill.aimFor.length > 0 && (
                  <div>
                    <p className={c.heading}>{t.aimFor}</p>
                    <ul className={`list-disc pl-4 ${c.body}`}>
                      {skill.aimFor.map(item => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="flex flex-col gap-1">
        <h3 className={c.heading}>{t.safetyTitle}</h3>
        <p className={c.body}>{t.safety}</p>
      </section>
      {voice && <p className={`text-xs ${c.meta}`}>{t.voice(voice.name, voice.provider)}</p>}
    </div>
  );
};

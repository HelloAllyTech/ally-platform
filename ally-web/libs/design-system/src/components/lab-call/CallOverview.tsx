import React from "react";

import { characterName, overviewSkills } from "@ally-ui-mono/shared/lab-call/labCall";
import type { LabVoiceInfo } from "@ally-ui-mono/shared/lab-call/labProtocol";
import { LAB_CALL_STRINGS } from "@ally-ui-mono/shared/lab-call/strings";
import type { LabCallRoleplay } from "@ally-ui-mono/shared/lab-call/types";

const HEADING = "ds-type-caption text-ds-muted";

/**
 * What a counselor knows going into the call, on the join screen and in the call's Overview
 * panel: who is calling and why (the roleplay's brief), the focus skills in plain words with the
 * helpful behaviours to aim for, and the safety reminder. Never a secret or how to open one: the
 * brief is written to leave them out, and nothing else of the roleplay's design is shown.
 */
export const CallOverview: React.FC<{
  roleplay: LabCallRoleplay;
  voice?: LabVoiceInfo | null;
}> = ({ roleplay, voice }) => {
  const t = LAB_CALL_STRINGS.overview;
  const skills = overviewSkills(roleplay);
  return (
    <div className="ds-type-body-compact flex flex-col gap-ds-4">
      <section className="flex flex-col gap-1">
        <h3 className={HEADING}>{t.whoIsCalling}</h3>
        <p className="max-w-[65ch] text-ds-ink">
          {roleplay.brief || t.noBrief(characterName(roleplay.title))}
        </p>
      </section>
      {skills.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className={HEADING}>{t.focusTitle}</h3>
          <ul className="flex flex-col gap-3">
            {skills.map(skill => (
              <li key={skill.code} className="flex flex-col gap-1">
                <p className="text-ds-ink">{skill.name}</p>
                {skill.definition && <p className="text-ds-muted">{skill.definition}</p>}
                {skill.aimFor.length > 0 && (
                  <div>
                    <p className={HEADING}>{t.aimFor}</p>
                    <ul className="list-disc pl-ds-4 text-ds-ink">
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
        <h3 className={HEADING}>{t.safetyTitle}</h3>
        <p className="text-ds-ink">{t.safety}</p>
      </section>
      {voice && (
        <p className="ds-type-caption text-ds-muted">{t.voice(voice.name, voice.provider)}</p>
      )}
    </div>
  );
};

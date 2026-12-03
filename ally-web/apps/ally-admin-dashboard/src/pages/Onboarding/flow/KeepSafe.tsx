import React, { useEffect, useRef, useState } from "react";

import { useGetGoLiveChecklistQuery, useRunCrisisCheckMutation } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { FLOW_COPY } from "./copy";
import { Actions, fill } from "./parts";
import { AudienceAgeField, HumanContactField } from "../../AssistantHome/safety/SafetyFields";
import { useSafetySettings } from "../../AssistantHome/safety/useSafetySettings";
import { HelplineConfirm } from "../../AssistantHome/sections/Safety";
import { BUILD_COPY } from "../create/copy";
import { PurposeInput } from "../create/Fields";
import { SafetyTermsAgree } from "../create/GoLive";
import { isCreditsRequired } from "../create/logic";

import type { Flow } from "./useFlow";
import type { WorkingCopy } from "../create/useWorkingCopy";

const C = FLOW_COPY.safe;

const G = BUILD_COPY.goLive;
const LANGUAGE = BUILD_COPY.form.languageNames as Record<string, string>;

/**
 * UX3 Part 2, screen 6: safety, only now. Who will chat, who people can reach, what it's for when
 * the example didn't say, the safety pack in one sentence, the safety test running on its own, and
 * "I agree". The go-live gate's own pieces, so nothing here can disagree with turning it on.
 */
export const KeepSafeScreen: React.FC<{
  flow: Flow;
  chatbotId: string;
  copy: WorkingCopy;
  onBack: () => void;
  onDone: () => void;
}> = ({ flow, chatbotId, copy, onBack, onDone }) => {
  const safety = useSafetySettings(chatbotId);
  const gate = useGetGoLiveChecklistQuery(chatbotId);
  const [runCheck, { isLoading: checking }] = useRunCrisisCheckMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const started = useRef(false);

  const run = async () => {
    setProblem(null);
    try {
      await runCheck({ chatbotId }).unwrap();
    } catch (error) {
      setProblem(isCreditsRequired(error) ? FLOW_COPY.credits : G.crisisFailed);
    } finally {
      void gate.refetch();
    }
  };

  // The safety test starts on its own, once, when a language hasn't passed yet.
  const data = gate.data;
  useEffect(() => {
    if (!data || started.current) return;
    started.current = true;
    if ((data.languages ?? []).some(l => l.status !== "pass")) void run();
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const saved = async (patch: Parameters<typeof safety.save>[0]) => {
    const reason = await safety.save(patch);
    void gate.refetch();
    return reason;
  };
  const purposeMissing = data?.items?.some(i => i.item === "purpose" && !i.done);
  const termsDone = Boolean(data?.items?.some(i => i.item === "safety_terms" && i.done));
  const pack = flow.draft?.safety;
  const missing = (data?.missing ?? []).filter(m => m.item !== "crisis_check" || !checking);

  return (
    <section className="ally-flow__screen" data-testid="flow-safe">
      <p className="ally-flow__eyebrow">{C.eyebrow}</p>
      <h1 className="ally-flow__title" tabIndex={-1}>
        {C.title}
      </h1>
      <p className="ally-flow__lede">{C.lede}</p>

      <AudienceAgeField value={safety.values.audienceAge} disabled={!safety.loaded} save={saved} />
      <HumanContactField
        value={safety.values.humanContact}
        disabled={!safety.loaded}
        save={saved}
      />
      {/* FX1 S4: a helpline number setup found waits for the owner's confirmation: asked here. */}
      <HelplineConfirm botId={chatbotId} canEdit />
      {purposeMissing && <PurposeInput name="purpose" label={C.purpose} copy={copy} />}

      <p className="ally-flow__pack" data-testid="flow-pack">
        {pack?.on ? fill(C.pack, { pack: pack.name }) : C.noPack}
      </p>

      <div className="ally-flow__test" data-testid="flow-safety-test">
        <p className="ally-field__label">{C.test}</p>
        <p className="ally-small">{C.testHint}</p>
        <ul>
          {(data?.languages ?? []).map(row => (
            <li key={row.language} data-state={row.status}>
              <span>{LANGUAGE[row.language] ?? row.language}</span>
              <span>
                {checking && row.status !== "pass" ? C.testing : G.languageStatus[row.status]}
              </span>
            </li>
          ))}
        </ul>
        {!checking && data?.languages?.some(l => l.status !== "pass") && (
          <Button
            variant={ButtonVariant.SECONDARY}
            size="sm"
            type="button"
            onClick={() => void run()}
          >
            {C.testAgain}
          </Button>
        )}
      </div>

      <SafetyTermsAgree
        chatbotId={chatbotId}
        agreed={termsDone}
        onAgreed={() => void gate.refetch()}
      />

      {data && !data.ok && missing.length > 0 && (
        <div className="ally-small ally-flow__missing" data-testid="flow-safe-missing">
          <p>{C.stillNeeded}</p>
          <ul>
            {missing.map(m => (
              <li key={m.item}>{m.message}</li>
            ))}
          </ul>
        </div>
      )}
      {data?.ok && <p className="ally-small ally-flow__ok">{C.ready}</p>}
      {problem && (
        <p className="ally-error" role="alert">
          {problem}
        </p>
      )}
      <Actions
        onBack={onBack}
        primary={FLOW_COPY.continue}
        // While the gate is shown but not enforced, nothing here holds the owner back.
        disabled={!(data?.ok || data?.enforced === false)}
        onPrimary={onDone}
      />
    </section>
  );
};

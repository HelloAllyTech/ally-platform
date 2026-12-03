import React, { useState } from "react";

import {
  useGetBotDraftQuery,
  useGetChatbotWorkingCopyQuery,
  useGetGoLiveChecklistQuery,
  usePublishBotDraftMutation,
  useSetChatbotStatusMutation,
} from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";
import { ChatbotStatus } from "@types";

import { codeOf, messageOf } from "../../Onboarding/create/logic";
import { TF1_COPY } from "../copy/tf1";
import { UX3_COPY } from "../copy/ux3";

const T = UX3_COPY.turnOn;

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

/**
 * 2 Dec: turning on from the home, not only at the bottom of Edit → Fine-tune. The same publish and
 * the same go-live gate as Fine-tune's "Turn it on" (`GoLiveSection`): invite only (organisation
 * only stays that), a 409 says what's missing, a failed must-pass question asks first. Nothing new
 * is allowed: anything the gate refuses is still refused.
 */
export const useTurnOn = (botId: string) => {
  const wc = useGetChatbotWorkingCopyQuery(botId);
  const draftId = wc.data?.draftId ?? "";
  const notOn = Boolean(wc.data && !wc.data.live);
  const draft = useGetBotDraftQuery(draftId, { skip: !draftId || !notOn });
  const gate = useGetGoLiveChecklistQuery(botId, { skip: !notOn });
  const [publish, { isLoading }] = usePublishBotDraftMutation();
  const [ask, setAsk] = useState<{ message: string; belowGate: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [on, setOn] = useState(false);

  const data = gate.data?.items ? gate.data : null;
  const ready = Boolean(notOn && data && (!data.enforced || data.ok));
  const missing = data && data.enforced && !data.ok ? (data.missing ?? []) : [];

  const go = async (confirmMustPass = false, publishAnyway = false) => {
    if (!draftId) return;
    setProblem(null);
    try {
      await publish({
        id: draftId,
        access: draft.data?.draft?.access?.mode === "organisation" ? "organisation" : "invite",
        ...(confirmMustPass ? { confirmMustPass: true } : {}),
        ...(publishAnyway ? { publishAnyway: true } : {}),
      }).unwrap();
      setAsk(null);
      setOn(true);
      void wc.refetch();
    } catch (error) {
      const code = codeOf(error);
      if (code === "must_pass_failed" || code === "checkup_below_gate") {
        setAsk({ message: messageOf(error) ?? "", belowGate: code === "checkup_below_gate" });
        return;
      }
      const reason = messageOf(error);
      setProblem(reason ? fill(T.failed, { reason }) : T.failedPlain);
      void gate.refetch();
    }
  };

  return { notOn, ready, missing, go, ask, problem, on, busy: isLoading };
};

/** The header's "Turn it on", shown only once the go-live check passes. */
export const TurnOnButton: React.FC<{ botId: string }> = ({ botId }) => {
  const t = useTurnOn(botId);
  if (!t.notOn || t.on || (!t.ready && !t.ask)) return null;
  return (
    <span className="ally-home__turn-on" data-testid="header-turn-on">
      {t.ask && (
        <span className="ally-small" role="alert">
          {t.ask.message}
        </span>
      )}
      {t.problem && (
        <span className="ally-error ally-small" role="alert">
          {t.problem}
        </span>
      )}
      <Button
        variant={ButtonVariant.PRIMARY}
        type="button"
        disabled={t.busy}
        onClick={() => void (t.ask ? (t.ask.belowGate ? t.go(true, true) : t.go(true)) : t.go())}
      >
        {t.busy ? T.turning : t.ask ? T.anyway : T.button}
      </Button>
    </span>
  );
};

/**
 * The NEXT card's body when the next step is turning it on: "Ready to turn on" and the button, or
 * what the go-live check still needs and a way to it, or a must-pass question to confirm.
 */
export const TurnOnNow: React.FC<{
  botId: string;
  /** Opens Before you turn it on (Fine-tune), for anything still needed. */
  onFix: () => void;
  onAddPeople: () => void;
}> = ({ botId, onFix, onAddPeople }) => {
  const t = useTurnOn(botId);
  if (t.on) {
    return (
      <div role="status" data-testid="turn-on-now">
        <p className="ally-turn-on__line">{T.on}</p>
        <Button variant={ButtonVariant.PRIMARY} type="button" onClick={onAddPeople}>
          {T.addPeople}
        </Button>
      </div>
    );
  }
  return (
    <div data-testid="turn-on-now">
      {t.missing.length > 0 ? (
        <>
          <p className="ally-turn-on__line">{T.needs}</p>
          <ul className="ally-check-next__needs">
            {t.missing.map(row => (
              <li key={row.item}>{row.message}</li>
            ))}
          </ul>
          <Button variant={ButtonVariant.PRIMARY} type="button" onClick={onFix}>
            {T.fix}
          </Button>
        </>
      ) : t.ask ? (
        <div role="alert">
          <p className="ally-turn-on__line">{t.ask.message}</p>
          <Button
            variant={ButtonVariant.PRIMARY}
            type="button"
            disabled={t.busy}
            onClick={() => void (t.ask?.belowGate ? t.go(true, true) : t.go(true))}
          >
            {T.anyway}
          </Button>
        </div>
      ) : (
        <>
          {t.ready && <p className="ally-turn-on__line">{T.ready}</p>}
          <Button
            variant={ButtonVariant.PRIMARY}
            type="button"
            disabled={t.busy || !t.ready}
            onClick={() => void t.go()}
          >
            {t.busy ? T.turning : T.button}
          </Button>
        </>
      )}
      {t.problem && (
        <p className="ally-error" role="alert">
          {t.problem}
        </p>
      )}
    </div>
  );
};

/**
 * FX1 N17 (TF2): NEXT's "Turn it on" on a paused assistant turns it back on in one press, the same
 * switch as the Home card's (it used to scroll to that switch, a second press).
 */
export const ResumeNow: React.FC<{ botId: string; label: string }> = ({ botId, label }) => {
  const [setStatus, { isLoading }] = useSetChatbotStatusMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const resume = async () => {
    setProblem(null);
    try {
      await setStatus({ id: botId, status: ChatbotStatus.LIVE }).unwrap();
    } catch (error) {
      const reason = messageOf(error);
      setProblem(
        reason
          ? fill(TF1_COPY.overview.turnOnFailed, { reason })
          : TF1_COPY.overview.turnOnFailedNoReason,
      );
    }
  };
  return (
    <div data-testid="resume-now">
      {problem && (
        <p className="ally-error ally-small" role="alert">
          {problem}
        </p>
      )}
      <Button
        variant={ButtonVariant.PRIMARY}
        type="button"
        disabled={isLoading}
        onClick={() => void resume()}
      >
        {isLoading ? T.turning : label}
      </Button>
    </div>
  );
};

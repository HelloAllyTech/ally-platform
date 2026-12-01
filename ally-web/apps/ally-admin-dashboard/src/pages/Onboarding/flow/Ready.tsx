import React, { useRef, useState } from "react";

import { useGetBotPageQuery, usePublishBotDraftMutation } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { FLOW_COPY } from "./copy";
import { Actions, fill } from "./parts";
import { useChecklistMark } from "../../AssistantHome/useChecklistMark";
import { copyToClipboard } from "../../WhatsAppBot/shared";
import { messageOf } from "../create/logic";
import { Qr } from "../screens/Live";

import type { Flow } from "./useFlow";

const C = FLOW_COPY.ready;

/**
 * UX3 Part 2, screen 7: turn it on (invite only: nobody can chat until they're added on its
 * home), or keep testing; then its link, QR code and Share on WhatsApp, and a one-tap "How easy was
 * that?". Either way the next stop is its home and checklist.
 */
export const ReadyScreen: React.FC<{
  flow: Flow;
  draftId: string;
  chatbotId: string;
  name: string;
  onBack: () => void;
  onHome: () => void;
}> = ({ flow, draftId, chatbotId, name, onBack, onHome }) => {
  const [publish, { isLoading: turningOn }] = usePublishBotDraftMutation();
  const [published, setLink] = useState<string | null>(null);
  // After a reload, the link is the chat page's own.
  const { data: page } = useGetBotPageQuery(chatbotId, { skip: !flow.state.liveAt });
  const link = published ?? (page?.saved ? page.link : null);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const qr = useRef<HTMLDivElement>(null);
  const markShared = useChecklistMark(chatbotId, true);
  const on = Boolean(link) || Boolean(flow.state.liveAt);
  const ease = flow.state.ease ?? null;

  const turnOn = async () => {
    setProblem(null);
    try {
      const out = await publish({ id: draftId, access: "invite" }).unwrap();
      setLink(out.link);
      void flow.update({ event: "live" });
    } catch (error) {
      setProblem(fill(C.notYet, { reason: messageOf(error) ?? FLOW_COPY.failed }));
    }
  };

  const downloadQr = () => {
    const img = qr.current?.querySelector("img");
    if (!img) return;
    const a = document.createElement("a");
    a.href = img.src;
    a.download = "chat-page-qr.png";
    a.click();
    markShared("shared");
  };

  return (
    <section className="ally-flow__screen" data-testid="flow-ready">
      <p className="ally-flow__eyebrow">{C.eyebrow}</p>
      <h1 className="ally-flow__title" tabIndex={-1}>
        {on ? C.titleOn : C.title}
      </h1>
      {on && link ? (
        <>
          <p className="ally-flow__on" role="status">
            {C.onNote}
          </p>
          <div className="ally-flow__share" data-testid="flow-share">
            <div ref={qr} className="ally-flow__qr">
              <Qr link={link} />
            </div>
            <div>
              <p className="ally-flow__link">{link}</p>
              <div className="ally-flow__share-actions">
                <Button
                  variant={ButtonVariant.SECONDARY}
                  type="button"
                  onClick={() => {
                    void copyToClipboard(link);
                    setCopied(true);
                    markShared("shared");
                  }}
                >
                  {copied ? C.copied : C.copy}
                </Button>
                <a
                  className="ally-btn ally-btn--secondary"
                  href={`https://wa.me/?text=${encodeURIComponent(fill(C.whatsappMessage, { name, link }))}`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => markShared("shared")}
                >
                  {C.whatsapp}
                </a>
                <Button variant={ButtonVariant.TEXT} type="button" onClick={downloadQr}>
                  {C.qr}
                </Button>
              </div>
            </div>
          </div>
        </>
      ) : on ? (
        <p className="ally-flow__on" role="status">
          {C.onNote}
        </p>
      ) : (
        <>
          <p className="ally-flow__lede">{C.lede}</p>
          <div className="ally-flow__choices">
            <Button
              variant={ButtonVariant.PRIMARY}
              type="button"
              disabled={turningOn}
              onClick={() => void turnOn()}
              data-testid="flow-turn-on"
            >
              {turningOn ? C.turningOn : C.turnOn}
            </Button>
            <Button variant={ButtonVariant.SECONDARY} type="button" onClick={onHome}>
              {C.keepTesting}
            </Button>
          </div>
        </>
      )}
      {problem && (
        <p className="ally-error" role="alert">
          {problem}
        </p>
      )}

      <div className="ally-flow__easy">
        <p id="flow-easy" className="ally-field__label">
          {C.easy}
        </p>
        <div className="ally-flow__scale" role="group" aria-labelledby="flow-easy">
          {[1, 2, 3, 4, 5].map(n => (
            <Button
              key={n}
              variant={ease === n ? ButtonVariant.PRIMARY : ButtonVariant.SECONDARY}
              type="button"
              aria-pressed={ease === n}
              onClick={() => void flow.update({ ease: n })}
            >
              {n}
            </Button>
          ))}
        </div>
        <p className="ally-small">{ease ? C.thanks : C.easyHint}</p>
      </div>

      <Actions onBack={on ? undefined : onBack} primary={C.home} onPrimary={onHome} />
    </section>
  );
};

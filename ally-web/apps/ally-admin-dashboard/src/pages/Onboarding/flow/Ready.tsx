import React, { useRef, useState } from "react";

import {
  useAddAccessEntriesMutation,
  useGetAccessListQuery,
  useGetBotPageQuery,
  usePublishBotDraftMutation,
} from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";

import { FLOW_COPY } from "./copy";
import { Actions, fill } from "./parts";
import { parseEntries } from "../../AssistantHome/sections/WhoMayChat";
import { useChecklistMark } from "../../AssistantHome/useChecklistMark";
import { ACCESS_COPY } from "../../Credits/copy";
import { copyToClipboard } from "../../WhatsAppBot/shared";
import { messageOf } from "../create/logic";
import { Qr } from "../screens/Live";
import { useAdminActionTracking } from "../../../hooks/useAdminAnalytics";

import type { Flow } from "./useFlow";

const C = FLOW_COPY.ready;

/**
 * Who can chat: emails on the assistant's access list, the same list as the home's Who can use
 * it (a phone number is turned away kindly, as there). Enter adds; several can go in at once.
 */
const WhoCanChat: React.FC<{ chatbotId: string }> = ({ chatbotId }) => {
  const A = ACCESS_COPY.add;
  const { data } = useGetAccessListQuery(chatbotId);
  const [add, { isLoading: adding }] = useAddAccessEntriesMutation();
  const [text, setText] = useState("");
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const emails = (data ?? []).filter(e => e.kind === "email");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const { entries, bad, phone } = parseEntries(text, { emailsOnly: true });
    if (phone) return setSaid({ ok: false, text: A.phone });
    if (bad) return setSaid({ ok: false, text: A.invalid(bad) });
    if (!entries.length) return setSaid({ ok: false, text: A.nothing });
    try {
      const out = await add({ id: chatbotId, entries }).unwrap();
      setText("");
      setSaid({ ok: true, text: A.added(out.added, out.skipped) });
    } catch {
      setSaid({ ok: false, text: A.failed });
    }
  };

  return (
    <form
      className="ally-flow__who"
      data-enter="own"
      onSubmit={e => void submit(e)}
      data-testid="flow-who"
    >
      <label className="ally-field__label" htmlFor="flow-who">
        {C.who}
      </label>
      <div className="ally-flow__own">
        <Input
          id="flow-who"
          className="ally-input"
          type="text"
          inputMode="email"
          autoComplete="email"
          value={text}
          placeholder={C.whoPlaceholder}
          onChange={e => setText(e.target.value)}
        />
        <Button variant={ButtonVariant.SECONDARY} type="submit" disabled={adding}>
          {C.whoAdd}
        </Button>
      </div>
      <p className="ally-small">{C.whoHint}</p>
      {said && (
        <p className={said.ok ? "ally-small" : "ally-error"} role={said.ok ? "status" : "alert"}>
          {said.text}
        </p>
      )}
      {emails.length ? (
        <ul className="ally-flow__people" data-testid="flow-people">
          {emails.map(e => (
            <li key={e.id}>{e.value}</li>
          ))}
        </ul>
      ) : (
        <p className="ally-small">{C.whoNone}</p>
      )}
    </form>
  );
};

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
  const { trackAdminAction } = useAdminActionTracking();
  const completed = useRef(false);
  // After a reload, the link is the chat page's own.
  const { data: page } = useGetBotPageQuery(chatbotId, { skip: !flow.state.liveAt });
  const link = published ?? (page?.saved ? page.link : null);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const qr = useRef<HTMLDivElement>(null);
  const markShared = useChecklistMark(chatbotId, true);
  const on = Boolean(link) || Boolean(flow.state.liveAt);
  const access = useGetAccessListQuery(chatbotId, { skip: !on });
  const people = access.data?.length ?? 0;
  const ease = flow.state.ease ?? null;

  const trackCompletion = (action: "turned_on" | "kept_testing") => {
    if (!completed.current) {
      completed.current = true;
      trackAdminAction("onboarding", action);
    }
  };
  const completeAndGoHome = () => {
    trackCompletion(on ? "turned_on" : "kept_testing");
    onHome();
  };

  const turnOn = async () => {
    setProblem(null);
    try {
      const out = await publish({ id: draftId, access: "invite" }).unwrap();
      setLink(out.link);
      void flow.update({ event: "live" });
      trackCompletion("turned_on");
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
      {on ? (
        <>
          <p className="ally-flow__on" role="status">
            {C.onNote}
          </p>
          <WhoCanChat chatbotId={chatbotId} />
          {link && people > 0 && (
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
          )}
        </>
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
            <Button variant={ButtonVariant.SECONDARY} type="button" onClick={completeAndGoHome}>
              {C.keepTesting}
            </Button>
          </div>
        </>
      )}
      {problem && <p className="ally-error" role="alert">{problem}</p>}
      <div className="ally-flow__easy">
        <p id="flow-easy" className="ally-field__label">{C.easy}</p>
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
      <Actions onBack={on ? undefined : onBack} primary={C.home} onPrimary={completeAndGoHome} />
    </section>
  );
};

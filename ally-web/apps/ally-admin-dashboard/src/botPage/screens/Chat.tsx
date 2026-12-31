import { useEffect, useRef, useState } from "react";

import { X } from "lucide-react";

import { Button, Textarea, ToggleChip } from "@ally-ui-mono/design-system";

import { CrisisInfo } from "./Access";
import { LazyMediaView } from "../components/LazyMedia";
import { LazyStartCards } from "../components/LazyStartCards";
import {
  ConfirmationCard,
  ErrorText,
  Feedback,
  PageHeader,
  ReplyPartsView,
  SafetyNotice,
  Sources,
  StepLine,
  StepsDone,
  TapButtons,
  TestOnly,
  TextButton,
  TypingDots,
} from "../components/parts";
import { ReplyText } from "../components/ReplyText";
import { fill, type BotPageCopy } from "../copy";
import { safetyCopy } from "../copy/safety";
import { doingLine, doneLines, shortWhen } from "../liveSteps";
import { WelcomeMediaView } from "../look/LazyWelcomeMedia";
import { AssistantAvatar } from "../look/parts";

import type {
  AnswerFeedback,
  PublicBotPage,
  PublicCitation,
  PublicConfirmation,
  PublicMedia,
  PublicShare,
  PublicStep,
  ReplyParts,
  StatusCode,
  TapButton,
} from "../types";

export interface ChatItem {
  id: string;
  /**
   * `agent_human`: a team member's reply (chunk 11a), shown under their name. `notice`: a line about
   * the chat itself ("Asha from Sunrise Mind has joined the chat").
   */
  role: "user" | "assistant" | "agent_human" | "notice";
  /** Who wrote an `agent_human` reply, as the visitor sees it. */
  sender?: string;
  text: string;
  citations: PublicCitation[];
  /** "Was this helpful?" shows under it (chunk Q2a). */
  rateable?: boolean;
  /** S-168: the rating they gave it before a reload, shown pressed. */
  rating?: "up" | "down";
  /** CP1: a crisis reply, in the fixed crisis style: no picture, no look. */
  crisis?: boolean;
  /** What the assistant did for it (chunk 6b): the collapsed "what I did" line. */
  steps?: PublicStep[];
  /** A booking or change made in it (chunk 6b). */
  confirmation?: PublicConfirmation;
  /** BT1: its chips and cards; only the latest reply's can be tapped. */
  parts?: ReplyParts;
  /**
   * TF1 round 2 (Sahyog N-14): the person's message didn't reach us (offline, or the server was
   * down). Shown as not sent, with Send again; a tap's token goes with it.
   */
  unsent?: { action?: string };
  /** TF1 round 2: it replaced the text streamed in its place, so it appears without rising in. */
  inPlace?: boolean;
  /** UX2 (§8): the memory consent question, its own small card with two buttons. */
  consent?: { yes?: string; no?: string };
  /** MM1: a file from the owner's library, under the reply's bubble. */
  media?: PublicMedia;
}

/** The reply being written: what the agent is doing, and the checked text revealed so far. */
export interface PendingReply {
  status: StatusCode | null;
  text: string;
  /** The step it's on (chunk 6b): a live step, or "reading" until the first one comes. */
  step?: PublicStep | "reading" | null;
  /** Nothing new for a while: "Still working on it…". */
  slow?: boolean;
}

export function Chat({
  page,
  copy,
  messages,
  pending,
  onSend,
  onNewChat,
  busy = false,
  error,
  signedInAs,
  share,
  knownName,
  onForgetName,
  onSignOut,
  returnedDraft,
  statusLine,
  onRate,
  onAskPerson,
  onClose,
  onTap,
  onResend,
}: {
  page: PublicBotPage;
  copy: BotPageCopy;
  messages: ChatItem[];
  pending: PendingReply | null;
  onSend(text: string): void;
  onNewChat(): void;
  busy?: boolean;
  error?: string | null;
  signedInAs?: string | null;
  /** CR4: an invited person's own share (C5-C7); null for visitors, who have none. */
  share?: PublicShare | null;
  /** TF1 round 2 (Saathi B-2): the name the assistant keeps for them, and Remove. */
  knownName?: string | null;
  onForgetName?(): void;
  /** RX1 G2: shown with "Signed in as", for a visitor who proved an email. */
  onSignOut?(): void;
  /** A message that was refused before it was answered, put back in the box to send again. */
  returnedDraft?: { text: string } | null;
  /** Under the name in the header: what the assistant is doing, or how fast it replies. */
  statusLine?: string;
  /** A visitor's rating of one answer (chunk Q2a); without it, no thumbs. */
  onRate?(messageId: string, feedback: AnswerFeedback): void;
  /** "Talk to a person" (chunk 11a); without it, no link (Try it). */
  onAskPerson?(): void;
  /** Close the website widget's panel (chunk 13); without it, no button. */
  onClose?(): void;
  /** BT1: a chip or a card's button was tapped; without it, no chips or buttons. */
  onTap?(button: TapButton): void;
  /** TF1 round 2 (Sahyog N-14): Send again on a message that didn't reach us. */
  onResend?(item: ChatItem): void;
}) {
  const lastAssistantId = [...messages].reverse().find(m => m.role === "assistant")?.id;
  const { branding } = page;
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const tooLong = draft.length > page.maxMessageChars;

  // A refused message comes back to the box (state adjusted during render, not in an effect).
  const [seenReturned, setSeenReturned] = useState(returnedDraft);
  if (returnedDraft !== seenReturned) {
    setSeenReturned(returnedDraft);
    if (returnedDraft) setDraft(returnedDraft.text);
  }

  useEffect(() => {
    // SV3-E27: nothing to follow yet; the greeting stays at the top.
    if (!messages.length && !pending) return;
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length, pending?.text, pending?.status]);

  const send = (text: string) => {
    const value = text.trim();
    if (!value || busy || value.length > page.maxMessageChars) return;
    onSend(value);
    setDraft("");
  };

  // The header says what the assistant is doing while it works, else where its answers come from.
  // The organisation name: the page title is often a question ("Questions about X?"), so it is the fallback.
  const business = branding.assistantName || branding.title;
  // With start cards leading, only a couple of questions follow them, quieter.
  // The owner can take "Talk to a person" off the cards; the button under the form stays.
  const personCard = page.startPerson !== false ? onAskPerson : undefined;
  const withCards = (page.startCards?.length ?? 0) > 0 || Boolean(personCard);
  const questions = withCards
    ? page.suggestedQuestions.slice(0, QUESTIONS_WITH_CARDS)
    : page.suggestedQuestions;
  // The step line (chunk 6b) while it works, before any text: never once the reply shows.
  const stepText =
    pending && !pending.text && pending.step
      ? pending.slow
        ? copy.steps.doing.slow
        : doingLine(pending.step, copy, business)
      : null;
  const status = pending
    ? pending.text
      ? copy.chat.typing
      : copy.chat.status[pending.status ?? "thinking"]
    : (statusLine ??
      fill(copy.chat.headerIdle, { name: branding.assistantName || branding.title }));

  return (
    <div className="bp-chat">
      <PageHeader branding={branding} subtitle={status}>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            // TF1 round 2: a new chat starts with an empty box, and works while a reply is pending.
            setDraft("");
            onNewChat();
          }}
          disabled={(busy && !pending) || (!messages.length && !pending)}
        >
          {copy.chat.newChat}
        </Button>
        {onClose && (
          <Button
            variant="ghost"
            size="md"
            iconOnly
            icon={<X aria-hidden="true" size={20} />}
            aria-label={copy.embed.close}
            onClick={onClose}
          />
        )}
      </PageHeader>
      {signedInAs && (
        <p className="bp-signed-in">
          <span>{fill(copy.chat.signedInAs, { email: signedInAs })}</span>
          {onSignOut && (
            <>
              {" · "}
              <TextButton onClick={onSignOut}>{copy.chat.signOut}</TextButton>
            </>
          )}
        </p>
      )}
      {share && <ShareLine share={share} copy={copy} />}
      {knownName && onForgetName && (
        <p className="bp-signed-in" data-testid="bp-known-name">
          {fill(copy.chat.yourName, { name: knownName })} ·{" "}
          <span className="bp-link">
            <Button variant="link" size="sm" onClick={onForgetName}>
              {copy.chat.removeName}
            </Button>
          </span>
        </p>
      )}

      <main className="bp-thread" aria-live="polite" aria-relevant="additions">
        {/* CP1: crisis information above the conversation on every look, in its fixed style. A
            compact line (not a helpline) sits small under the message box instead, always shown. */}
        {!page.crisis?.compact && <CrisisInfo copy={copy} crisis={page.crisis} invited={false} />}
        <SafetyNotice
          notice={page.notice}
          disclaimer={page.disclaimer}
          label={safetyCopy(copy).noticeLabel}
        />
        <ol className="bp-messages">
          {page.branding.welcome && !messages.length && !pending && (
            <li className="bp-msg ally-rise">
              <div className="bp-reply-row">
                <AssistantAvatar branding={branding} />
                <p className="bp-bubble bp-bubble--assistant">{page.branding.welcome}</p>
              </div>
            </li>
          )}
          {branding.look?.welcomeMedia && !messages.length && !pending && (
            <li className="bp-msg ally-rise">
              <WelcomeMediaView media={branding.look.welcomeMedia} copy={copy} />
            </li>
          )}
          {messages.map(m =>
            m.role === "notice" ? (
              <li key={m.id} className="bp-msg bp-notice" role="status">
                {m.text}
              </li>
            ) : m.role === "agent_human" ? (
              <li key={m.id} className="bp-msg ally-rise">
                <p className="bp-sender">{m.sender}</p>
                <div className="bp-bubble bp-bubble--assistant bp-bubble--person">
                  <span className="ally-sr-only">{m.sender}: </span>
                  {m.text}
                </div>
              </li>
            ) : m.role === "user" ? (
              <li key={m.id} className="bp-msg bp-msg--user ally-rise">
                <p className={`bp-bubble bp-bubble--user${m.unsent ? " bp-bubble--unsent" : ""}`}>
                  <span className="ally-sr-only">{copy.chat.you}: </span>
                  {m.text}
                </p>
                {m.unsent && (
                  <p className="bp-unsent" data-testid="bp-unsent">
                    {copy.chat.notSent}
                    {onResend && (
                      <>
                        {" · "}
                        <span className="bp-link">
                          <Button
                            variant="link"
                            size="sm"
                            onClick={() => {
                              // Its words were put back in the box: they go with it.
                              if (draft.trim() === m.text.trim()) setDraft("");
                              onResend(m);
                            }}
                            disabled={busy}
                          >
                            {copy.chat.sendAgain}
                          </Button>
                        </span>
                      </>
                    )}
                  </p>
                )}
              </li>
            ) : (
              <li
                key={m.id}
                className={m.inPlace ? "bp-msg" : "bp-msg ally-rise"}
                data-testid={m.inPlace ? "bp-reply-in-place" : undefined}
              >
                {m.consent ? (
                  <div className="bp-card bp-consent" data-testid="bp-consent">
                    <p className="bp-consent__text">
                      <span className="ally-sr-only">{branding.assistantName}: </span>
                      {m.text}
                    </p>
                    {/* FX1 N27: a notice ("memory is on") has no Yes / No to tap. */}
                    {m.id === lastAssistantId && m.consent.yes && m.consent.no && (
                      <div className="bp-consent__actions">
                        {[m.consent.yes, m.consent.no].map(answer => (
                          <Button
                            key={answer}
                            variant="secondary"
                            disabled={busy}
                            onClick={() => onSend(answer)}
                          >
                            {answer}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : m.crisis ? (
                  // CP1: a crisis reply keeps the fixed crisis style: no picture, no look.
                  <div className="bp-bubble bp-bubble--crisis" data-testid="bp-crisis-reply">
                    <span className="ally-sr-only">{branding.assistantName}: </span>
                    {m.text}
                  </div>
                ) : (
                  <div className="bp-reply-row">
                    <AssistantAvatar branding={branding} />
                    <div className="bp-bubble bp-bubble--assistant">
                      <span className="ally-sr-only">{branding.assistantName}: </span>
                      <ReplyText text={m.text} />
                    </div>
                  </div>
                )}
                {m.media && <LazyMediaView media={m.media} copy={copy} />}
                {m.confirmation && (
                  <ConfirmationCard
                    confirmation={m.confirmation}
                    copy={copy}
                    when={shortWhen(m.confirmation.title)}
                  >
                    {m.parts?.done && onTap && (
                      <>
                        <TapButtons
                          buttons={m.parts.done.buttons}
                          active={m.id === lastAssistantId && !busy}
                          onTap={onTap}
                        />
                        <TestOnly text={m.parts.done.testOnly} />
                      </>
                    )}
                  </ConfirmationCard>
                )}
                {m.parts && onTap && (
                  <ReplyPartsView
                    parts={m.parts}
                    active={m.id === lastAssistantId && !busy}
                    onTap={onTap}
                  />
                )}
                <Sources citations={m.citations} copy={copy} />
                {m.steps && m.steps.length > 0 && (
                  <StepsDone lines={doneLines(m.steps, copy, business)} copy={copy} />
                )}
                {m.rateable && onRate && (
                  <Feedback
                    copy={copy}
                    rated={m.rating}
                    onRate={feedback => onRate(m.id, feedback)}
                  />
                )}
              </li>
            ),
          )}
          {pending && (
            <li className="bp-msg">
              <div className="bp-bubble bp-bubble--assistant">
                {pending.text ? (
                  <ReplyText
                    text={pending.text}
                    trailing={<span aria-hidden="true" className="ally-caret" />}
                  />
                ) : stepText ? (
                  <StepLine text={stepText} />
                ) : (
                  <TypingDots label={copy.chat.status[pending.status ?? "thinking"]} />
                )}
              </div>
            </li>
          )}
        </ol>
        <div ref={endRef} />
        {/* SV3-E27: before the first message these scroll with the greeting, so a phone shows the
            greeting and AI notice first instead of squeezing the thread to nothing. */}
        {!messages.length && !pending && (
          <div className="bp-thread__start" data-testid="bp-thread-start">
            {(page.languageChoice?.length ?? 0) > 0 && (
              <div className="bp-suggested" data-testid="language-choice">
                <div className="ally-chips">
                  {page.languageChoice!.map(c => (
                    <Button
                      key={c.label}
                      variant="secondary"
                      size="sm"
                      lang={c.label === "हिंदी" ? "hi" : "en"}
                      onClick={() => send(c.text)}
                      disabled={busy}
                    >
                      {c.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <LazyStartCards
              cards={page.startCards ?? []}
              copy={copy}
              business={business}
              busy={busy}
              onSend={send}
              onAskPerson={personCard}
            />
            {page.suggestedQuestions.length > 0 && (
              <div className={withCards ? "bp-suggested bp-suggested--quiet" : "bp-suggested"}>
                {withCards ? (
                  <p className="bp-suggested__label">{copy.chat.start.orAsk}</p>
                ) : (
                  <p className="ally-sr-only">{copy.chat.suggested}</p>
                )}
                <div className="ally-chips" role="group" aria-label={copy.look.suggested}>
                  {questions.map(q => (
                    <ToggleChip key={q} outline onClick={() => send(q)} disabled={busy}>
                      {q}
                    </ToggleChip>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <p role="status" aria-live="polite" className="ally-sr-only">
        {stepText ??
          (pending && !pending.text && pending.status ? copy.chat.status[pending.status] : "")}
      </p>

      <form
        className="bp-composer"
        onSubmit={e => {
          e.preventDefault();
          send(draft);
        }}
      >
        <ErrorText>{error}</ErrorText>
        <div className="bp-composer__box">
          <label htmlFor="bp-message" className="ally-sr-only">
            {copy.chat.inputLabel}
          </label>
          <Textarea
            id="bp-message"
            rows={1}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
            placeholder={copy.chat.placeholder}
            aria-invalid={tooLong || undefined}
            aria-describedby="bp-count"
          />
          <span className="bp-send">
            <Button
              type="submit"
              iconOnly
              aria-label={copy.chat.send}
              disabled={busy || !draft.trim() || tooLong}
              icon={
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  aria-hidden="true"
                >
                  <path d="M12 19V5M6 11l6-6 6 6" />
                </svg>
              }
            />
          </span>
        </div>
        <p id="bp-count" className="bp-count" data-over={tooLong}>
          {draft.length > page.maxMessageChars * 0.8
            ? fill(copy.chat.tooLong, { count: draft.length, max: page.maxMessageChars })
            : ""}
        </p>
        {onAskPerson && !(personCard && !messages.length && !pending) && (
          <div className="bp-ask-person">
            <Button variant="link" size="sm" onClick={onAskPerson} disabled={busy}>
              {copy.chat.talkToPerson}
            </Button>
          </div>
        )}
      </form>
      {page.crisis?.compact && (
        <CrisisInfo copy={copy} crisis={page.crisis} invited={false} quiet />
      )}
    </div>
  );
}

/** How many suggested questions follow the start cards. */
const QUESTIONS_WITH_CARDS = 2;

/** Under this many percent left, the bar turns amber (TEXTS-CR4, decided 4 Dec). */
const SHARE_LOW_PCT = 20;

/**
 * CR4 (C5-C7): an invited person's own share, small under the header, as a percentage with a thin
 * bar beside it. Never dollars. Used up, the line becomes C1's sentence (without crisis lines: the
 * reply that stopped them carried those).
 */
export function ShareLine({ share, copy }: { share: PublicShare; copy: BotPageCopy }) {
  const t = copy.chat.share;
  if (share.usedUp) {
    return (
      <p className="bp-signed-in bp-share" data-testid="bp-share" data-state="used-up">
        {fill(t.usedUp, { organisation: share.organisation })}
      </p>
    );
  }
  const left = Math.min(100, Math.max(0, Number(share.pctLeft) || 0));
  // Shehbaz, 28 Dec (replaces S-157): an invited person always sees how much is left, so the bar
  // is never missing; it turns amber under 20%.
  const low = left < SHARE_LOW_PCT;
  const text = left > 0 && left < 1 ? t.underOne : fill(t.left, { pct: Math.floor(left) });
  return (
    <p className="bp-signed-in bp-share" data-testid="bp-share" data-state={low ? "low" : "ok"}>
      <span
        className="bp-share__bar"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(left)}
        aria-valuetext={text}
        aria-label={text}
        data-testid="bp-share-bar"
      >
        <span
          className={`bp-share__fill${low ? " bp-share__fill--low" : ""}`}
          style={{ width: `${left}%` }}
        />
      </span>
      <span data-testid="bp-share-text">{text}</span>
    </p>
  );
}

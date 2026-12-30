import { createContext, useContext, useEffect, useRef, useState } from "react";

import { ThumbsDown, ThumbsUp } from "lucide-react";

import { Button, Input, type ButtonProps } from "@ally-ui-mono/design-system";

// By path: the bot page imports only self-contained modules (see eslint.config.mjs).
import { AssistantAvatar } from "../look/parts";
import { initials } from "../theme";

import type { BotPageCopy } from "../copy";
import type {
  AnswerFeedback,
  BotPageBranding,
  PartCard,
  PublicCitation,
  PublicConfirmation,
  ReplyParts,
  TapButton,
} from "../types";

/**
 * Whether a screen's heading takes focus when it appears. Off in the dashboard's live preview, so
 * the preview never pulls focus away from the form the owner is typing in.
 */
export const FocusHeadings = createContext(true);

/** A screen's heading, focused when the screen appears so screen readers announce it. */
export function ScreenHeading({
  children,
  className = "",
  id,
}: {
  children: string;
  className?: string;
  id?: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const focus = useContext(FocusHeadings);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <h1 ref={ref} id={id} tabIndex={-1} className={`ally-display bp-heading ${className}`}>
      {children}
    </h1>
  );
}

/** The page's logo, or (without one) the assistant's initials in the brand colour. */
export function LogoMark({ branding }: { branding: BotPageBranding }) {
  const logo = branding.look?.logo;
  if (logo || branding.logoUrl) {
    return (
      <img
        src={logo?.src ?? branding.logoUrl ?? ""}
        srcSet={logo?.srcset || undefined}
        sizes="72px"
        alt=""
      />
    );
  }
  return (
    <span className="bp-initials" aria-hidden="true">
      {initials(branding.assistantName)}
    </span>
  );
}

/** The chat's avatar: the assistant's picture (CP1), or the orb in the brand colour. */
export function Avatar({ branding, size = 40 }: { branding?: BotPageBranding; size?: number }) {
  if (branding?.look?.avatar) return <AssistantAvatar branding={branding} size={size} />;
  return (
    <span
      aria-hidden="true"
      data-working="false"
      className="ally-orb ally-breathe"
      style={{ width: size, height: size }}
    />
  );
}

/**
 * The bar at the top of every screen after the cover: the orb (or the owner's picture), the
 * page's name and a status line.
 */
export function PageHeader({
  branding,
  subtitle,
  children,
}: {
  branding: BotPageBranding;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  // CP1: the cover as a slim band behind the top bar, under a fixed dark layer (white text on it
  // reads at least 5.3:1 over any picture).
  const cover = branding.look?.cover;
  return (
    <header
      className={cover ? "bp-header bp-header--cover" : "bp-header"}
      style={cover ? { backgroundImage: `url("${cover.src}")` } : undefined}
    >
      <Avatar branding={branding} />
      <div className="bp-header__text">
        <p className="bp-header__name">{branding.assistantName || branding.title}</p>
        {subtitle && (
          <p className="bp-header__status" aria-live="polite">
            {subtitle}
          </p>
        )}
      </div>
      {children}
    </header>
  );
}

export function TypingDots({ label }: { label: string }) {
  return (
    <span className="bp-dots" role="img" aria-label={label}>
      <span />
      <span />
      <span />
    </span>
  );
}

const DocIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <path d="M14 3H6v18h12V7z" />
    <path d="M14 3v4h4" />
  </svg>
);

/** Where an answer came from, once, as chips under it. */
export function Sources({ citations, copy }: { citations: PublicCitation[]; copy: BotPageCopy }) {
  if (!citations.length) return null;
  return (
    <div>
      <p className="ally-sr-only">{copy.chat.sources}</p>
      <ul className="bp-sources">
        {citations.map(c => (
          <li key={`${c.title}${c.pages ?? ""}`}>
            {c.url ? (
              <a className="bp-source" href={c.url} target="_blank" rel="noopener noreferrer">
                <DocIcon />
                {c.title}
                {c.pages ? `, ${c.pages}` : ""}
              </a>
            ) : (
              <span className="bp-source">
                <DocIcon />
                {c.title}
                {c.pages ? `, ${c.pages}` : ""}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const REASONS = ["wrong_info", "not_answered", "other"] as const;

/**
 * "Was this helpful?" under one answer (chunk Q2a): thumbs up or down, changeable. A thumbs down
 * asks "What was wrong?" (three reasons and an optional note, or Skip), then thanks them.
 */
export function Feedback({
  copy,
  rated,
  onRate,
}: {
  copy: BotPageCopy;
  /** S-168: the rating they gave before a reload, shown pressed; nothing is sent again. */
  rated?: "up" | "down";
  onRate(feedback: AnswerFeedback): void;
}) {
  const t = copy.chat.feedback;
  const [rating, setRating] = useState<"up" | "down" | null>(rated ?? null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<AnswerFeedback["reason"]>();
  const [note, setNote] = useState("");
  const [thanked, setThanked] = useState(false);

  const rate = (next: "up" | "down") => {
    setRating(next);
    setThanked(false);
    if (next === "up") {
      setAsking(false);
      onRate({ rating: "up" });
      setThanked(true);
    } else {
      onRate({ rating: "down" });
      setAsking(true);
    }
  };

  const finish = (send: boolean) => {
    if (send && (reason || note.trim())) {
      onRate({ rating: "down", reason, note: note.trim() || undefined });
    }
    setAsking(false);
    setThanked(true);
  };

  return (
    <div className="bp-feedback" data-testid="answer-feedback">
      <div className="bp-feedback__row">
        <span className="bp-feedback__question">{t.question}</span>
        <Button
          variant={rating === "up" ? "primary" : "secondary"}
          size="sm"
          iconOnly
          icon={<ThumbsUp aria-hidden="true" size={16} />}
          aria-label={t.up}
          aria-pressed={rating === "up"}
          onClick={() => rate("up")}
        />
        <Button
          variant={rating === "down" ? "primary" : "secondary"}
          size="sm"
          iconOnly
          icon={<ThumbsDown aria-hidden="true" size={16} />}
          aria-label={t.down}
          aria-pressed={rating === "down"}
          onClick={() => rate("down")}
        />
      </div>
      {asking && (
        <div className="bp-feedback__form" role="group" aria-label={t.whatWrong}>
          <p className="bp-feedback__question">{t.whatWrong}</p>
          <div className="bp-feedback__reasons">
            {REASONS.map(id => (
              <Button
                key={id}
                variant={reason === id ? "primary" : "secondary"}
                size="sm"
                aria-pressed={reason === id}
                onClick={() => setReason(id)}
              >
                {t.reasons[id]}
              </Button>
            ))}
          </div>
          <Input
            aria-label={t.notePlaceholder}
            placeholder={t.notePlaceholder}
            maxLength={300}
            value={note}
            onChange={event => setNote(event.target.value)}
          />
          <div className="bp-feedback__actions">
            <Button variant="secondary" size="sm" onClick={() => finish(true)}>
              {t.send}
            </Button>
            <Button variant="link" size="sm" onClick={() => finish(false)}>
              {t.skip}
            </Button>
          </div>
        </div>
      )}
      {thanked && (
        <p className="bp-feedback__thanks" role="status">
          {t.thanks}
        </p>
      )}
    </div>
  );
}

export function PrimaryButton(
  props: Omit<ButtonProps, "variant" | "size" | "className" | "style">,
) {
  return <Button variant="primary" {...props} />;
}

export function TextButton(props: Omit<ButtonProps, "variant" | "size" | "className" | "style">) {
  return <Button variant="ghost" {...props} />;
}

/** An error the visitor can read, announced as it appears. */
export function ErrorText({ children }: { children?: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="bp-error">
      {children}
    </p>
  );
}

/** Stage 7: only "Powered by"; the footer link is retired. */
export function Footer({ copy }: { branding?: BotPageBranding; copy: BotPageCopy }) {
  return (
    <footer className="bp-footer">
      <span>{copy.poweredBy}</span>
    </footer>
  );
}

/** The step the assistant is on (chunk 6b): one calm line with a small moving mark. */
export function StepLine({ text }: { text: string }) {
  return (
    <span className="bp-step" data-testid="live-step" aria-hidden="true">
      <span className="bp-step__mark" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

const CheckIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    aria-hidden="true"
  >
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/**
 * What the assistant did for a reply (chunk 6b): one quiet line ("Checked free times · Booked Thu
 * 19 Nov, 11:00") that opens to the list of steps.
 */
export function StepsDone({ lines, copy }: { lines: string[]; copy: BotPageCopy }) {
  const [open, setOpen] = useState(false);
  if (!lines.length) return null;
  return (
    <div className="bp-done" data-testid="steps-done">
      <button
        type="button"
        className="bp-done__toggle"
        aria-expanded={open}
        // UX2 (§8): the label is the button's name, not hidden text, so copying the chat (or
        // reading it as text) doesn't pick up "Show what I did:".
        aria-label={`${open ? copy.steps.hide : copy.steps.show}: ${lines.join(" · ")}`}
        onClick={() => setOpen(o => !o)}
      >
        <span aria-hidden="true">{lines.join(" · ")}</span>
      </button>
      {open && (
        <ul className="bp-done__list">
          {lines.map(text => (
            <li key={text}>
              <CheckIcon />
              {text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A booking or change made in a reply (chunk 6b), from the stored record. */
export function ConfirmationCard({
  confirmation,
  copy,
  when,
  children,
}: {
  confirmation: PublicConfirmation;
  copy: BotPageCopy;
  when: string;
  /** BT1: Cancel and Move, and Try it's "Test only, not saved". */
  children?: React.ReactNode;
}) {
  return (
    <section className="bp-card" data-testid="confirmation-card" aria-label={confirmation.list}>
      <p className="bp-card__what" data-action={confirmation.action}>
        <CheckIcon />
        {confirmation.headline
          ? copy.steps.headline[confirmation.headline]
          : copy.steps.card[confirmation.action]}{" "}
        · {confirmation.list}
      </p>
      <p className="bp-card__when">{when}</p>
      {confirmation.details.length > 0 && (
        <dl className="bp-card__details">
          {confirmation.details.map(d => (
            <div key={d.label}>
              <dt>{d.label}</dt>
              <dd>{d.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </section>
  );
}

/**
 * The buttons a card carries (BT1): Confirm is the primary one. Every label is the
 * server's fixed text; a tap sends the label as the person's message with the button's token.
 */
export function TapButtons({
  buttons,
  active,
  onTap,
}: {
  buttons: TapButton[];
  active: boolean;
  onTap(button: TapButton): void;
}) {
  if (!buttons.length) return null;
  return (
    <div className="bp-card__actions">
      {buttons.map((b, i) => (
        <Button
          key={b.token}
          // Only Confirm is the main button; Cancel is never pushed.
          variant={i === 0 && b.kind === "confirm" ? "primary" : "secondary"}
          data-kind={b.kind}
          disabled={!active}
          onClick={() => onTap(b)}
        >
          {b.label}
        </Button>
      ))}
    </div>
  );
}

/** One entry as a card (BT1): its title, then its details. */
export function PartCardView({
  card,
  testId,
  children,
}: {
  card: PartCard;
  testId: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="bp-card" data-testid={testId} aria-label={card.list}>
      <p className="bp-card__what">{card.list}</p>
      <p className="bp-card__when">{card.title}</p>
      {card.details.length > 0 && (
        <dl className="bp-card__details">
          {card.details.map(d => (
            <div key={`${d.label}:${d.value}`}>
              <dt>{d.label}</dt>
              <dd>{d.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </section>
  );
}

/** Try it's mark on a card: nothing a test chat confirms is saved. */
export function TestOnly({ text }: { text?: string }) {
  return text ? (
    <p className="bp-card__test" data-testid="test-only">
      {text}
    </p>
  ) : null;
}

/**
 * What a reply carries beside its text (BT1), built by the server from what the assistant looked
 * up or is about to write, never from its words: a card to confirm, chips to choose from, one
 * entry's card, or up to 3 next questions. Only the latest reply's buttons can be tapped.
 */
export function ReplyPartsView({
  parts,
  active,
  onTap,
}: {
  parts: ReplyParts;
  active: boolean;
  onTap(button: TapButton): void;
}) {
  return (
    <>
      {parts.offer && (
        <PartCardView card={parts.offer.card} testId="offer-card">
          <TapButtons buttons={parts.offer.buttons} active={active} onTap={onTap} />
          <TestOnly text={parts.offer.testOnly} />
        </PartCardView>
      )}
      {parts.entry && <PartCardView card={parts.entry} testId="entry-card" />}
      {parts.choices && parts.choices.options.length > 0 && (
        <div
          className="bp-choices"
          role="group"
          aria-label={parts.choices.list}
          data-testid="choices"
        >
          {parts.choices.options.map(b => (
            <button
              key={b.token}
              type="button"
              className="bp-pill ally-press"
              disabled={!active}
              onClick={() => onTap(b)}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}
      {parts.suggestions && parts.suggestions.length > 0 && (
        <div className="ally-chips bp-next" data-testid="suggestions">
          {parts.suggestions.map(b => (
            <button
              key={b.token}
              type="button"
              className="ally-chip ally-press"
              disabled={!active}
              onClick={() => onTap(b)}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** The fixed "an AI and people may read this chat" notice and the pack's disclaimer (always shown, never dismissed). */
export function SafetyNotice({
  notice,
  disclaimer,
  label,
}: {
  notice?: string | null;
  disclaimer?: string | null;
  label: string;
}) {
  if (!notice?.trim() && !disclaimer?.trim()) return null;
  return (
    <section className="bp-safety" aria-label={label} data-testid="bp-safety-notice">
      {notice?.trim() && <p className="bp-safety__notice">{notice}</p>}
      {disclaimer?.trim() && <p className="bp-safety__disclaimer">{disclaimer}</p>}
    </section>
  );
}

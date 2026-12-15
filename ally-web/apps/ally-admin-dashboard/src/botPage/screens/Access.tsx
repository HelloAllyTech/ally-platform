import { useEffect, useState } from "react";

import { Input } from "../../components/v2/core/Input";
import {
  ErrorText,
  PageHeader,
  PrimaryButton,
  ScreenHeading,
  TextButton,
} from "../components/parts";
import { fill, type BotPageCopy } from "../copy";

import type { BotPageBranding, PublicBotPage } from "../types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_AFTER_SECONDS = 30;

/**
 * Crisis information for every visitor, before any code is requested (stage 6): the chatbot's own
 * numbers first when the public view has them, then the findahelpline.com link. It says nothing
 * about who is on the invite list: the invited line (TF1 F17) is the same for
 * everyone, and nothing here changes with the address typed.
 */
/** The national numbers on the compact line (UX2 stop 2): emergency, and Tele-MANAS. */
const URGENT_NUMBERS = ["112", "14416"];

/**
 * FIX-14DEC 3 (UI6): the numbers in "You can call 112, Tele-MANAS 14416, +91 …" are links that
 * dial on a phone. The words are kept as they are; only a run of digits (with spaces, dashes or a
 * leading +) of three or more becomes a `tel:` link.
 */
const PHONE = /\+?\d[\d\s-]*\d/g;
export function callable(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(PHONE)) {
    const digits = m[0].replace(/[^\d+]/g, "");
    if (digits.replace("+", "").length < 3) continue;
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(
      <a key={at} href={`tel:${digits}`} className="bp-tel">
        {m[0]}
      </a>,
    );
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function CrisisInfo({
  copy,
  crisis,
  invited = true,
  full = false,
  quiet = false,
}: {
  copy: BotPageCopy;
  crisis?: PublicBotPage["crisis"];
  /** The "if you were invited…" line: sign-in screens only. */
  invited?: boolean;
  /** Always the full block (error screens), whatever the assistant is. */
  full?: boolean;
  /** The compact line drawn small, without its box: under the chat's message box. */
  quiet?: boolean;
}) {
  const numbers = crisis?.numbers?.trim();
  const url = crisis?.helplineUrl?.trim() || copy.crisis.linkUrl;
  // UX2 stop 2 (approved 28 Nov): assistants that aren't helplines show one compact line, with
  // the full block one tap away; helplines and error screens show the full block. Never hidden.
  const compact = !full && crisis?.compact === true;
  const block = (
    <>
      <p id="bp-crisis-title" className="ally-body" style={{ margin: 0, fontWeight: 600 }}>
        {copy.crisis.title}
      </p>
      {numbers ? (
        <p className="ally-body" style={{ margin: 0 }} data-testid="bp-crisis-numbers">
          {callable(fill(copy.crisis.numbers, { numbers }))}
        </p>
      ) : (
        // TF1 round 2 (Saathi B-9): with no assistant to name (a link that doesn't exist), the
        // general line, so no screen is ever without a number to call.
        <p className="ally-body" style={{ margin: 0 }} data-testid="bp-crisis-emergency">
          {callable(copy.crisis.emergency)}
        </p>
      )}
      <p className="ally-body" style={{ margin: 0 }}>
        <a href={url} target="_blank" rel="noopener noreferrer">
          {copy.crisis.link}
        </a>
      </p>
    </>
  );
  return (
    <aside
      // CP1: one fixed style on every look; no preset, colour, font or cover reads into it.
      className={compact && quiet ? "bp-stack bp-crisis bp-crisis--quiet" : "bp-stack bp-crisis"}
      aria-label={copy.crisis.title}
      data-testid="bp-crisis-info"
      data-compact={compact ? "true" : undefined}
    >
      {compact ? (
        <>
          <p
            className="ally-body bp-crisis-line"
            style={{ margin: 0 }}
            data-testid="bp-crisis-line"
          >
            <strong>{copy.crisis.urgent}</strong>{" "}
            {URGENT_NUMBERS.map((n, i) => (
              <span key={n}>
                {i > 0 && " · "}
                <a href={`tel:${n}`}>{n}</a>
              </span>
            ))}
          </p>
          <details className="bp-crisis-more" data-testid="bp-crisis-more">
            <summary className="bp-small">{copy.crisis.moreHelp}</summary>
            <div className="bp-stack">{block}</div>
          </details>
        </>
      ) : (
        block
      )}
      {invited && (
        <p className="bp-small bp-muted" style={{ margin: 0 }} data-testid="bp-invited-line">
          {copy.crisis.invited}
        </p>
      )}
    </aside>
  );
}

export function AccessEmail({
  branding,
  copy,
  crisis,
  onSubmit,
  busy = false,
  error,
  initialEmail = "",
  whatsapp,
}: {
  branding: BotPageBranding;
  copy: BotPageCopy;
  crisis?: PublicBotPage["crisis"];
  onSubmit(email: string): void;
  busy?: boolean;
  error?: string | null;
  initialEmail?: string;
  /**
   * WA-C §4: "Continue with WhatsApp" for people invited by phone, and "Chat on WhatsApp instead"
   * when the assistant has its own number.
   */
  whatsapp?: { onContinue?: () => void; chatLink?: string | null };
}) {
  const [email, setEmail] = useState(initialEmail);
  const [invalid, setInvalid] = useState(false);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = email.trim();
    if (!EMAIL.test(value)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onSubmit(value);
  };
  return (
    <div className="bp-screen">
      <PageHeader branding={branding} />
      <form onSubmit={submit} className="bp-pad bp-stack bp-grow ally-slide" noValidate>
        <CrisisInfo copy={copy} crisis={crisis} />
        {whatsapp?.onContinue && (
          <>
            <PrimaryButton
              onClick={whatsapp.onContinue}
              disabled={busy}
              data-testid="bp-wa-continue"
            >
              {copy.access.whatsappContinue}
            </PrimaryButton>
            <p className="bp-small bp-muted" style={{ margin: 0 }}>
              {copy.access.whatsappOr}
            </p>
          </>
        )}
        <ScreenHeading>{copy.access.emailTitle}</ScreenHeading>
        <p className="ally-body bp-muted" style={{ margin: 0 }}>
          {copy.access.emailHelp}
        </p>
        <label htmlFor="bp-email" className="bp-label">
          {copy.access.emailLabel}
        </label>
        <Input
          id="bp-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder={copy.access.emailPlaceholder}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? "bp-email-error" : undefined}
        />
        {invalid && (
          <p id="bp-email-error" className="bp-error">
            {copy.access.invalidEmail}
          </p>
        )}
        <PrimaryButton type="submit" disabled={busy}>
          {busy ? copy.loading : copy.access.sendCode}
        </PrimaryButton>
        <ErrorText>{error}</ErrorText>
        {whatsapp?.chatLink && (
          <a
            className="ally-btn ally-btn--ghost"
            href={whatsapp.chatLink}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="bp-wa-chat"
          >
            {copy.access.chatOnWhatsApp}
          </a>
        )}
      </form>
    </div>
  );
}

/**
 * WA-C §4: while the person sends "Verify my number · CODE" in WhatsApp. The page asks every 2
 * seconds and moves on by itself; "Open WhatsApp" opens it again if it didn't open.
 */
export function AccessWhatsApp({
  branding,
  copy,
  crisis,
  link,
  expired,
  signedIn,
  onRestart,
  onUseEmail,
}: {
  branding: BotPageBranding;
  copy: BotPageCopy;
  crisis?: PublicBotPage["crisis"];
  link: string;
  expired: boolean;
  /** "You're in, Rohan", shown for a moment before the page moves on. */
  signedIn?: string;
  onRestart(): void;
  onUseEmail(): void;
}) {
  return (
    <div className="bp-screen">
      <PageHeader branding={branding} />
      <div className="bp-pad bp-stack bp-grow ally-slide" data-testid="bp-wa-waiting">
        <ScreenHeading>{copy.access.whatsappTitle}</ScreenHeading>
        <p className="ally-body bp-muted" style={{ margin: 0 }}>
          {copy.access.whatsappHelp}
        </p>
        {signedIn ? (
          <p
            className="ally-body"
            role="status"
            style={{ margin: 0, fontWeight: 600 }}
            data-testid="bp-wa-in"
          >
            {signedIn}
          </p>
        ) : expired ? (
          <>
            <p role="alert" className="bp-error">
              {copy.access.whatsappExpired}
            </p>
            <PrimaryButton onClick={onRestart}>{copy.access.whatsappContinue}</PrimaryButton>
          </>
        ) : (
          <>
            <a
              className="ally-btn ally-btn--primary ally-press"
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="bp-wa-open"
            >
              {copy.access.whatsappOpen}
            </a>
            <p className="bp-small bp-muted" role="status" style={{ margin: 0 }}>
              {copy.access.whatsappWaiting}
            </p>
          </>
        )}
        <div className="bp-links">
          <TextButton onClick={onUseEmail}>{copy.access.whatsappUseEmail}</TextButton>
        </div>
      </div>
      <CrisisInfo copy={copy} crisis={crisis} />
    </div>
  );
}

export function AccessCode({
  branding,
  copy,
  email,
  onSubmit,
  onResend,
  onChangeEmail,
  busy = false,
  error,
  crisis,
}: {
  branding: BotPageBranding;
  copy: BotPageCopy;
  /** TF1 round 2 (Saathi B-9): the crisis information stays on the code screen too. */
  crisis?: PublicBotPage["crisis"];
  email: string;
  onSubmit(code: string): void;
  onResend(): void;
  onChangeEmail(): void;
  busy?: boolean;
  error?: string | null;
}) {
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(RESEND_AFTER_SECONDS);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (/^\d{6}$/.test(code)) onSubmit(code);
  };
  return (
    <div className="bp-screen">
      <PageHeader branding={branding} />
      <form onSubmit={submit} className="bp-pad bp-stack bp-grow ally-slide">
        <ScreenHeading>{copy.access.codeTitle}</ScreenHeading>
        <p className="ally-body bp-muted" style={{ margin: 0 }}>
          {fill(copy.access.codeHelp, { email })}
        </p>
        <label htmlFor="bp-code" className="bp-label">
          {copy.access.codeLabel}
        </label>
        <Input
          id="bp-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          value={code}
          onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className="bp-code"
        />
        <PrimaryButton type="submit" disabled={busy || code.length !== 6}>
          {busy ? copy.loading : copy.access.verify}
        </PrimaryButton>
        <ErrorText>{error}</ErrorText>
        <p className="bp-small bp-muted" style={{ margin: 0 }}>
          {copy.access.noCode}
        </p>
        <div className="bp-links">
          <TextButton
            onClick={() => {
              setWait(RESEND_AFTER_SECONDS);
              onResend();
            }}
            disabled={busy || wait > 0}
          >
            {wait > 0 ? fill(copy.access.resendIn, { seconds: wait }) : copy.access.resend}
          </TextButton>
          <TextButton onClick={onChangeEmail} disabled={busy}>
            {copy.access.changeEmail}
          </TextButton>
        </div>
      </form>
      <CrisisInfo copy={copy} crisis={crisis} />
    </div>
  );
}

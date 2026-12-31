import React, { useState } from "react";

import { Button, Card, Field, InlineMessage, Input } from "@ally-ui-mono/design-system";
import { useGenerateOTPMutation, useVerifyOTPMutation } from "@api";
import { LOCAL_STORAGE_KEYS } from "@constants";

import { STORYPOT_COPY as COPY } from "./copy";
import { Wordmark } from "./Wordmark";

const errorText = (error: unknown, step: "email" | "code"): string => {
  const e = error as { status?: number; data?: { errorCode?: string } } | undefined;
  const t = COPY.login.errors;
  if (e?.status === 404 || e?.status === 403) return t.noAccount;
  if (e?.status === 429) return t.tooMany;
  if (e?.data?.errorCode === "EMAIL_SEND_FAILED" || e?.status === 503) return t.emailFailed;
  if (step === "code" && (e?.status === 400 || e?.status === 401)) return t.wrongCode;
  return t.generic;
};

/**
 * Storypot's own sign-in screen, shown at `/storypot` to a signed-out visitor. It uses Ally's
 * existing sign-in (an emailed code); only the screen is Storypot's. `onSignedIn` runs once the
 * tokens are saved.
 */
export const StorypotLogin: React.FC<{ onSignedIn: () => void }> = ({ onSignedIn }) => {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [message, setMessage] = useState<string | null>(null);
  const [generateOTP, generating] = useGenerateOTPMutation();
  const [verifyOTP, verifying] = useVerifyOTPMutation();

  const sendCode = async () => {
    const address = email.trim();
    if (!address) {
      setMessage(COPY.login.errors.emailNeeded);
      return;
    }
    setMessage(null);
    try {
      await generateOTP({ email: address }).unwrap();
      setCode("");
      setStep("code");
    } catch (error) {
      setMessage(errorText(error, "email"));
    }
  };

  const signIn = async () => {
    const typed = code.trim();
    if (!typed) {
      setMessage(COPY.login.errors.codeNeeded);
      return;
    }
    setMessage(null);
    try {
      const tokens = await verifyOTP({ email: email.trim(), otp: typed }).unwrap();
      if (!tokens?.accessToken) {
        setMessage(COPY.login.errors.generic);
        return;
      }
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN, tokens.accessToken);
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_REFRESH_TOKEN, tokens.refreshToken);
      localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
      onSignedIn();
    } catch (error) {
      setMessage(errorText(error, "code"));
    }
  };

  return (
    <div
      className="flex min-h-dvh items-center justify-center bg-ds-paper p-ds-4 font-ds-serif text-ds-ink"
      data-testid="storypot-login"
    >
      <div className="w-full max-w-sm">
        <Card>
          <form
            className="flex flex-col gap-ds-4"
            noValidate
            onSubmit={event => {
              event.preventDefault();
              if (step === "email") void sendCode();
              else void signIn();
            }}
          >
            <div className="flex flex-col gap-ds-1">
              <h1 className="ds-type-h2 text-ds-ink">
                <Wordmark />
              </h1>
              <p className="ds-type-body-compact text-ds-muted">{COPY.tagline}</p>
            </div>

            {step === "email" ? (
              <Field label={COPY.login.emailLabel} hint={COPY.login.emailHint} id="storypot-email">
                <Input
                  id="storypot-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                />
              </Field>
            ) : (
              <Field
                label={COPY.login.codeLabel}
                hint={COPY.login.codeHint(email.trim())}
                id="storypot-code"
              >
                <Input
                  id="storypot-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  value={code}
                  onChange={event => setCode(event.target.value)}
                />
              </Field>
            )}

            {message && <InlineMessage tone="danger">{message}</InlineMessage>}

            {step === "email" ? (
              <Button type="submit" variant="primary" fullWidth loading={generating.isLoading}>
                {COPY.login.sendCode}
              </Button>
            ) : (
              <div className="flex flex-col gap-ds-2">
                <Button type="submit" variant="primary" fullWidth loading={verifying.isLoading}>
                  {COPY.login.signIn}
                </Button>
                <div className="flex flex-wrap justify-between gap-ds-2">
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    loading={generating.isLoading}
                    onClick={() => void sendCode()}
                  >
                    {COPY.login.newCode}
                  </Button>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() => {
                      setStep("email");
                      setMessage(null);
                    }}
                  >
                    {COPY.login.otherEmail}
                  </Button>
                </div>
              </div>
            )}

            <p className="ds-type-caption text-ds-muted">{COPY.login.ownPage}</p>
          </form>
        </Card>
      </div>
    </div>
  );
};

import { FC, FormEvent, useEffect, useState } from "react";

import { Tabs } from "@ally-ui-mono/design-system";
import { ROUTES } from "@constants";

import { LoginCopy } from "./loginCopy";
import { Button, ButtonVariant } from "../../components/button";
import Drawer from "../../components/drawer";
import Input from "../../components/input";

import "./landing-login.css";

type LoginMethod = "email" | "mobile";

interface LoginDrawerProps {
  open: boolean;
  onClose: () => void;
  copy: LoginCopy;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_PATTERN = /^\d{10}$/;

/**
 * The login panel: a side drawer with two ways in, email or mobile number, each
 * followed by a one-time code, and a link to the existing terms and privacy
 * pages. It checks the field and says the flow is not connected yet; nothing
 * is sent anywhere.
 */
export const LoginDrawer: FC<LoginDrawerProps> = ({ open, onClose, copy }) => {
  const [method, setMethod] = useState<LoginMethod>("email");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [error, setError] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (open) {
      setMethod("email");
      setEmail("");
      setMobile("");
      setError(false);
      setSubmitted(false);
    }
  }, [open]);

  const choose = (next: LoginMethod) => {
    setMethod(next);
    setError(false);
    setSubmitted(false);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const valid =
      method === "email" ? EMAIL_PATTERN.test(email.trim()) : MOBILE_PATTERN.test(mobile);
    setError(!valid);
    setSubmitted(valid);
  };

  const form = (
    <form onSubmit={onSubmit} noValidate>
      {method === "email" ? (
        <div className="lpl-field">
          <label htmlFor="lpl-email" className="ds-type-body-compact">
            {copy.emailLabel}
          </label>
          <Input
            id="lpl-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            placeholder={copy.emailPlaceholder}
            aria-invalid={error}
            onChange={event => setEmail(event.target.value)}
          />
        </div>
      ) : (
        <div className="lpl-field">
          <label htmlFor="lpl-mobile" className="ds-type-body-compact">
            {copy.mobileLabel}
          </label>
          <div className="lpl-mobile">
            <span className="lpl-prefix ds-type-body-compact rounded-ds-control" aria-hidden="true">
              +91
            </span>
            <Input
              id="lpl-mobile"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              value={mobile}
              placeholder={copy.mobilePlaceholder}
              aria-invalid={error}
              onChange={event => setMobile(event.target.value.replace(/\D/g, ""))}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="lpl-error ds-type-caption" role="alert">
          {method === "email" ? copy.emailError : copy.mobileError}
        </p>
      )}

      <p className="lpl-hint ds-type-caption">{copy.codeHint}</p>

      <Button type="submit" variant={ButtonVariant.PRIMARY} fullWidth>
        {copy.sendCode}
      </Button>

      <p className="lpl-legal ds-type-caption">
        {copy.legalPrefix}
        <a href={ROUTES.TERMS} target="_blank" rel="noreferrer">
          {copy.termsLink}
        </a>
        {copy.legalAnd}
        <a href={ROUTES.PRIVACY} target="_blank" rel="noreferrer">
          {copy.privacyLink}
        </a>
        {copy.legalSuffix}
      </p>

      {submitted && (
        <p className="lpl-note ds-type-caption" role="status">
          {copy.prototypeNote}
        </p>
      )}
    </form>
  );

  return (
    <Drawer open={open} onClose={onClose} title={copy.title} drawerClassName="w-[420px]">
      <div className="lpl">
        <Tabs
          label={copy.title}
          variant="segmented"
          value={method}
          onValueChange={value => choose(value as LoginMethod)}
          items={[
            { value: "email", label: copy.emailTab, content: method === "email" ? form : null },
            { value: "mobile", label: copy.mobileTab, content: method === "mobile" ? form : null },
          ]}
        />
      </div>
    </Drawer>
  );
};

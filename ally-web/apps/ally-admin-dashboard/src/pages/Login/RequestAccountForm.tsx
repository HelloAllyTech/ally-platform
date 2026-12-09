import React, { useState } from "react";

import { motion } from "framer-motion";

import { useRequestAccountMutation } from "@api";
import { Button, TextField } from "@components";
import { en } from "@constants";
import { validateEmail } from "@utils";

import { LANDING } from "./heroCopy";
import { SCRATCH } from "../Onboarding/flow/groups";
import { pendingStart } from "../Onboarding/flow/pendingStart";
import { STATIC_TILES } from "../Onboarding/flow/staticTiles";

const R = LANDING.request;

/** The server's caps (ally-be `account-request.constants`), so the box stops where the server would. */
const MAX = {
  name: 100,
  email: 254,
  organisation: 150,
  jobTitle: 100,
  website: 200,
  phone: 30,
  about: 1000,
} as const;

type Field = keyof typeof MAX;
type Values = Record<Field, string>;
type Errors = Partial<Record<"name" | "email" | "organisation" | "jobTitle", string>>;

const REQUIRED_ORDER = ["name", "jobTitle", "organisation", "email"] as const;

/** Clay, as the rest of the Good Bots sign-in card. */
const BUTTON = "!bg-[#A5522F] !text-[#FFFFFF] hover:!bg-[#8E4526] disabled:!bg-[#A5522F]/30";

/** What they were looking at when they asked, in words a person at Ally can read. */
const interestOf = (choice: string | null): string | undefined => {
  if (!choice) return undefined;
  if (choice === SCRATCH) return LANDING.gallery.scratchTitle;
  return STATIC_TILES.find(tile => tile.id === choice)?.name;
};

const validate = (values: Values): Errors => {
  const errors: Errors = {};
  if (!values.name.trim()) errors.name = R.required.name;
  if (!values.jobTitle.trim()) errors.jobTitle = R.required.jobTitle;
  if (!values.organisation.trim()) errors.organisation = R.required.organisation;
  if (!validateEmail(values.email.trim())) errors.email = en.auth.invalidEmailError;
  return errors;
};

const FieldLabel: React.FC<{ id: string; optional?: boolean; children: React.ReactNode }> = ({
  id,
  optional = false,
  children,
}) => (
  <label htmlFor={id} className="mb-1 block text-sm font-medium text-[#2B2520]">
    {children}
    {optional && <span className="font-normal text-[#2B2520]/60"> ({R.optional})</span>}
  </label>
);

/**
 * "Request an account", in the sign-in card. Good Bots sign-in is invite-only, so someone with no
 * account tells Ally who they are and what they want to build; ally-be emails it to a person.
 * Name, job title, organisation and a work email are needed; the website, a phone and what they'd
 * like the bot to do are optional. Carries over the email typed in the sign-in box and the
 * template they were looking at.
 */
export const RequestAccountForm: React.FC<{
  initialEmail: string;
  onBack: () => void;
}> = ({ initialEmail, onBack }) => {
  const [requestAccount, { isLoading }] = useRequestAccountMutation();
  const [values, setValues] = useState<Values>({
    name: "",
    email: initialEmail.trim(),
    organisation: "",
    jobTitle: "",
    website: "",
    phone: "",
    about: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string>("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  // A honeypot: a person never sees it, so never fills it.
  const [nickname, setNickname] = useState<string>("");

  const change =
    (field: Field) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { value } = event.target;
      setValues(previous => ({ ...previous, [field]: value }));
      if (field in errors) setErrors(previous => ({ ...previous, [field]: undefined }));
      if (failure) setFailure("");
    };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isLoading) return;
    const found = validate(values);
    setErrors(found);
    const firstWrong = REQUIRED_ORDER.find(field => found[field]);
    if (firstWrong) {
      document.getElementById(`request-${firstWrong}`)?.focus();
      return;
    }
    setFailure("");
    const trimmed = (value: string) => value.trim() || undefined;
    try {
      await requestAccount({
        name: values.name.trim(),
        email: values.email.trim(),
        organisation: values.organisation.trim(),
        jobTitle: values.jobTitle.trim(),
        website: trimmed(values.website),
        phone: trimmed(values.phone),
        about: trimmed(values.about),
        interest: interestOf(pendingStart()),
        nickname: nickname || undefined,
      }).unwrap();
      setSentTo(values.email.trim());
    } catch (error) {
      const { status, data } = (error ?? {}) as { status?: number; data?: { message?: unknown } };
      // The one failure with its own words: too many requests from this network.
      setFailure(status === 429 && typeof data?.message === "string" ? data.message : R.failed);
    }
  };

  const motionProps = {
    initial: { opacity: 0, x: 50 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -50 },
    transition: { duration: 0.4, ease: "easeInOut" },
  } as const;

  if (sentTo !== null) {
    return (
      <motion.div
        key="request-sent"
        {...motionProps}
        className="flex flex-col gap-4"
        data-testid="request-account-sent"
      >
        <h3 className="font-secondary text-2xl font-semibold tracking-[-0.02em]" role="status">
          {R.sent.title}
        </h3>
        <p className="text-base leading-relaxed text-[#2B2520]/80">
          {R.sent.body.replace("{email}", sentTo)}
        </p>
        <Button
          type="button"
          className={`h-12 w-full rounded-none text-base ${BUTTON}`}
          onClick={onBack}
          data-testid="request-account-back"
        >
          {R.back}
        </Button>
      </motion.div>
    );
  }

  return (
    <motion.div key="request" {...motionProps}>
      <form
        noValidate
        onSubmit={submit}
        className="flex flex-col gap-4"
        data-testid="request-account-form"
      >
        <p className="text-base leading-relaxed text-[#2B2520]/80">{R.lede}</p>

        <div>
          <FieldLabel id="request-name">{R.fields.name}</FieldLabel>
          <TextField
            name="request-name"
            fieldSize="medium"
            autoComplete="name"
            autoFocus
            maxLength={MAX.name}
            value={values.name}
            onChange={change("name") as any}
            errorMessage={errors.name}
            hideError={false}
          />
        </div>
        <div>
          <FieldLabel id="request-jobTitle">{R.fields.jobTitle}</FieldLabel>
          <TextField
            name="request-jobTitle"
            fieldSize="medium"
            autoComplete="organization-title"
            maxLength={MAX.jobTitle}
            value={values.jobTitle}
            onChange={change("jobTitle") as any}
            errorMessage={errors.jobTitle}
            hideError={false}
          />
        </div>
        <div>
          <FieldLabel id="request-organisation">{R.fields.organisation}</FieldLabel>
          <TextField
            name="request-organisation"
            fieldSize="medium"
            autoComplete="organization"
            maxLength={MAX.organisation}
            value={values.organisation}
            onChange={change("organisation") as any}
            errorMessage={errors.organisation}
            hideError={false}
          />
        </div>
        <div>
          <FieldLabel id="request-email">{R.fields.email}</FieldLabel>
          <TextField
            name="request-email"
            fieldSize="medium"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={MAX.email}
            value={values.email}
            onChange={change("email") as any}
            errorMessage={errors.email}
            hideError={false}
          />
        </div>
        <div>
          <FieldLabel id="request-website" optional>
            {R.fields.website}
          </FieldLabel>
          <TextField
            name="request-website"
            fieldSize="medium"
            inputMode="url"
            autoComplete="url"
            placeholder={R.placeholders.website}
            maxLength={MAX.website}
            value={values.website}
            onChange={change("website") as any}
          />
        </div>
        <div>
          <FieldLabel id="request-phone" optional>
            {R.fields.phone}
          </FieldLabel>
          <TextField
            name="request-phone"
            fieldSize="medium"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={MAX.phone}
            value={values.phone}
            onChange={change("phone") as any}
          />
        </div>
        <div>
          <FieldLabel id="request-about" optional>
            {R.fields.about}
          </FieldLabel>
          <TextField
            name="request-about"
            multiline
            rows={3}
            placeholder={R.placeholders.about}
            maxLength={MAX.about}
            value={values.about}
            onChange={change("about") as any}
          />
        </div>

        {/* The honeypot: off screen, out of the tab order, hidden from screen readers. */}
        <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
          <input
            type="text"
            name="nickname"
            tabIndex={-1}
            autoComplete="off"
            value={nickname}
            onChange={event => setNickname(event.target.value)}
            data-testid="request-account-nickname"
          />
        </div>

        {failure && (
          <p
            role="alert"
            data-testid="request-account-error"
            className="rounded-md border border-[#C4532D]/40 bg-[#C4532D]/10 px-3 py-2 text-base leading-relaxed text-[#2B2520]"
          >
            {failure}
          </p>
        )}

        <Button
          type="submit"
          className={`h-12 w-full rounded-none text-base ${BUTTON}`}
          disabled={isLoading}
          data-testid="request-account-submit"
        >
          {isLoading ? (
            <div className="flex items-center justify-center">
              <div className="mr-2 h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent"></div>
              {R.sending}
            </div>
          ) : (
            R.send
          )}
        </Button>
        <p className="text-sm leading-relaxed text-[#2B2520]/60">{R.privacy}</p>
        <button
          type="button"
          onClick={onBack}
          className="cursor-pointer self-start text-sm text-[#A5522F] underline underline-offset-2 hover:text-[#8E4526]"
          data-testid="request-account-cancel"
        >
          {R.back}
        </button>
      </form>
    </motion.div>
  );
};

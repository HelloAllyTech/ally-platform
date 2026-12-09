import React, { useState, useEffect, useCallback, useRef } from "react";

import { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { AnimatePresence, motion } from "framer-motion";
import { useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { CustomImage, GoogleSignInButton } from "@ally-ui-mono/ui-shared";
import { useGenerateOTPMutation, useVerifyOTPMutation, useGoogleSignInMutation } from "@api";
import { BackCircle, LoginImage } from "@assets";
import { Button, OTP, TextField } from "@components";
import {
  LoginSection,
  LOCAL_STORAGE_KEYS,
  ALLY_TERMS_URL,
  ALLY_PRIVACY_POLICY_URL,
  ALLY_URL,
  ROUTES,
  en,
} from "@constants";
import { useUser } from "@hooks";
import { RootState } from "@store";
import { afterLoginPath, validateEmail, openLinkInNewTab } from "@utils";

import { Drawer } from "./Drawer";
import { LANDING } from "./heroCopy";
import { LandingStart } from "./LandingStart";
import { LegalDrawer, LegalKind } from "./LegalDrawer";
import { RequestAccountForm } from "./RequestAccountForm";
import { DIR } from "../Directory/copy";
import {
  forgetStart,
  pendingStart,
  rememberStart,
  startPath,
} from "../Onboarding/flow/pendingStart";

const noop = () => undefined;
const RESEND_CODE_COUNTDOWN = 60; // 60 seconds
const DEFAULT_EXPIRES_IN = 10; // 10 minutes

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  // Once logged in, PublicRoute already sends them on (to `next`, or through "/"). A navigate from
  // here after this page has gone would send them back to "/" from wherever they landed: the
  // white page at "/" after login. So this page navigates only while it is still on screen.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const goOn = useCallback(() => {
    if (!mounted.current) return;
    const shownAt = `${location.pathname}${location.search}${location.hash}`;
    // A card picked on the assistants landing page carries on into that template.
    const picked = pendingStart();
    forgetStart();
    navigate(
      picked ? startPath(ROUTES.CHATBOT_NEW, picked) : afterLoginPath(location.search, shownAt),
      { replace: true },
    );
  }, [navigate, location.pathname, location.search, location.hash]);
  // A signed-out visitor to any assistants page gets this screen drawn there, in its own words and
  // layout. Sign-in itself (OTP, Google, `next`) is identical everywhere.
  const isAssistantsLogin =
    location.pathname === ROUTES.WHATSAPP_BOT ||
    location.pathname.startsWith(`${ROUTES.WHATSAPP_BOT}/`);
  // The resources directory has its own login in the same layout: its own words and colour.
  const isDirectoryLogin =
    location.pathname === ROUTES.DIRECTORY || location.pathname.startsWith(`${ROUTES.DIRECTORY}/`);
  const hasOwnLogin = isAssistantsLogin || isDirectoryLogin;
  // The sign-in card sits over the Good Bots landing page, so its button and links wear the page's
  // clay (the directory has its own teal).
  const assistantsButton = isDirectoryLogin
    ? "!bg-[#0F766E] !text-[#FFFFFF] hover:!bg-[#0F766E]/90 disabled:!bg-[#0F766E]/30"
    : isAssistantsLogin
      ? "!bg-[#A5522F] !text-[#FFFFFF] hover:!bg-[#8E4526] disabled:!bg-[#A5522F]/30"
      : "";
  const legalLink = isDirectoryLogin
    ? "text-[#C4532D] hover:text-[#A8431F]"
    : "text-[#A5522F] hover:text-[#8E4526]";
  const { user } = useSelector((state: RootState) => state.user);

  const [loginSection, setLoginSection] = useState<any>(LoginSection.EMAIL);
  const [email, setEmail] = useState<string>("");
  const [emailError, setEmailError] = useState<string>("");
  // Assistants sign-in is invite-only: an email with no account gets a plain explanation and a way
  // to reach Ally, and "Request an account" (below the sign-in buttons) turns the pop-up into a
  // form that emails Ally.
  const [noAccount, setNoAccount] = useState<boolean>(false);
  const [otp, setOtp] = useState<string>("");
  const [countdown, setCountdown] = useState<number>(0);
  // The assistants login has no checkbox: it always remembers the email (the session itself
  // already persists). The standard login keeps the opt-in.
  const [legalOpen, setLegalOpen] = useState<LegalKind | null>(null);
  // The assistants landing page signs in in a pop-up, opened by a card or by Log in.
  const [signInOpen, setSignInOpen] = useState<"card" | "login" | null>(null);
  // The pop-up shows the request form instead of sign-in while this is on.
  const [requesting, setRequesting] = useState<boolean>(false);
  const closeSignIn = useCallback(() => {
    setSignInOpen(null);
    setRequesting(false);
  }, []);
  const closeLegal = useCallback(() => setLegalOpen(null), []);
  const [rememberMe, setRememberMe] = useState<boolean>(hasOwnLogin);

  const [
    generateOTP,
    {
      isLoading: isGeneratingOTP,
      isSuccess: isGenerateOTPSuccess,
      data: generateOTPData,
      error: generateOTPError,
    },
  ] = useGenerateOTPMutation();
  const [
    verifyOTP,
    {
      isLoading: isVerifyingOTP,
      isSuccess: isVerifyOTPSuccess,
      data: verifyOTPData,
      error: verifyOTPError,
    },
  ] = useVerifyOTPMutation();

  const [googleSignIn] = useGoogleSignInMutation();

  const { isAuthenticated, checkAuth } = useUser();

  const isLoading = isGeneratingOTP || isVerifyingOTP;

  useEffect(() => {
    // Namespaced since the app moved onto the helpline dashboard's origin
    // (app.helloally.ai/admin) - both apps used "rememberedEmail" before.
    const rememberedEmail =
      localStorage.getItem("adminRememberedEmail") ?? localStorage.getItem("rememberedEmail");
    if (rememberedEmail) {
      setEmail(rememberedEmail);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated && user) {
      // Route through the root so DefaultRedirect lands the user on their first tab.
      goOn();
    }
  }, [isAuthenticated, user, navigate]);

  useEffect(() => {
    if (generateOTPError) {
      const error = generateOTPError as any;
      if (isAssistantsLogin && error?.status === 404) {
        setNoAccount(true);
        return;
      }
      const errorData = error.data as { message: string } | undefined;
      const errorMessage = /no account found/i.test(errorData?.message ?? "")
        ? en.auth.noAccount
        : /required role/i.test(errorData?.message ?? "")
          ? en.auth.noAdminAccess
          : (errorData?.message ?? en.auth.failedToGenerateOTP);
      toast.error(errorMessage);
    } else if (isGenerateOTPSuccess && generateOTPData) {
      setLoginSection(LoginSection.OTP);
      setCountdown(RESEND_CODE_COUNTDOWN);
    }
  }, [isGenerateOTPSuccess, generateOTPError, generateOTPData, isAssistantsLogin]);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (countdown > 0) {
      timer = setInterval(() => {
        setCountdown(prev => prev - 1);
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [countdown]);

  useEffect(() => {
    (async () => {
      if (verifyOTPError) {
        const error = verifyOTPError as any;
        const errorData = error.data as { message: string } | undefined;
        const errorMessage = /required role/i.test(errorData?.message ?? "")
          ? en.auth.noAdminAccess
          : (errorData?.message ?? en.auth.failedToVerifyOTP);
        toast.error(errorMessage);
      } else if (isVerifyOTPSuccess && verifyOTPData) {
        localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN, verifyOTPData.accessToken);
        localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_REFRESH_TOKEN, verifyOTPData.refreshToken);
        localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
        const userData = await checkAuth();
        if (userData) {
          goOn();
        }
      }
    })();
  }, [isVerifyOTPSuccess, verifyOTPError, verifyOTPData]);

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newEmail = e.target.value;
    setEmail(newEmail?.toLowerCase());
    if (emailError) {
      setEmailError("");
    }
    if (noAccount) {
      setNoAccount(false);
    }
  };

  const handleBack = () => {
    setLoginSection(LoginSection.EMAIL);
    setOtp("");
  };

  const handleResendCode = useCallback(() => {
    if (countdown === 0) {
      generateOTP({ email });
    }
  }, [countdown, generateOTP, email]);

  const handleNext = () => {
    if (!validateEmail(email)) {
      setEmailError(en.auth.invalidEmailError);
      return;
    }
    if (rememberMe) {
      localStorage.setItem("adminRememberedEmail", email);
    }
    generateOTP({ email: email.trim() });
  };

  const handleVerify = () => {
    verifyOTP({ email: email.trim(), otp });
  };

  const handleGoogleSuccess = async (tokenData: { accessToken?: string; credential?: string }) => {
    try {
      const params = tokenData.credential
        ? { idToken: tokenData.credential }
        : { accessToken: tokenData.accessToken };

      const response = await googleSignIn(params);
      if (response?.data) {
        localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN, response.data.accessToken);
        localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_REFRESH_TOKEN, response.data.refreshToken);
        localStorage.setItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED, "true");
        const userData = await checkAuth();
        if (userData) {
          goOn();
        }
      } else {
        const error = response.error as FetchBaseQueryError;
        const errorData = error.data as { message: string } | undefined;
        toast.error(errorData?.message ?? "Failed to sign in with Google");
      }
    } catch {
      toast.error("Failed to sign in with Google");
    }
  };

  const handleGoogleError = () => {
    toast.error("Failed to sign in with Google");
  };

  const getLoginSection = () => {
    if (loginSection === LoginSection.EMAIL && hasOwnLogin) {
      const copy = isDirectoryLogin
        ? {
            ...en.assistantsShell.login,
            headline: DIR.login.headline,
            headlineEmphasis: DIR.login.headlineEmphasis,
          }
        : en.assistantsShell.login;
      const hasGoogle = Boolean(import.meta.env.VITE_GOOGLE_AUTH_CLIENT_ID);
      return (
        <motion.div
          key="email"
          onKeyDown={e => {
            if (e.key === "Enter" && !isLoading && !isSubmitDisabled) handleNext();
          }}
          initial={{ opacity: 0, x: -50 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 50 }}
          transition={{ duration: 0.4, ease: "easeInOut" }}
          className="flex flex-col gap-4"
        >
          {!isAssistantsLogin && (
            <h1 className="font-secondary text-[34px] font-semibold leading-[1.05] tracking-[-0.03em] text-[#2B2520] sm:text-5xl lg:text-[56px]">
              {copy.headline}
              {isDirectoryLogin ? (
                <span className="mt-2 inline-block bg-[#0F766E] px-2.5 pb-1 pt-0.5 leading-none text-[#FFFFFF]">
                  {copy.headlineEmphasis}
                </span>
              ) : (
                <em className="font-semibold italic text-[#C4532D]">{copy.headlineEmphasis}</em>
              )}
            </h1>
          )}
          {isDirectoryLogin && (
            <p className="max-w-xl text-lg text-[#2B2520]/70">{DIR.login.blurb}</p>
          )}
          <TextField
            fieldSize="medium"
            type="email"
            inputMode="email"
            autoComplete="email"
            enterKeyHint="next"
            aria-label={en.auth.email}
            value={email}
            onChange={handleEmailChange as any}
            errorMessage={emailError}
            hideError={false}
            placeholder={en.auth.enterEmailPlaceholder}
            className="w-full rounded-xs text-base sm:text-lg"
          />
          {isAssistantsLogin && noAccount && (
            <p
              role="alert"
              data-testid="assistants-login-no-account"
              className="rounded-md border border-[#C4532D]/40 bg-[#C4532D]/10 px-3 py-2 text-base leading-relaxed text-[#2B2520]"
            >
              {en.assistantsShell.login.noAccount.message}
              {en.assistantsShell.login.noAccount.contactEmail && (
                <>
                  {" "}
                  <a
                    className="font-semibold underline"
                    href={`mailto:${en.assistantsShell.login.noAccount.contactEmail}`}
                  >
                    {en.assistantsShell.login.noAccount.contactEmail}
                  </a>
                </>
              )}
            </p>
          )}
          {/* The Good Bots card is narrow, so it stacks: Send code, a rule with "or", then Google on
              one line. The directory's wide page keeps its three across. */}
          <div
            className={
              isDirectoryLogin && hasGoogle
                ? "grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr] sm:gap-4"
                : "flex flex-col gap-4"
            }
          >
            <Button
              type="button"
              className={`h-12 w-full rounded-none text-base ${assistantsButton}`}
              disabled={isLoading || isSubmitDisabled}
              onClick={handleNext}
            >
              {isLoading ? (
                <div className="flex items-center justify-center">
                  <div className="mr-2 h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent"></div>
                  {en.auth.generatingOTP}
                </div>
              ) : (
                copy.sendCode
              )}
            </Button>
            {hasGoogle && (
              <>
                {isDirectoryLogin ? (
                  <span className="text-center text-base text-[#2B2520]/60">{en.common.or}</span>
                ) : (
                  <div className="flex items-center gap-3 text-sm text-[#2B2520]/60">
                    <span className="h-px flex-1 bg-[#2B2520]/15" aria-hidden="true" />
                    <span>{en.common.or}</span>
                    <span className="h-px flex-1 bg-[#2B2520]/15" aria-hidden="true" />
                  </div>
                )}
                <GoogleSignInButton
                  onSuccess={handleGoogleSuccess}
                  onError={handleGoogleError}
                  text={copy.googleSignIn}
                  className="!h-12 !w-full !px-6 [&_span]:!whitespace-nowrap [&_span]:!text-base"
                />
              </>
            )}
          </div>
          {isAssistantsLogin && (
            <p className="text-base text-[#2B2520]/80">
              {LANDING.request.prompt}{" "}
              <button
                type="button"
                className={`cursor-pointer font-semibold underline underline-offset-2 ${legalLink}`}
                data-testid="request-account-link"
                onClick={() => setRequesting(true)}
              >
                {LANDING.request.link}
              </button>
            </p>
          )}
          <p className="text-sm leading-relaxed text-[#2B2520]/60">
            {en.auth.byTappingNext}{" "}
            <button
              type="button"
              className={`cursor-pointer underline underline-offset-2 ${legalLink}`}
              onClick={() => setLegalOpen("terms")}
            >
              {en.auth.termsAndConditions}
            </button>{" "}
            {en.auth.andAcknowledge}{" "}
            <button
              type="button"
              className={`cursor-pointer underline underline-offset-2 ${legalLink}`}
              onClick={() => setLegalOpen("privacy")}
            >
              {en.auth.privacyPolicy}.
            </button>
          </p>
        </motion.div>
      );
    }
    if (loginSection === LoginSection.EMAIL) {
      return (
        <motion.div
          key="email"
          onKeyDown={e => {
            if (e.key === "Enter" && !isLoading && !isSubmitDisabled) handleNext();
          }}
          initial={{ opacity: 0, x: -50 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 50 }}
          transition={{ duration: 0.4, ease: "easeInOut" }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col text-3xl md:text-4xl font-secondary">
            <span className="text-typography-900">{`${en.auth.hey},`}</span>
            <h1 className="text-typography-900">
              <span>{`${en.auth.welcomeTo} `}</span>
              <span className="font-bold italic">{en.auth.ally}</span>
            </h1>
            <span className="text-xl md:text-2xl mt-4 md:mt-[24px] text-typography-900">
              {en.auth.enterEmailToContinue}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <TextField
              fieldSize="medium"
              type="email"
              inputMode="email"
              autoComplete="email"
              enterKeyHint="next"
              label={en.auth.email}
              value={email}
              onChange={handleEmailChange as any}
              errorMessage={emailError}
              hideError={false}
              placeholder={en.auth.enterEmailPlaceholder}
              className="w-full rounded-xs text-base sm:text-base"
            />

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="remember"
                className="h-4 w-4 rounded border-2 border-border-light text-primary-500 focus:ring-primary-500 cursor-pointer"
                checked={rememberMe}
                onChange={e => setRememberMe(e.target.checked)}
              />
              <label
                htmlFor="remember"
                className="py-2 md:py-0 text-sm text-typography-600 cursor-pointer"
              >
                {en.auth.rememberMe}
              </label>
            </div>
          </div>
          <Button
            type="button"
            className="w-full rounded-none mt-6"
            disabled={isLoading || isSubmitDisabled}
            onClick={handleNext}
          >
            {isLoading ? (
              <div className="flex items-center justify-center">
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
                {en.auth.generatingOTP}
              </div>
            ) : (
              en.auth.next
            )}
          </Button>
          <div className="text-sm text-typography-800 leading-relaxed">
            {import.meta.env.VITE_GOOGLE_AUTH_CLIENT_ID && (
              <div className="mb-3">
                <div className="flex items-center mb-3">
                  <div className="flex-grow border-t border-gray-300" />
                  <span className="mx-3 text-xs text-gray-500">{en.common.or}</span>
                  <div className="flex-grow border-t border-gray-300" />
                </div>
                <GoogleSignInButton onSuccess={handleGoogleSuccess} onError={handleGoogleError} />
              </div>
            )}
            {en.auth.byTappingNext}{" "}
            <button
              type="button"
              className="text-primary-500 cursor-pointer hover:text-primary-600"
              onClick={() => openLinkInNewTab(ALLY_TERMS_URL)}
            >
              {en.auth.termsAndConditions}
            </button>{" "}
            {en.auth.andAcknowledge}{" "}
            <button
              type="button"
              className="text-primary-500 cursor-pointer hover:text-primary-600"
              onClick={() => openLinkInNewTab(ALLY_PRIVACY_POLICY_URL)}
            >
              {en.auth.privacyPolicy}.
            </button>
          </div>
        </motion.div>
      );
    }
    return (
      <motion.div
        key="otp"
        onKeyDown={e => {
          if (e.key === "Enter" && !isLoading && !isSubmitDisabled) handleVerify();
        }}
        initial={{ opacity: 0, x: 50 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -50 }}
        transition={{ duration: 0.4, ease: "easeInOut" }}
        className="flex flex-col justify-start gap-6"
      >
        <button
          type="button"
          onClick={handleBack}
          aria-label={en.common.goBack}
          className="self-start inline-flex items-center justify-center cursor-pointer ml-[-10px]"
        >
          <BackCircle />
        </button>
        <h1 className="text-3xl md:text-4xl font-secondary text-typography-900">
          {en.auth.verifyYourEmail}
        </h1>
        <div className="text-base mb-2 font-secondary flex flex-col">
          <span className="text-xl md:text-2xl text-typography-900">
            {en.auth.enterSecurityCode}
          </span>
          <span className="font-semibold text-xl md:text-2xl text-typography-900 break-all">
            {email}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <OTP
            value={otp}
            onChange={setOtp}
            autoFocus
            onComplete={code => {
              if (!isLoading) verifyOTP({ email: email.trim(), otp: code });
            }}
          />
          <div className="text-xs text-typography-900">
            {en.auth.codeWillExpire}{" "}
            <span className="font-[700]">{`${generateOTPData?.expiresIn ? generateOTPData?.expiresIn / 60 : DEFAULT_EXPIRES_IN} ${en.auth.minutes}`}</span>
            . {en.auth.needNewCode}
            <button
              type="button"
              className={`${countdown > 0 ? "text-typography-800" : "text-primary-500"} pl-2 py-2 md:py-0 cursor-pointer`}
              onClick={handleResendCode}
            >
              {en.auth.resend} {countdown > 0 ? `(${countdown}s)` : ""}
            </button>
          </div>
        </div>
        <Button
          type="button"
          className={`w-full rounded-none mt-2 font-tertiary ${assistantsButton}`}
          disabled={isLoading || isSubmitDisabled}
          onClick={handleVerify}
        >
          {isLoading ? (
            <div className="flex items-center justify-center">
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
              {en.auth.signingIn}
            </div>
          ) : (
            en.auth.verify
          )}
        </Button>
      </motion.div>
    );
  };

  const isSubmitDisabled =
    loginSection === LoginSection.EMAIL ? !email || !!emailError : !otp || otp.length < 4;

  if (isAssistantsLogin) {
    return (
      <div
        className="min-h-dvh bg-[#FFFFFF] font-primary text-[#2B2520]"
        data-testid="assistants-login"
      >
        <LandingStart
          onChoose={choice => {
            rememberStart(choice);
            setRequesting(false);
            setSignInOpen("card");
          }}
          onLogIn={() => {
            // Log in goes to the usual first screen, whatever was picked before.
            forgetStart();
            setRequesting(false);
            setSignInOpen("login");
          }}
        />
        <Drawer
          centered
          open={signInOpen !== null}
          title={
            requesting
              ? LANDING.request.title
              : signInOpen === "card"
                ? LANDING.signInToStart
                : LANDING.signIn
          }
          // The Terms and Privacy drawers sit on top: Esc closes those first, not this.
          onClose={legalOpen ? noop : closeSignIn}
          testId="signin-dialog"
        >
          <div className="px-6 py-6">
            <AnimatePresence mode="wait">
              {requesting ? (
                <RequestAccountForm
                  key="request"
                  initialEmail={email}
                  onBack={() => setRequesting(false)}
                />
              ) : (
                getLoginSection()
              )}
            </AnimatePresence>
          </div>
        </Drawer>
        <LegalDrawer kind={legalOpen} onClose={closeLegal} />
      </div>
    );
  }

  if (hasOwnLogin) {
    return (
      <div
        className={`flex min-h-dvh flex-col items-center overflow-hidden px-6 font-primary text-[#2B2520] ${
          isDirectoryLogin ? "bg-[#F2FAF8]" : "bg-[#F6F5FF]"
        }`}
        data-testid={isDirectoryLogin ? "directory-login" : "assistants-login"}
      >
        {/* Wordmark: the product name, top left of the same column as everything below it, so
            the wordmark, headline and form share one left edge. */}
        <div className="w-full max-w-2xl pt-6 md:pt-8">
          <div
            className="flex items-center gap-2 font-secondary text-2xl font-semibold tracking-[-0.03em] md:text-3xl"
            data-testid="assistants-login-wordmark"
          >
            {/* Only the resources directory reaches here: Good Bots draws its landing page above,
                with the Good Bots wordmark (components/brand). */}
            <span>{DIR.wordmarkName}</span>
            <span className="bg-[#0F766E] px-2 pb-0.5 leading-tight text-[#FFFFFF]">
              {DIR.product}
            </span>
          </div>
        </div>
        <div className="flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 pb-8 pt-4">
          <AnimatePresence mode="wait">{getLoginSection()}</AnimatePresence>
        </div>
        <LegalDrawer kind={legalOpen} onClose={closeLegal} />
      </div>
    );
  }

  return (
    <div className="flex font-primary flex-col lg:flex-row min-h-dvh md:h-screen lg:p-8">
      <div className="hidden md:block lg:max-w-[50%] flex-1 h-full relative">
        <CustomImage
          src={LoginImage}
          alt="Login"
          className="w-full h-full object-cover lg:rounded-none"
        />
        <div
          className="flex items-center gap-2 p-3 rounded-tl-2xl bg-background absolute bottom-0 right-0 cursor-pointer"
          onClick={() => openLinkInNewTab(ALLY_URL)}
        >
          <div className="flex flex-col mr-4 font-secondary">
            <span className="text-xl font-bold text-typography-900">{en.auth.ally}</span>
            <span className="text-sm font-medium text-typography-800">{en.auth.helloAllyUrl}</span>
          </div>
        </div>
      </div>

      {/* Below md the photo is hidden, so the card sits in the page flow at full width instead
          of floating over it in the middle 50%. */}
      <div className="flex-1 static md:absolute min-h-[35vh] p-4 md:p-5 rounded-none bottom-[10%] right-[25%] left-[25%] lg:static bg-background flex flex-col items-center justify-center md:min-h-auto">
        <div className="w-full max-w-md flex flex-col gap-4 sm:gap-6">
          <AnimatePresence mode="wait">{getLoginSection()}</AnimatePresence>
        </div>
      </div>
    </div>
  );
};

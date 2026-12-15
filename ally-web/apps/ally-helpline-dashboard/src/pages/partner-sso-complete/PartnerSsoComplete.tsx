import React, { useEffect, useRef, useState } from "react";

import { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import {
  useExchangePartnerSsoCodeMutation,
  useLazyGetPartnerSsoLoginStartQuery,
  usePutTermsAndAgreementMutation,
} from "@api";
import { TermsAndAgreement } from "@components";
import { LOCAL_STORAGE_KEYS, ROUTES } from "@constants";
import { useUser } from "@hooks";
import { buildPartnerLoginUrl, rememberPartnerOrg, safeInAppPath } from "@utils";

/** Error codes ally-be sends back (PartnerSsoError). */
const KNOWN_ERRORS = [
  "not_enabled",
  "invalid_token",
  "expired_token",
  "replayed_token",
  "account_in_other_org",
  "external_id_conflict",
  "no_account",
  "role_not_allowed",
  "server_error",
] as const;
type KnownError = (typeof KNOWN_ERRORS)[number];

/** A stale or replayed token is fixed by signing in again from the partner. */
const RETRYABLE: KnownError[] = [
  "invalid_token",
  "expired_token",
  "replayed_token",
  "server_error",
];

const asKnownError = (value: string | null | undefined): KnownError =>
  KNOWN_ERRORS.includes(value as KnownError) ? (value as KnownError) : "server_error";

/**
 * Where a partner sign-on lands (ally-be docs/partner-sso.md). ally-be has
 * already checked the partner's signed token; this page swaps the single-use
 * `code` for a session, or explains an `error`.
 */
export const PartnerSsoComplete: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const code = searchParams.get("code");
  const errorParam = searchParams.get("error");
  const org = searchParams.get("org");

  const [exchange] = useExchangePartnerSsoCodeMutation();
  const [getLoginStart] = useLazyGetPartnerSsoLoginStartQuery();
  const [putTermsAndAgreement] = usePutTermsAndAgreementMutation();
  const { checkAuth } = useUser();

  const started = useRef(false);
  const tokensRef = useRef<{ accessToken: string; refreshToken: string } | null>(null);
  const returnToRef = useRef<string | null>(null);
  const orgCodeRef = useRef<string | null>(null);
  const [failure, setFailure] = useState<KnownError | null>(
    errorParam ? asKnownError(errorParam) : null,
  );
  const [retryUrl, setRetryUrl] = useState<string | null>(null);
  const [isTermsOpen, setIsTermsOpen] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (errorParam === "user_suspended") {
      navigate(ROUTES.SUSPENDED_USER, { replace: true });
      return;
    }
    if (!code) {
      setFailure(asKnownError(errorParam));
      return;
    }
    // Take the code out of the address bar and history straight away.
    window.history.replaceState(null, "", ROUTES.PARTNER_SSO_COMPLETE);
    (async () => {
      const result = await exchange({ code });
      if ("error" in result) {
        const err = result.error as FetchBaseQueryError;
        const data = err.data as { code?: string; message?: string } | undefined;
        if (data?.code === "user_suspended") {
          navigate(ROUTES.SUSPENDED_USER, { replace: true });
          return;
        }
        setFailure(asKnownError(data?.code ?? "expired_token"));
        return;
      }
      tokensRef.current = {
        accessToken: result.data.accessToken,
        refreshToken: result.data.refreshToken,
      };
      returnToRef.current = safeInAppPath(result.data.returnTo);
      orgCodeRef.current = result.data.orgCode ?? null;
      setIsTermsOpen(true);
    })();
  }, [code, errorParam, exchange, navigate]);

  // A retryable failure offers "Try again" through the partner's own login.
  useEffect(() => {
    if (!failure || !org || !RETRYABLE.includes(failure)) return;
    getLoginStart(org).then(({ data }) => {
      if (data?.loginStartUrl) setRetryUrl(buildPartnerLoginUrl(data.loginStartUrl, "/"));
    });
  }, [failure, org, getLoginStart]);

  const handleAgree = async () => {
    const tokens = tokensRef.current;
    if (!tokens) return;
    const response = await putTermsAndAgreement({ token: tokens.accessToken });
    if (!response.data?.success) {
      toast.error(t("auth.login.errors.agreeTerms"));
      return;
    }
    setIsTermsOpen(false);
    localStorage.setItem(LOCAL_STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken);
    localStorage.setItem(LOCAL_STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
    // Logging out later returns this person to the partner's login page.
    rememberPartnerOrg(orgCodeRef.current);
    const user = await checkAuth();
    if (user) navigate(returnToRef.current ?? "/", { replace: true });
  };

  return (
    <div className="flex items-center justify-center min-h-dvh bg-background p-4">
      <div
        className="flex flex-col items-center gap-4 p-6 rounded-lg bg-white shadow-lg text-center sm:p-8 max-w-md"
        aria-live="polite"
      >
        {failure ? (
          <>
            <div className="w-12 h-12 rounded-full bg-error-100 flex items-center justify-center">
              <span className="text-2xl text-error-600" aria-hidden>
                ✕
              </span>
            </div>
            <h2 className="text-2xl font-secondary text-typography-900">
              {t("auth.partnerSso.errorTitle")}
            </h2>
            <p className="text-sm text-typography-600">{t(`auth.partnerSso.errors.${failure}`)}</p>
            <div className="flex flex-col gap-2 w-full">
              {retryUrl && (
                <a
                  href={retryUrl}
                  className="rounded-full bg-primary-500 px-4 py-2 text-sm font-medium text-white hover:bg-primary-600"
                >
                  {t("auth.partnerSso.tryAgain")}
                </a>
              )}
              <button
                type="button"
                onClick={() => navigate(`${ROUTES.LOGIN}?direct=1`, { replace: true })}
                className="rounded-full border border-primary-500 px-4 py-2 text-sm font-medium text-primary-500 hover:bg-primary-50"
              >
                {t("auth.partnerSso.goToLogin")}
              </button>
            </div>
          </>
        ) : (
          <>
            <div
              className="w-12 h-12 border-4 border-primary-500 border-t-transparent rounded-full animate-spin"
              role="status"
              aria-label={t("auth.partnerSso.signingIn")}
            />
            <h2 className="text-2xl font-secondary text-typography-900">
              {t("auth.partnerSso.signingIn")}
            </h2>
            <p className="text-sm text-typography-600">{t("auth.partnerSso.pleaseWait")}</p>
          </>
        )}
      </div>
      <TermsAndAgreement isOpen={isTermsOpen} handleAgreeButtonClick={handleAgree} />
    </div>
  );
};

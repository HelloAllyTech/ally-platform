import React, { useEffect, useRef, useState } from "react";

import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import { Button, EmptyState, Spinner } from "@ally-ui-mono/design-system";
import { useCompleteStorypotConnectMutation, type StorypotPlatform } from "@api";
import { ROUTES } from "@constants";

import { PAGES_COPY } from "./copy";
import { apiMessage } from "./video/scenes";

const COPY = PAGES_COPY.accounts;
const PLATFORMS: StorypotPlatform[] = ["instagram", "facebook", "linkedin"];

/**
 * Where a platform sends the person back after its own sign-in page. The code and the
 * one-time state go straight to ally-be, signed in as this person, and leave the address
 * bar at once. ally-be decides whether the state is theirs; this page only reports.
 */
export const StorypotAccountsReturn: React.FC = () => {
  const { platform } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [complete] = useCompleteStorypotConnectMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const code = params.get("code");
    const state = params.get("state");
    const known = PLATFORMS.find(p => p === platform);
    // Take the code and state out of the address bar and the browser history.
    window.history.replaceState(null, "", window.location.pathname);
    if (params.get("error")) {
      setProblem(COPY.returnDenied);
      return;
    }
    if (!known || !code || !state) {
      setProblem(COPY.returnFailed);
      return;
    }
    complete({ platform: known, code, state })
      .unwrap()
      .then(() => navigate(ROUTES.STORYPOT_ACCOUNTS, { replace: true }))
      .catch((e: unknown) => setProblem(apiMessage(e, COPY.returnFailed)));
  }, [complete, navigate, params, platform]);

  if (problem) {
    return (
      <EmptyState
        title={problem}
        action={
          <Button
            variant="secondary"
            onClick={() => navigate(ROUTES.STORYPOT_ACCOUNTS, { replace: true })}
          >
            {COPY.back}
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex items-center justify-center gap-ds-2 py-ds-8" role="status">
      <Spinner label={COPY.returning} showLabel />
    </div>
  );
};

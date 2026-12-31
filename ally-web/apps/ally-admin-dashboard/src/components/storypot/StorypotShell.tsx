import React, { Suspense, useCallback, useState } from "react";

import { Outlet, useLocation } from "react-router-dom";

import { Banner, Button, EmptyState, Spinner } from "@ally-ui-mono/design-system";
import { baseAPI, useGetStorypotAccessQuery, useGetStorypotMeQuery } from "@api";
import { DesignSystemV2Scope } from "@components/design-system-v2/DesignSystemV2Scope";
import { ErrorBoundary } from "@components/error-boundary";
import { LOCAL_STORAGE_KEYS } from "@constants";
import { store } from "@store";

import { STORYPOT_COPY as COPY } from "./copy";
import { StorypotHeader } from "./StorypotHeader";
import { StorypotLogin } from "./StorypotLogin";
import { useStorypotTheme } from "./useStorypotTheme";

const isSignedIn = () => localStorage.getItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED) === "true";

const Centered: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center p-ds-6">
    {children}
  </div>
);

/**
 * The frame of every `/storypot` page. It is not inside the admin shell: there is no admin
 * sidebar here for anyone. A signed-out visitor sees Storypot's own sign-in screen; a signed-in
 * one sees Storypot's slim header and the page, or a plain message when they are not on a team or
 * their organisation has Storypot switched off. ally-be decides all of that; this only shows it.
 */
export const StorypotShell: React.FC = () => {
  const { pathname } = useLocation();
  const [signedIn, setSignedIn] = useState(isSignedIn);
  useStorypotTheme();

  const signOut = useCallback(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEYS.ADMIN_ACCESS_TOKEN);
    localStorage.removeItem(LOCAL_STORAGE_KEYS.ADMIN_REFRESH_TOKEN);
    localStorage.removeItem(LOCAL_STORAGE_KEYS.ADMIN_IS_AUTHENTICATED);
    // Nothing of the last person's stays in memory for the next one.
    store.dispatch(baseAPI.util.resetApiState());
    setSignedIn(false);
  }, []);

  return (
    <DesignSystemV2Scope>
      {signedIn ? (
        <SignedIn pathname={pathname} onSignOut={signOut} />
      ) : (
        <StorypotLogin onSignedIn={() => setSignedIn(true)} />
      )}
    </DesignSystemV2Scope>
  );
};

const SignedIn: React.FC<{ pathname: string; onSignOut: () => void }> = ({
  pathname,
  onSignOut,
}) => {
  const access = useGetStorypotAccessQuery();
  const allowed = Boolean(access.data?.member && access.data?.enabled);
  const me = useGetStorypotMeQuery(undefined, { skip: !allowed });

  let body: React.ReactNode;
  if (access.isLoading || (allowed && me.isLoading)) {
    body = (
      <Centered>
        <div className="flex justify-center" data-testid="storypot-loading">
          <Spinner showLabel label={COPY.loading} />
        </div>
      </Centered>
    );
  } else if (access.isError || (allowed && me.isError)) {
    body = (
      <Centered>
        <EmptyState
          title={COPY.error.title}
          description={COPY.error.body}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void access.refetch();
                if (allowed) void me.refetch();
              }}
            >
              {COPY.tryAgain}
            </Button>
          }
        />
      </Centered>
    );
  } else if (!access.data?.member) {
    body = (
      <Centered>
        <EmptyState
          title={COPY.notOnTeam.title}
          description={COPY.notOnTeam.body}
          action={
            <Button variant="secondary" onClick={onSignOut}>
              {COPY.account.signOut}
            </Button>
          }
        />
      </Centered>
    );
  } else if (!access.data.enabled) {
    body = (
      <Centered>
        <EmptyState
          title={COPY.notEnabled.title}
          description={COPY.notEnabled.body}
          action={
            <Button variant="secondary" onClick={onSignOut}>
              {COPY.account.signOut}
            </Button>
          }
        />
      </Centered>
    );
  } else {
    body = (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-ds-4 p-ds-4 lg:p-ds-6">
        {me.data?.stopped && <Banner tone="warning">{COPY.stopped}</Banner>}
        {me.data?.sample.files && <Banner tone="info">{COPY.sampleFiles}</Banner>}
        <ErrorBoundary resetKey={pathname}>
          <Suspense
            fallback={
              <div className="flex justify-center p-ds-10">
                <Spinner showLabel label={COPY.loading} />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  return (
    <div
      className="flex h-dvh flex-col bg-ds-paper font-ds-serif text-ds-ink"
      data-testid="storypot-shell"
    >
      <StorypotHeader me={allowed ? me.data : undefined} onSignOut={onSignOut} />
      <main
        id="storypot-main"
        tabIndex={-1}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto outline-none"
      >
        {body}
      </main>
    </div>
  );
};

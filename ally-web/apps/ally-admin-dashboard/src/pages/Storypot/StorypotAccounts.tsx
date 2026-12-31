import React, { useState } from "react";

import { CircleCheck } from "lucide-react";
import { toast } from "sonner";

import {
  Button,
  Card,
  Dialog,
  EmptyState,
  InlineMessage,
  LoadingRegion,
  PageHeader,
  Skeleton,
  Tag,
} from "@ally-ui-mono/design-system";
import {
  useAddStorypotPretendAccountMutation,
  useGetStorypotAccountsQuery,
  useGetStorypotMeQuery,
  useRemoveStorypotAccountMutation,
  useStartStorypotConnectMutation,
  type StorypotAccount,
  type StorypotPlatformInfo,
} from "@api";
import { STORYPOT_COPY } from "@components/storypot/copy";

import { PAGES_COPY } from "./copy";
import { apiMessage } from "./video/scenes";

const COPY = PAGES_COPY.accounts;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });

/**
 * The organisation's connected social accounts. Everyone on the team can see them; only an
 * Owner connects or removes one. Connecting sends the browser to the platform's own sign-in
 * page: no social media password is ever typed into Storypot.
 */
export const StorypotAccounts: React.FC = () => {
  const { data: me } = useGetStorypotMeQuery();
  const { data, isLoading, isError, refetch } = useGetStorypotAccountsQuery();
  const [start, starting] = useStartStorypotConnectMutation();
  const [addPretend, adding] = useAddStorypotPretendAccountMutation();
  const [remove, removing] = useRemoveStorypotAccountMutation();
  const [toRemove, setToRemove] = useState<StorypotAccount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const owner = Boolean(me?.can.manageAccounts);

  const onConnect = async (platform: StorypotPlatformInfo) => {
    setError(null);
    try {
      const { url } = await start(platform.platform).unwrap();
      window.location.assign(url);
    } catch (e) {
      setError(apiMessage(e, COPY.connectFailed));
    }
  };
  const onPretend = async (platform: StorypotPlatformInfo, failsOnce: boolean) => {
    setError(null);
    try {
      await addPretend({ platform: platform.platform, failsOnce }).unwrap();
    } catch (e) {
      setError(apiMessage(e, COPY.connectFailed));
    }
  };
  const onRemove = async () => {
    if (!toRemove) return;
    try {
      await remove(toRemove.id).unwrap();
    } catch (e) {
      toast.error(apiMessage(e, COPY.removeFailed));
    }
    setToRemove(null);
  };

  return (
    <div data-testid="storypot-accounts">
      <PageHeader title={COPY.title} description={COPY.lede} />
      {isError ? (
        <EmptyState
          title={COPY.loadError}
          action={
            <Button variant="secondary" onClick={() => void refetch()}>
              {STORYPOT_COPY.tryAgain}
            </Button>
          }
        />
      ) : (
        <LoadingRegion loading={isLoading} skeleton={<Skeleton lines={6} />}>
          <div className="flex flex-col gap-ds-4">
            <Card>
              <div className="flex flex-col gap-ds-2">
                <h2 className="ds-type-h4 text-ds-ink">{COPY.safeTitle}</h2>
                <ul className="flex flex-col gap-ds-1">
                  {COPY.safe.map(line => (
                    <li key={line} className="flex items-start gap-ds-2">
                      <span className="text-ds-success" aria-hidden>
                        <CircleCheck size={20} />
                      </span>
                      <span className="ds-type-body-compact text-ds-ink-2">{line}</span>
                    </li>
                  ))}
                </ul>
                <p className="ds-type-caption text-ds-muted">{COPY.personal}</p>
              </div>
            </Card>
            {error && <InlineMessage tone="danger">{error}</InlineMessage>}
            {data && data.accounts.length === 0 && (
              <EmptyState
                title={COPY.empty}
                description={owner ? COPY.emptyBody : `${COPY.emptyViewer} ${COPY.emptyBody}`}
              />
            )}
            <div className="grid gap-ds-4 lg:grid-cols-3">
              {(data?.platforms ?? []).map(platform => {
                const accounts = data?.accounts.filter(a => a.platform === platform.platform) ?? [];
                return (
                  <Card key={platform.platform}>
                    <section
                      className="flex h-full flex-col gap-ds-3"
                      aria-labelledby={`storypot-platform-${platform.platform}`}
                    >
                      <div className="flex flex-wrap items-center gap-ds-2">
                        <h2
                          id={`storypot-platform-${platform.platform}`}
                          className="ds-type-h4 text-ds-ink"
                        >
                          {platform.name}
                        </h2>
                        <Tag tone={platform.realPosting ? "success" : "warning"}>
                          {platform.realPosting ? COPY.live : COPY.testMode}
                        </Tag>
                      </div>
                      {!platform.realPosting && (
                        <p className="ds-type-caption text-ds-muted">{COPY.testModeBody}</p>
                      )}
                      <ul className="flex flex-col">
                        {accounts.map(account => (
                          <li
                            key={account.id}
                            className="flex flex-col gap-ds-1 border-t border-ds-line py-ds-2"
                          >
                            <div className="flex flex-wrap items-center gap-ds-2">
                              <span className="ds-type-label min-w-0 flex-1 text-ds-ink">
                                {account.name}
                              </span>
                              {owner && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`${COPY.remove}: ${account.name}`}
                                  onClick={() => setToRemove(account)}
                                >
                                  {COPY.remove}
                                </Button>
                              )}
                            </div>
                            <span className="ds-type-caption text-ds-muted">
                              {account.pretend ? `${COPY.pretend}. ` : ""}
                              {COPY.connectedOn(day(account.connectedAt))}
                            </span>
                            {account.needsReconnect && (
                              <InlineMessage tone="danger">
                                <span className="ds-type-label">{COPY.needsReconnect}</span>.{" "}
                                {COPY.needsReconnectBody}
                              </InlineMessage>
                            )}
                            {account.expiresSoon && (
                              <InlineMessage tone="warning">
                                <span className="ds-type-label">{COPY.expiresSoon}</span>.{" "}
                                {COPY.expiresSoonBody}
                              </InlineMessage>
                            )}
                          </li>
                        ))}
                      </ul>
                      {owner && (
                        <div className="mt-auto flex flex-col gap-ds-2">
                          {platform.canConnect ? (
                            <div>
                              <Button
                                variant="primary"
                                size="sm"
                                loading={
                                  starting.isLoading && starting.originalArgs === platform.platform
                                }
                                onClick={() => void onConnect(platform)}
                              >
                                {COPY.connect(platform.accountKind)}
                              </Button>
                            </div>
                          ) : (
                            <>
                              <p className="ds-type-caption text-ds-muted">
                                {COPY.notSetUp(platform.name)} {COPY.sampleBody}
                              </p>
                              <div className="flex flex-wrap gap-ds-2">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={adding.isLoading}
                                  onClick={() => void onPretend(platform, false)}
                                >
                                  {COPY.addPretend}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={adding.isLoading}
                                  onClick={() => void onPretend(platform, true)}
                                >
                                  {COPY.addPretendFailing}
                                </Button>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </section>
                  </Card>
                );
              })}
            </div>
          </div>
        </LoadingRegion>
      )}

      <Dialog
        open={Boolean(toRemove)}
        onOpenChange={open => !open && setToRemove(null)}
        title={toRemove ? COPY.removeTitle(toRemove.name) : ""}
        description={COPY.removeBody}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setToRemove(null)}>
              {COPY.cancel}
            </Button>
            <Button variant="danger" loading={removing.isLoading} onClick={() => void onRemove()}>
              {COPY.removeConfirm}
            </Button>
          </>
        }
      />
    </div>
  );
};

import React, { useState } from "react";

import { useGetWaSetupsAdminQuery, useLazyGetGupshupWalletQuery } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";
import type { WaBusinessNumber } from "@types";

import { Card, LoadError } from "./shared";
import { fill } from "../AssistantHome/copy";
import { WA_G, WA_G_ADDED } from "../AssistantHome/copy/waG";
import { WA_G2_ADDED } from "../AssistantHome/copy/waG2";

const t = WA_G_ADDED.admin;

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

/**
 * WA-G §3 (staff only, Assistants admin → Channels & numbers): every WhatsApp setup in progress
 * or ended in the last 30 days, with its route, the step it waits on and since when, and what an
 * owner sent with "Ask Ally to do it for me"; and the Gupshup wallet, read on demand.
 */
export const SetupsAdmin: React.FC<{ numbers: WaBusinessNumber[] }> = ({ numbers }) => {
  const { data: setups = [], isLoading, isError, refetch } = useGetWaSetupsAdminQuery();
  const gupshupNumber = numbers.find(n => n.provider === "gupshup");
  const [readWallet, wallet] = useLazyGetGupshupWalletQuery();
  const [asked, setAsked] = useState(false);

  return (
    <Card title={t.setupsTitle} subtitle={t.setupsHint}>
      <div className="flex flex-col gap-4" data-testid="wa-setups-admin">
        {gupshupNumber && (
          <div className="flex flex-wrap items-center gap-3 text-sm" data-testid="gupshup-wallet">
            <span className="text-typography-900">{t.wallet}</span>
            {asked && wallet.data ? (
              <span>
                {wallet.data.wallet
                  ? fill(t.walletBalance, {
                      currency: wallet.data.wallet.currency,
                      balance: wallet.data.wallet.balance.toFixed(2),
                    })
                  : t.walletUnavailable}
              </span>
            ) : (
              <Button
                type="button"
                variant={ButtonVariant.TEXT}
                size="sm"
                onClick={() => {
                  setAsked(true);
                  void readWallet(gupshupNumber.id);
                }}
              >
                {t.walletShow}
              </Button>
            )}
          </div>
        )}
        {isLoading ? null : isError ? (
          <LoadError title={t.loadFailed} onRetry={() => void refetch()} />
        ) : setups.length === 0 ? (
          <p className="text-sm text-typography-600">{t.empty}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-typography-600">
                <th className="py-2 pr-3 font-normal">{t.columns.assistant}</th>
                <th className="py-2 pr-3 font-normal">{t.columns.route}</th>
                <th className="py-2 pr-3 font-normal">{t.columns.waitingOn}</th>
                <th className="py-2 pr-3 font-normal">{t.columns.since}</th>
                <th className="py-2 font-normal">{t.columns.status}</th>
              </tr>
            </thead>
            <tbody>
              {setups.map(s => {
                const step = s.waitingOn;
                const reason =
                  step?.reason && step.reason in WA_G.checklist.reasons
                    ? WA_G.checklist.reasons[step.reason as keyof typeof WA_G.checklist.reasons]
                    : null;
                return (
                  <tr key={s.id} className="border-t border-border-light align-top">
                    <td className="py-2 pr-3">
                      <div className="text-typography-900">{s.chatbotName ?? s.chatbotId}</div>
                      {s.displayPhoneNumber && (
                        <div className="text-xs text-typography-600">{s.displayPhoneNumber}</div>
                      )}
                      {s.askAlly && (
                        <div className="text-xs text-typography-600">
                          {fill(t.askedAlly, {
                            number: s.askAlly.number,
                            time:
                              WA_G_ADDED.screens.callTimes[
                                s.askAlly.callTime as keyof typeof WA_G_ADDED.screens.callTimes
                              ] ?? s.askAlly.callTime,
                          })}
                          {s.askAlly.note && ` ${fill(t.note, { note: s.askAlly.note })}`}
                        </div>
                      )}
                      {s.lastError && (
                        <div className="text-xs text-typography-600">
                          {fill(t.lastError, { error: s.lastError })}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {s.route === "gupshup_own"
                        ? WA_G2_ADDED.admin.route
                        : s.route
                          ? t.routes[s.route]
                          : "–"}
                    </td>
                    <td className="py-2 pr-3">
                      {step ? (
                        <>
                          <div>
                            {WA_G.checklist.steps[step.step].label} ·{" "}
                            {WA_G.checklist.states[step.state]}
                          </div>
                          {reason && (
                            <div className="text-xs text-typography-600">
                              {fill(reason, { detail: "" })}
                            </div>
                          )}
                        </>
                      ) : (
                        t.nothingWaiting
                      )}
                    </td>
                    <td className="py-2 pr-3">{when(step?.since ?? s.updatedAt)}</td>
                    <td className="py-2">{t.statuses[s.status]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </Card>
  );
};

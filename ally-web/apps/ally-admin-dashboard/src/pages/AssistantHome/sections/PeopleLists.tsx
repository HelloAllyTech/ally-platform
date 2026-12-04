import React, { useState } from "react";

import { useBindConnectorMutation, useCheckWaNumberMutation, useGetWaSetupQuery } from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";
import { WaBusinessNumberStatus } from "@types";
import type { Chatbot, WaBusinessNumber } from "@types";

import { ConnectWhatsAppFlow, useWaNumbers } from "../../WhatsAppBot/NumberTab";
import { HOME, fill } from "../copy";
import { when } from "../dates";
import { LoadFailed } from "./AccessLists";
import { WA_G_ADDED } from "../copy/waG";
import { InlineConfirm, ListError, ListRow, ListRows, ListSkeleton } from "../ui/List";
import { Sheet } from "../ui/Sheet";
import { ReplaceGupshupKey, gupshupSecretWarning } from "./whatsapp/GupshupOwnSetup";
import { WhatsAppSetup } from "./whatsapp/WhatsAppSetup";
import { WA_G2 } from "../copy/waG2";

const t = HOME.lists;

const NumberStatus: React.FC<{ number: WaBusinessNumber }> = ({ number }) =>
  number.status === WaBusinessNumberStatus.ERROR ? (
    <span className="ally-badge ally-badge--warn">{t.numbers.problem}</span>
  ) : number.status === WaBusinessNumberStatus.AWAITING_WEBHOOK ? (
    <span className="ally-badge ally-badge--muted">{t.numbers.waiting}</span>
  ) : (
    <span className="ally-badge ally-badge--good">{t.numbers.connected}</span>
  );

/**
 * The assistant's WhatsApp numbers (chunk 20d-2, Share → On WhatsApp): each with its status in a
 * word and when it last heard from someone; Check it, Stop using it here, and Connect. Connecting
 * is the existing step-by-step flow with Meta, opened in a sheet.
 */
export const WhatsAppNumbers: React.FC<{ bot: Chatbot; canManage: boolean }> = ({
  bot,
  canManage,
}) => {
  const { data: numbers = [], isLoading, isError, refetch } = useWaNumbers(bot.id);
  const [bind, { isLoading: moving }] = useBindConnectorMutation();
  const [check] = useCheckWaNumberMutation();
  const [connecting, setConnecting] = useState(false);
  // WA-G: Connect opens the guided setup; an unfinished one is offered to carry on with.
  const [settingUp, setSettingUp] = useState(false);
  const { data: setupData } = useGetWaSetupQuery(bot.id, { skip: !canManage });
  const openSetup =
    setupData?.setup &&
    (setupData.setup.status === "started" || setupData.setup.status === "waiting")
      ? setupData.setup
      : null;
  const [stopping, setStopping] = useState<string | null>(null);
  // WA-G2: the number whose Gupshup key is being replaced.
  const [replacing, setReplacing] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const runCheck = async (number: WaBusinessNumber) => {
    try {
      const result = await check({ id: number.id }).unwrap();
      setNotes(n => ({
        ...n,
        [number.id]: result.check.ok
          ? t.numbers.checkOk
          : (result.check.error ?? t.numbers.problem),
      }));
    } catch {
      setNotes(n => ({ ...n, [number.id]: t.numbers.problem }));
    }
  };

  const stop = async (number: WaBusinessNumber) => {
    if (!number.connectorId) return;
    try {
      await bind({ id: number.connectorId, chatbotId: null }).unwrap();
      setError(null);
    } catch {
      setError(HOME.saving.failed);
    } finally {
      setStopping(null);
    }
  };

  if (isLoading) return <ListSkeleton rows={1} />;
  if (isError) return <LoadFailed onRetry={() => void refetch()} />;
  return (
    <div className="ally-home__list-block" data-testid="whatsapp-numbers">
      <h4 className="ally-home__subhead">{HOME.share.numbers}</h4>
      {numbers.length ? (
        <ListRows label={HOME.share.numbers}>
          {numbers.map(number => {
            const name = number.displayPhoneNumber ?? number.phoneNumberId;
            // WA-G2: a number on the organisation's own Gupshup account.
            const ownGupshup = number.provider === "gupshup_own";
            const expiring = ownGupshup
              ? gupshupSecretWarning(number.gupshupSecretExpiresAt)
              : null;
            return (
              <ListRow
                key={number.id}
                title={name}
                badge={<NumberStatus number={number} />}
                meta={[
                  number.verifiedName,
                  number.lastInboundAt
                    ? fill(t.numbers.lastMessage, { when: when(number.lastInboundAt) })
                    : t.numbers.noMessages,
                  notes[number.id],
                ]
                  .filter(Boolean)
                  .join(" · ")}
                actions={
                  canManage &&
                  (stopping === number.id ? (
                    <InlineConfirm
                      question={fill(t.numbers.stopQuestion, { number: name })}
                      confirmLabel={t.numbers.stopConfirm}
                      cancelLabel={t.numbers.keep}
                      onConfirm={() => void stop(number)}
                      onCancel={() => setStopping(null)}
                    />
                  ) : (
                    <>
                      {number.status === WaBusinessNumberStatus.AWAITING_WEBHOOK ? (
                        <Button
                          variant={ButtonVariant.TERTIARY}
                          size="sm"
                          type="button"
                          onClick={() => setConnecting(true)}
                        >
                          {t.numbers.finish}
                        </Button>
                      ) : (
                        <Button
                          variant={ButtonVariant.TERTIARY}
                          size="sm"
                          type="button"
                          onClick={() => void runCheck(number)}
                        >
                          {t.numbers.check}
                        </Button>
                      )}
                      {ownGupshup && (
                        <Button
                          variant={ButtonVariant.TERTIARY}
                          size="sm"
                          type="button"
                          aria-expanded={replacing === number.id}
                          onClick={() => setReplacing(r => (r === number.id ? null : number.id))}
                        >
                          {WA_G2.replace.action}
                        </Button>
                      )}
                      <Button
                        variant={ButtonVariant.TEXT}
                        size="sm"
                        type="button"
                        disabled={moving}
                        onClick={() => setStopping(number.id)}
                      >
                        {t.numbers.stop}
                      </Button>
                    </>
                  ))
                }
              >
                {expiring && (
                  <div
                    className="ally-note ally-note--warn"
                    role="status"
                    data-testid={`wa-gupshup-expiry-${number.id}`}
                  >
                    {expiring}
                  </div>
                )}
                {canManage && ownGupshup && replacing === number.id && (
                  <ReplaceGupshupKey numberId={number.id} onDone={() => void refetch()} />
                )}
              </ListRow>
            );
          })}
        </ListRows>
      ) : (
        <p className="ally-small">
          {t.numbers.empty} {!canManage && t.numbers.ownerOnly}
        </p>
      )}
      {canManage && openSetup && (
        <div className="ally-home__list-block" data-testid="wa-setup-resume">
          <p className="ally-small">{WA_G_ADDED.screens.resumeTitle}</p>
          <div>
            <Button
              variant={ButtonVariant.TERTIARY}
              type="button"
              onClick={() => setSettingUp(true)}
            >
              {WA_G_ADDED.screens.resume}
            </Button>
          </div>
        </div>
      )}
      {canManage && !openSetup && (
        <div>
          <Button variant={ButtonVariant.TERTIARY} type="button" onClick={() => setSettingUp(true)}>
            {t.numbers.connect}
          </Button>
        </div>
      )}
      {settingUp && (
        <Sheet
          label={WA_G_ADDED.screens.resumeTitle}
          onClose={() => setSettingUp(false)}
          testId="wa-setup-sheet"
        >
          <WhatsAppSetup botId={bot.id} onClose={() => setSettingUp(false)} />
        </Sheet>
      )}
      <ListError error={error} />
      {connecting && (
        <Sheet label={t.numbers.connectTitle} onClose={() => setConnecting(false)}>
          <header className="ally-sheet__head">
            <h2 className="ally-heading">{t.numbers.connectTitle}</h2>
            <Button
              variant={ButtonVariant.TERTIARY}
              type="button"
              onClick={() => setConnecting(false)}
            >
              {t.documents.close}
            </Button>
          </header>
          {/* Meta's steps are still the classic flow, inside the v2 sheet (a redraw is a follow-up). */}
          <div className="ally-home__classic">
            <ConnectWhatsAppFlow chatbotId={bot.id} onClose={() => setConnecting(false)} />
          </div>
        </Sheet>
      )}
    </div>
  );
};

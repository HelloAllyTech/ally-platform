import React, { useState } from "react";

import { Button } from "@ally-ui-mono/ui-shared";
import { type OutboundSettings, useGetOutboundSettingsQuery } from "@api";
import { Button as V2Button } from "@components/v2";
import type { WhatsAppPreview } from "@types";

import { SPLIT_COPY } from "./copy";

const W = SPLIT_COPY.whatsappView;
const K = SPLIT_COPY.skipAhead;

/**
 * Good Bots phase 3, Try it's WhatsApp view: a reply as WhatsApp would send it, from the server's
 * own shaping. Buttons and list rows can be tapped as in the chat; a label WhatsApp cuts, and any
 * choice past the tenth, is said under the reply so the builder can shorten it.
 */
export const WhatsAppReplyView: React.FC<{
  view: WhatsAppPreview;
  active: boolean;
  onTap: (title: string, token: string) => void;
}> = ({ view, active, onTap }) => {
  const taps = view.kind === "buttons" ? view.buttons : view.list?.rows;
  return (
    <div className="ally-dt__wa" data-testid="draft-test-whatsapp">
      <p className="ally-dt__wa-text">{view.text}</p>
      {view.kind === "list" && view.list && (
        <p className="ally-small ally-dt__wa-listbutton">{W.listButton(view.list.button)}</p>
      )}
      {taps && taps.length > 0 && (
        <div className="ally-dt__wa-taps" role="group">
          {taps.map(t => (
            <Button
              key={t.token}
              kind={view.kind === "buttons" ? "tertiary" : "ghost"}
              size="sm"
              disabled={!active}
              onClick={() => onTap(t.title, t.token)}
            >
              {t.title}
            </Button>
          ))}
        </div>
      )}
      {view.kind === "numbered" && <p className="ally-small">{W.numbered}</p>}
      {view.cut.map(c => (
        <p key={c.label} className="ally-small ally-dt__wa-warn" role="note">
          {W.cut(c.label, c.shown)}
        </p>
      ))}
      {view.dropped > 0 && (
        <p className="ally-small ally-dt__wa-warn" role="note">
          {W.dropped(view.dropped)}
        </p>
      )}
    </div>
  );
};

export type SkipTo = keyof typeof K.options;
export const SKIP_TO: SkipTo[] = ["next_day", "after_window", "quiet_hours"];

const DEFAULT_QUIET = { start: "21:00", end: "08:00" };

/**
 * What the bot's WhatsApp rules do at a later time (ally-be `whatsapp/outbound/send/send-rules.ts`
 * and the bot's Templates settings). Nothing is sent; this is what the builder would otherwise
 * learn only by waiting. Pure; exported for tests.
 */
export const skipAheadNotes = (
  to: SkipTo,
  settings: OutboundSettings | null | undefined,
): { title: string; notes: string[] } => {
  const N = K.notes;
  const quiet = settings?.quietHours ?? DEFAULT_QUIET;
  if (to === "quiet_hours") {
    return {
      title: K.title.quiet_hours(quiet.start, quiet.end),
      notes: [N.held(quiet.end), N.repliesGo],
    };
  }
  if (to === "after_window") {
    const on: string[] = [];
    if (settings?.confirmations) on.push(N.confirmations);
    if (settings?.reminders) on.push(N.reminders);
    if (settings?.callbackFollowUps) on.push(N.followUps);
    return {
      title: K.title.after_window,
      notes: [N.templatesOnly, on.length ? N.templatesOn(on.join(", ")) : N.nothingStarts],
    };
  }
  return {
    title: K.title.next_day,
    notes: [
      settings?.reminders ? N.remindersOn : N.remindersOff,
      settings?.callbackFollowUps ? N.followUpsOn : N.followUpsOff,
      N.windowOpens,
    ],
  };
};

/** The options, mounted only while the menu is open: the bot's settings are read then. */
const SkipOptions: React.FC<{
  chatbotId: string | null;
  onPick: (to: SkipTo, settings: OutboundSettings | undefined) => void;
}> = ({ chatbotId, onPick }) => {
  const settings = useGetOutboundSettingsQuery(chatbotId ?? "", { skip: !chatbotId });
  return (
    <ul id="ally-dt-skip" className="ally-dt__menu-list" aria-label={K.button}>
      {SKIP_TO.map(to => (
        <li key={to}>
          <button
            type="button"
            className="ally-dt__menu-item"
            disabled={settings.isFetching}
            onClick={() => onPick(to, settings.data)}
          >
            <span>{K.options[to]}</span>
          </button>
        </li>
      ))}
    </ul>
  );
};

/**
 * Skip ahead in a test chat (Good Bots phase 3): to the next day, past the 24-hour window or into
 * quiet hours. It adds a line saying what the bot's WhatsApp rules do then; nothing is sent.
 */
export const SkipAheadMenu: React.FC<{
  chatbotId: string | null;
  disabled: boolean;
  onSkip: (line: { title: string; notes: string[] }) => void;
}> = ({ chatbotId, disabled, onSkip }) => {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="ally-dt__menu"
      onKeyDown={event => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <V2Button
        variant="ghost"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="ally-dt-skip"
        title={K.help}
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
        data-testid="draft-test-skip-ahead"
      >
        {K.button}
      </V2Button>
      {open && (
        <SkipOptions
          chatbotId={chatbotId}
          onPick={(to, settings) => {
            setOpen(false);
            onSkip(skipAheadNotes(to, settings));
          }}
        />
      )}
    </div>
  );
};

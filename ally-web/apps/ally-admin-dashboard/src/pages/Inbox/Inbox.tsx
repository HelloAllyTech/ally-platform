import React, { useEffect, useMemo, useState } from "react";

import { useSearchParams } from "react-router-dom";

import {
  useGetChatbotsQuery,
  useGetInboxCountsQuery,
  useGetInboxQuery,
  type InboxChannelFilter,
  type InboxItem,
  type InboxView,
} from "@api";
import { Button, Orb, Select } from "@components/v2";
import { useUser } from "@hooks";

import { ChannelIcon } from "./ChannelIcon";
import { ChatView } from "./ChatView";
import { channelLabel, fill, INBOX } from "./copy";
import {
  askForNotifications,
  canAskForNotifications,
  notify,
  setSound,
  soundOn,
} from "./notifications";
import { useInboxStream } from "./useInboxStream";
import { chatbotAccess } from "../AssistantHome/access";
import { TF1_COPY } from "../AssistantHome/copy/tf1";
import { useReadOnly } from "../AssistantHome/readOnly";

import "../../components/v2/v2.css";
import "./inbox.css";
import "../AssistantHome/ui/scale.css";

// FIX-14DEC 9: one row, in the order you work: who waits for you, who is here now, everyone.
const VIEWS: InboxView[] = ["needs_person", "live", "all"];
const CHANNELS: InboxChannelFilter[] = ["whatsapp", "web", "widget"];

/**
 * UX2: open on the chats waiting for you only while someone is; otherwise on All, so a first chat
 * is never hidden behind "nobody is waiting". A chosen view is kept in the URL (?view=…).
 */
export const defaultView = (needsPerson: number | undefined): InboxView =>
  needsPerson && needsPerson > 0 ? "needs_person" : "all";

/** A 403 from ally-be: for Ally staff, the owner's grant has ended (or was taken back). */
export const isForbidden = (error: unknown): boolean =>
  (error as { status?: unknown } | undefined)?.status === 403;

const ago = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** The one tag a row shows (FIX-14DEC 9): Safety, else waiting and why, else who is replying. */
const ItemTag: React.FC<{ item: InboxItem }> = ({ item }) => {
  if (item.safety) return <span className="ally-badge ally-inbox__safety">{INBOX.safety}</span>;
  if (item.state === "needs_person") {
    const reason =
      item.needsPersonReason === "crisis"
        ? TF1_COPY.inbox.crisisReason
        : item.needsPersonReason && INBOX.reasons[item.needsPersonReason];
    return (
      <span className="ally-badge ally-inbox__needs">
        {INBOX.needsPerson}
        {reason ? ` · ${reason}` : ""}
      </span>
    );
  }
  if (item.state === "held") {
    return (
      <span className="ally-badge">
        {fill(INBOX.replying, { name: item.heldBy?.name ?? "Someone" })}
      </span>
    );
  }
  return null;
};

/**
 * The inbox (chunk 11a): every channel's chats, live, Safety and Needs a person first. Pick one to
 * read it, take it over, reply and hand it back. A new Needs a person or Safety chat rings and
 * shows a browser notification (with a mute).
 *
 * It lives in AI Chatbots: the Inbox tab (every assistant you can see) and each assistant's own
 * Inbox section (`chatbotId`, that assistant only). A fixed-height panel: the list and the chat
 * scroll inside it; on a phone, the list or the chat.
 *
 * Read-only (`useReadOnly`, Ally staff with an owner's live grant): the list and the chats only.
 * No live stream, notifications, sound, counts, take over, hand back, reply, checkup or memory
 * edits; a 403 (the grant ended) calls `onForbidden`.
 */
export const Inbox: React.FC<{ chatbotId?: string; onForbidden?: () => void }> = ({
  chatbotId: locked,
  onForbidden,
}) => {
  const readOnly = useReadOnly();
  const [params, setParams] = useSearchParams();
  const channel = (params.get("channel") as InboxChannelFilter) || undefined;
  const chatbotId = locked ?? (params.get("assistant") || undefined);
  const selected = params.get("conversation");
  // Counts are the caller's own assistants (or the one the Inbox is held to); staff are on none,
  // so they'd only mislead.
  const { data: counts, isLoading: countsLoading } = useGetInboxCountsQuery(
    chatbotId ? { chatbotId } : undefined,
    { skip: readOnly },
  );
  // FX21 TA-7: chats waiting for a person, one row each in "Waiting for you": count and list agree.
  const waiting = counts?.people?.needsPerson ?? counts?.needsPerson;
  const view = (params.get("view") as InboxView) || defaultView(readOnly ? 0 : waiting);
  const {
    data: items = [],
    isLoading,
    error: listError,
  } = useGetInboxQuery(
    { view, channel, chatbotId },
    // Wait for the counts before choosing the default view, so it doesn't flip after a moment.
    { skip: !readOnly && !params.get("view") && countsLoading },
  );
  const { data: bots } = useGetChatbotsQuery();
  const people = counts?.people;
  const { user } = useUser();
  const [sound, setSoundState] = useState(soundOn());
  const [askNotify, setAskNotify] = useState(canAskForNotifications());

  const names = useMemo(() => new Map((bots?.chatbots ?? []).map(b => [b.id, b.name])), [bots]);

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (readOnly && isForbidden(listError)) onForbidden?.();
  }, [readOnly, listError, onForbidden]);

  useInboxStream(event => {
    if (!event.conversationId || !event.chatbotId) return;
    const business = names.get(event.chatbotId) ?? INBOX.nav;
    const open = () => {
      const next = new URLSearchParams(params);
      next.set("conversation", event.conversationId!);
      next.set("bot", event.chatbotId!);
      setParams(next);
    };
    if (event.type === "state" && event.state === "needs_person") {
      notify(fill(INBOX.notifyNeedsPerson, { business }), open);
    }
    if (event.type === "safety") notify(fill(INBOX.notifySafety, { business }), open);
  }, !readOnly);

  const current = items.find(item => item.id === selected);
  const currentBot = current?.chatbotId ?? locked ?? params.get("bot");

  return (
    <div
      className="ally-v2 ally-gb ally-inbox"
      data-testid="inbox"
      data-chat-open={selected && currentBot ? "true" : undefined}
    >
      <aside className="ally-inbox__list-pane">
        <header className="ally-inbox__head">
          {/* Inside an assistant's home the section already says "Inbox". */}
          {locked ? (
            <h2 className="ally-sr-only">{INBOX.nav}</h2>
          ) : (
            <h1 className="ally-heading">{INBOX.nav}</h1>
          )}
          {!readOnly && (
            <div className="ally-btn-row">
              <button
                type="button"
                className="ally-icon-btn ally-inbox__sound"
                aria-pressed={sound}
                aria-label={sound ? INBOX.soundTipOn : INBOX.soundTipOff}
                title={sound ? INBOX.soundTipOn : INBOX.soundTipOff}
                onClick={() => {
                  setSound(!sound);
                  setSoundState(!sound);
                }}
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18">
                  <path d="M4 8h3l4-3v10l-4-3H4z" fill="currentColor" />
                  {sound ? (
                    <path
                      d="M13.5 7a4 4 0 0 1 0 6M15.5 5a7 7 0 0 1 0 10"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      fill="none"
                      strokeLinecap="round"
                    />
                  ) : (
                    <path
                      d="M13 8l4 4M17 8l-4 4"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  )}
                </svg>
              </button>
              {askNotify && (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => void askForNotifications().then(() => setAskNotify(false))}
                >
                  {INBOX.turnOnNotifications}
                </Button>
              )}
            </div>
          )}
        </header>
        <div className="ally-inbox__controls">
          <div className="ally-inbox__filters" role="group" aria-label={INBOX.nav}>
            {VIEWS.map(v => (
              <button
                key={v}
                type="button"
                className="ally-inbox__tab"
                aria-pressed={view === v}
                onClick={() => set("view", v)}
              >
                {INBOX.filters[v]}
                {v === "needs_person" && waiting ? (
                  <span className="ally-inbox__tab-count"> ({waiting})</span>
                ) : null}
                {v === "live" && people && people.live > 0 ? (
                  <span className="ally-inbox__tab-count"> ({people.live})</span>
                ) : null}
              </button>
            ))}
          </div>
          <div className="ally-inbox__selects">
            {/* UX2: where they chat, with how many people on each. It only filters what is shown
                (a button, so the staff read-only frame leaves it usable). FIX-14DEC 9: a dropdown,
                not a second row of chips. */}
            <Select
              label={INBOX.channelsLabel}
              showLabel={false}
              testId="inbox-channel"
              value={channel ?? ""}
              options={[undefined, ...CHANNELS].map(c => {
                const n = people ? (c ? people[c] : people.all) : undefined;
                const name = c ? INBOX.channels[c] : INBOX.channels.all;
                return { value: c ?? "", label: n === undefined ? name : `${name} (${n})` };
              })}
              onChange={value => set("channel", value || null)}
            />
            {!locked && (
              <Select
                label={INBOX.allAssistants}
                showLabel={false}
                value={chatbotId ?? ""}
                options={[
                  { value: "", label: INBOX.allAssistants },
                  ...(bots?.chatbots ?? []).map(b => ({ value: b.id, label: b.name })),
                ]}
                onChange={value => set("assistant", value || null)}
              />
            )}
          </div>
        </div>
        {!isLoading && items.length === 0 && (
          <div className="ally-empty" data-testid="inbox-empty">
            {view === "needs_person" ? (
              <p>
                {INBOX.nobodyWaiting}
                {people && people.all > 0 && (
                  <>
                    {" · "}
                    <Button
                      type="button"
                      variant="bare"
                      className="ally-link ally-inbox__see-all"
                      onClick={() => set("view", "all")}
                    >
                      {people.all === 1 ? INBOX.seeOne : fill(INBOX.seeAll, { n: people.all })}
                    </Button>
                  </>
                )}
              </p>
            ) : (
              <p>{INBOX.empty}</p>
            )}
          </div>
        )}
        <ul className="ally-inbox__list" data-testid="inbox-list">
          {items.map(item => (
            <li key={item.id}>
              <button
                type="button"
                className="ally-inbox__item"
                aria-current={item.id === selected ? "true" : undefined}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  next.set("conversation", item.id);
                  next.set("bot", item.chatbotId);
                  setParams(next);
                }}
              >
                <span className="ally-inbox__item-top">
                  <span className="ally-inbox__who">
                    <ChannelIcon chat={item} />
                    <strong>{item.visitor}</strong>
                  </span>
                  <span className="ally-small">{ago(item.lastMessageAt)}</span>
                </span>
                <span className="ally-small ally-inbox__preview">{item.preview}</span>
                <span className="ally-inbox__tags">
                  {/* FIX-14DEC 9: one tag, the most urgent: Safety, then waiting (and why), then
                      who is replying. How many chats goes in the grey line. */}
                  <ItemTag item={item} />
                  <span className="ally-small">
                    {locked ? channelLabel(item) : `${item.assistant} · ${channelLabel(item)}`}
                    {(item.chats ?? 1) > 1 && (
                      <span data-testid="inbox-chats">
                        {" · "}
                        {fill(TF1_COPY.inbox.chats, { n: item.chats ?? 1 })}
                      </span>
                    )}
                  </span>
                  {item.unread > 0 && (
                    <span className="ally-inbox__unread" aria-label={`${item.unread} unread`}>
                      {item.unread}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <main className="ally-inbox__main">
        {selected && currentBot ? (
          <>
            <button
              type="button"
              className="ally-link ally-inbox__back"
              onClick={() => set("conversation", null)}
            >
              {INBOX.back}
            </button>
            <ChatView
              chatbotId={currentBot}
              id={selected}
              me={user?.id ?? null}
              canAddToCheckup={
                !readOnly &&
                chatbotAccess((bots?.chatbots ?? []).find(b => b.id === currentBot)).build
              }
              onForbidden={readOnly ? onForbidden : undefined}
              onOpenConversation={conversation => set("conversation", conversation)}
            />
          </>
        ) : (
          <div className="ally-inbox__nothing">
            <Orb size={40} />
            <p className="ally-body">{items.length ? INBOX.pickChat : INBOX.empty}</p>
          </div>
        )}
      </main>
    </div>
  );
};

import React, { useState } from "react";

import { Button, Textarea } from "@ally-ui-mono/design-system";
import {
  useAddAccessEntriesMutation,
  useGetAccessListQuery,
  useGetBotPageQuery,
  useRemoveAccessEntryMutation,
  useUpdateChatbotMutation,
} from "@api";
import type { AccessEntryInput } from "@api";
import { Input } from "@components/v2";
import { ChatbotAccessMode } from "@types";

import { ACCESS_COPY as C } from "../../Credits/copy";
import { copyToClipboard } from "../../WhatsAppBot/shared";
import { isCareTeam } from "../careTeam";
import { MD1 } from "../copy/md1";
import { TF1_COPY } from "../copy/tf1";
import { WA_C } from "../copy/waC";
import { Group } from "../fields";
import { InlineConfirm } from "../ui/List";
import { useChecklistMark } from "../useChecklistMark";
import { useHomeField } from "../useHomeField";

import type { SectionProps } from "./props";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What a person typed to what the list stores: +E.164 for a phone, lower case for an email. */
export const normalisePhone = (raw: string): string | null => {
  let digits = raw.replace(/[^\d]/g, "");
  if (!/^[+\d(][\d\s()+.-]*$/.test(raw.trim())) return null;
  // WA-C §4: a 10-digit number without a country code is Indian (as WA-B's import reads it).
  if (!raw.trim().startsWith("+") && digits.length === 11 && digits.startsWith("0"))
    digits = digits.slice(1);
  if (!raw.trim().startsWith("+") && digits.length === 10) digits = `91${digits}`;
  return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : null;
};

/** WA-C §4: "Rohan Mehta 98111 12222" is a name and a phone. */
const NAMED_PHONE = /^(.*?[^\d\s+()-].*?)\s+([+\d(][\d\s()+.-]{6,})$/;

/**
 * Splits pasted text (lines, commas, semicolons) into entries; the first bad one is returned.
 * UX2: `emailsOnly` (the invite box, for now) refuses a phone number as `phone`, since the chat
 * page signs people in by email only; WA-C §4 brings phone invites back with WhatsApp sign-in.
 */
export const parseEntries = (
  text: string,
  options: { emailsOnly?: boolean } = {},
): { entries: AccessEntryInput[]; bad: string | null; phone?: boolean } => {
  const parts = text
    .split(/[\n,;]+/)
    .map(p => p.trim())
    .filter(Boolean);
  const entries: AccessEntryInput[] = [];
  for (const part of parts) {
    if (EMAIL.test(part)) {
      entries.push({ kind: "email", value: part.toLowerCase() });
      continue;
    }
    const named = NAMED_PHONE.exec(part);
    const phone = normalisePhone(named ? named[2] : part);
    if (!phone) return { entries, bad: part };
    if (options.emailsOnly) return { entries, bad: part, phone: true };
    entries.push({
      kind: "phone",
      value: phone,
      ...(named ? { label: named[1].trim().slice(0, 80) } : {}),
    });
  }
  return { entries, bad: null };
};

/**
 * Channels -> Who may chat (stage 6): the chatbot's invite list. Invite only is the one mode for
 * now. Removing someone takes effect at once (the engine reads the list on every message).
 */
export const WhoMayChat: React.FC<SectionProps> = ({ bot, home, canEdit }) => {
  const { data, isError } = useGetAccessListQuery(bot.id);
  const { data: page } = useGetBotPageQuery(bot.id);
  const link = page?.saved ? page.link : null;
  // FX21 TA-4: "Anyone with the link" is offered once the platform allows public pages.
  const publicAllowed = Boolean(page?.publicAllowed);
  const [copied, setCopied] = useState(false);
  // UX3 (U5): copying the link or sharing it on WhatsApp ticks "Share the link".
  const markShared = useChecklistMark(bot.id, canEdit);
  const [add, { isLoading: adding }] = useAddAccessEntriesMutation();
  const [remove] = useRemoveAccessEntryMutation();
  const [update] = useUpdateChatbotMutation();
  const [text, setText] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // The entry waiting for "Remove? Remove / Cancel" (TF1 round 2): nobody is removed on one click.
  const [confirming, setConfirming] = useState<string | null>(null);
  // TF1: the page's own access decides who can open the link (public needs no sign-in).
  const pageAccess = home?.fields?.pageAccess?.value ?? "invite";
  const inviteListed = () => {
    if (bot.accessMode !== ChatbotAccessMode.LISTED) {
      void update({ id: bot.id, accessMode: ChatbotAccessMode.LISTED });
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    // WA-C §4: phones again, now that the chat page signs them in by WhatsApp.
    const { entries, bad } = parseEntries(text);
    if (bad) return setMessage({ ok: false, text: WA_C.invite.invalid(bad) });
    if (entries.length === 0) return setMessage({ ok: false, text: C.add.nothing });
    try {
      const result = await add({ id: bot.id, entries }).unwrap();
      setText("");
      // RX1 K29: one new person is named, with how many are on the list now.
      const [only] = entries;
      setMessage({
        ok: true,
        text:
          entries.length === 1 && result.added === 1
            ? C.add.addedOne(only.label ?? only.value, (data?.length ?? 0) + 1)
            : C.add.added(result.added, result.skipped),
      });
    } catch (error) {
      // FX1 N4: the server's own reason ("Only people in your organisation can use it…").
      const reason = (error as { data?: { message?: unknown } })?.data?.message;
      setMessage({ ok: false, text: typeof reason === "string" && reason ? reason : C.add.failed });
    }
  };

  const removeEntry = async (entryId: string) => {
    setConfirming(null);
    try {
      await remove({ id: bot.id, entryId }).unwrap();
      setMessage(null);
    } catch {
      setMessage({ ok: false, text: C.list.removeFailed });
    }
  };

  const hasPhone = (data ?? []).some(e => e.kind === "phone");

  return (
    <Group title={C.title} hint={C.hint} testId="who-may-chat" block="who-can-use-it">
      {/* TF1 round 2: an organisation-only page (the onboarding template) switches the same way. */}
      {/* MD1: a care-team assistant is for invited staff of the organisation, locked. */}
      {isCareTeam(home) ? (
        <p className="ally-field__hint" data-testid="care-team-access">
          {MD1.access}
        </p>
      ) : (pageAccess !== "invite" || publicAllowed) && home?.fields?.pageAccess ? (
        <PublicPageSwitch
          bot={bot}
          canEdit={canEdit}
          field={home.fields.pageAccess}
          onInvite={inviteListed}
          publicAllowed={publicAllowed}
        />
      ) : (
        <AccessChoices
          botId={bot.id}
          canEdit={canEdit}
          pageAccess={pageAccess}
          onInvite={inviteListed}
        />
      )}

      {canEdit && (
        <form onSubmit={submit} noValidate>
          <div className="ally-access__add-head">
            <label className="ally-field__label" htmlFor={`access-add-${bot.id}`}>
              {WA_C.invite.label}
            </label>
          </div>
          <Textarea
            id={`access-add-${bot.id}`}
            rows={3}
            value={text}
            placeholder={WA_C.invite.placeholder}
            onChange={e => setText(e.target.value)}
          />
          <p className="ally-field__hint">{WA_C.invite.hint}</p>
          {/* CR4 B19: the budget is split equally among the people invited here. */}
          <p className="ally-field__hint" data-testid="access-share-note">
            {C.shareNote}
          </p>
          <Button variant="secondary" type="submit" disabled={adding}>
            {C.add.action}
          </Button>
        </form>
      )}
      {link && (
        <div className="ally-btn-row" data-testid="access-share">
          <Button
            variant="secondary"
            type="button"
            onClick={() => {
              void copyToClipboard(link);
              setCopied(true);
              markShared("shared");
            }}
          >
            {copied ? C.share.copied : C.share.copy}
          </Button>
          <a
            className="ally-link"
            href={`https://wa.me/?text=${encodeURIComponent(C.share.message(bot.name, link))}`}
            target="_blank"
            rel="noreferrer"
            data-testid="access-share-whatsapp"
            onClick={() => markShared("shared")}
          >
            {C.share.whatsapp}
          </a>
        </div>
      )}
      {message && (
        <p
          className={message.ok ? "ally-field__hint" : "ally-error"}
          role={message.ok ? "status" : "alert"}
          data-testid="access-message"
        >
          {message.text}
        </p>
      )}
      {hasPhone && (
        <p className="ally-field__hint" data-testid="access-whatsapp-note">
          {WA_C.invite.whatsappNote}
        </p>
      )}

      {isError && (
        <p className="ally-error" role="alert">
          {C.list.loadFailed}
        </p>
      )}
      {data && data.length === 0 && (
        <p className="ally-body" data-testid="access-empty">
          {pageAccess === "public" ? TF1_COPY.access.emptyWhilePublic : C.list.empty}
        </p>
      )}
      {data && data.length > 0 && (
        <table className="ally-table" style={{ width: "100%" }} data-testid="access-list">
          <thead>
            <tr>
              <th align="left">{C.list.columns.who}</th>
              <th align="left">{C.list.columns.kind}</th>
              <th align="left">{C.list.columns.status}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.map(entry => (
              <tr key={entry.id} data-testid="access-entry">
                <td>{entry.label ? `${entry.label} (${entry.value})` : entry.value}</td>
                <td>
                  {entry.kind === "phone"
                    ? WA_C.invite.phoneKind
                    : (C.list.kinds[entry.kind] ?? entry.kind)}
                  {entry.kind === "phone" && link && (
                    <PhoneInvite
                      phone={entry.value}
                      name={entry.label ?? null}
                      assistant={bot.name}
                      link={link}
                      onShared={() => markShared("shared")}
                    />
                  )}
                </td>
                <td>
                  {/* Phone and email entries only: users and organisations have nothing to prove. */}
                  {entry.outsideOrganisation && pageAccess === "organisation" ? (
                    <span data-testid="access-outside">{C.list.outside}</span>
                  ) : entry.everMatched === undefined ? (
                    "—"
                  ) : entry.everMatched ? (
                    C.list.matched
                  ) : (
                    C.list.never
                  )}
                </td>
                <td>
                  {canEdit &&
                    (confirming === entry.id ? (
                      <InlineConfirm
                        question={C.list.removeConfirm(entry.label || entry.value)}
                        confirmLabel={C.list.removeYes}
                        cancelLabel={C.list.removeCancel}
                        onConfirm={() => void removeEntry(entry.id)}
                        onCancel={() => setConfirming(null)}
                      />
                    ) : (
                      <Button
                        variant="ghost"
                        type="button"
                        aria-label={C.list.remove(entry.value)}
                        onClick={() => setConfirming(entry.id)}
                      >
                        ×
                      </Button>
                    ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="ally-small" data-testid="access-team-pointer">
        {C.teamPointer}
      </p>
    </Group>
  );
};

/**
 * TF1 (25 Nov): who can chat, as choices. Public is shown but off for now; a page that is
 * public already shows it selected, so the owner sees the truth and can switch to Invite only.
 */
const AccessChoices: React.FC<{
  botId: string;
  canEdit: boolean;
  pageAccess: string;
  onInvite: () => void;
  /** TF1 round 2: shown, and selectable, while the page is organisation-only. */
  onOrganisation?: () => void;
  /** FX21 TA-4: Public as a working choice, while the platform allows it (after a confirm). */
  onPublic?: () => void;
  error?: string | null;
}> = ({ botId, canEdit, pageAccess, onInvite, onOrganisation, onPublic, error }) => {
  const [confirmingPublic, setConfirmingPublic] = useState(false);
  return (
    <>
      <fieldset className="ally-home__choices" disabled={!canEdit}>
        <legend className="ally-sr-only">{C.mode.label}</legend>
        {onOrganisation && (
          <label
            className={`ally-home__choice${pageAccess === "organisation" ? " is-on" : ""}`}
            data-testid="access-organisation"
          >
            <Input
              type="radio"
              name={`access-mode-${botId}`}
              checked={pageAccess === "organisation"}
              onChange={onOrganisation}
            />
            <span>
              <span className="ally-home__strong">{TF1_COPY.access.organisationChoice}</span>
              <span className="ally-field__hint">{TF1_COPY.access.organisationChoiceHint}</span>
            </span>
          </label>
        )}
        <label className={`ally-home__choice${pageAccess === "invite" ? " is-on" : ""}`}>
          <Input
            type="radio"
            name={`access-mode-${botId}`}
            checked={pageAccess === "invite"}
            onChange={onInvite}
          />
          <span>
            <span className="ally-home__strong">{C.mode.listed}</span>
            <span className="ally-field__hint">{C.mode.listedHint}</span>
          </span>
        </label>
        {/* UX2: Public is hidden until it exists; a page that is public already still shows it.
          FX21 TA-4: once the platform allows it, it is a choice that works. */}
        {(pageAccess === "public" || onPublic) && (
          <label
            className={`ally-home__choice${pageAccess === "public" ? " is-on" : ""}`}
            data-testid="access-public"
          >
            <Input
              type="radio"
              name={`access-mode-${botId}`}
              checked={pageAccess === "public"}
              disabled={!onPublic}
              readOnly={!onPublic}
              onChange={onPublic ? () => setConfirmingPublic(true) : undefined}
              aria-label={onPublic ? TF1_COPY.access.publicOpen : TF1_COPY.access.publicChoiceLabel}
            />
            <span>
              <span className="ally-home__strong">
                {onPublic ? TF1_COPY.access.publicOpen : TF1_COPY.access.publicChoice}
              </span>
              <span className="ally-field__hint">
                {onPublic ? TF1_COPY.access.publicOpenHint : TF1_COPY.access.publicChoiceHint}
              </span>
            </span>
          </label>
        )}
      </fieldset>
      {onPublic && confirmingPublic && pageAccess !== "public" && (
        <InlineConfirm
          question={TF1_COPY.access.publicConfirm}
          confirmLabel={TF1_COPY.access.publicConfirmYes}
          cancelLabel={TF1_COPY.access.publicConfirmNo}
          onConfirm={() => {
            setConfirmingPublic(false);
            onPublic();
          }}
          onCancel={() => setConfirmingPublic(false)}
        />
      )}
      {/* TF1 B2: who can chat now, in one plain line, from the page's own access. */}
      <p className="ally-field__hint" data-testid="who-can-chat-line">
        {pageAccess === "organisation"
          ? TF1_COPY.access.organisation
          : pageAccess === "public"
            ? TF1_COPY.access.public
            : TF1_COPY.access.invite}
      </p>
      {pageAccess === "public" && (
        <p className="ally-field__hint" data-testid="access-public-now">
          {TF1_COPY.access.publicNow}
        </p>
      )}
      {error && (
        <p className="ally-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
};

/**
 * A page that is public or organisation-only now: choosing Invite only (or Organisation only)
 * saves the page's own access, which decides who can open the link.
 */
const PublicPageSwitch: React.FC<{
  bot: SectionProps["bot"];
  canEdit: boolean;
  field: NonNullable<SectionProps["home"]>["fields"]["pageAccess"];
  onInvite: () => void;
  publicAllowed?: boolean;
}> = ({ bot, canEdit, field, onInvite, publicAllowed }) => {
  const access = useHomeField(bot.id, "pageAccess", field, TF1_COPY.access.switchFailed);
  return (
    <AccessChoices
      botId={bot.id}
      canEdit={canEdit}
      pageAccess={access.value}
      error={access.error}
      onInvite={() => {
        access.set("invite", { now: true });
        onInvite();
      }}
      onOrganisation={
        field.value === "organisation" || access.value === "organisation"
          ? () => access.set("organisation", { now: true })
          : undefined
      }
      // FX21 TA-4: saved to the page's own access at once, like Invite only (the server checks
      // the platform still allows public pages).
      onPublic={publicAllowed ? () => access.set("public", { now: true }) : undefined}
    />
  );
};

/**
 * WA-C §4: one invited phone's own invite. "Share invite on WhatsApp" opens the owner's WhatsApp
 * with a message to that person; "Copy link" copies the chat link. Ally sends nothing.
 */
const PhoneInvite: React.FC<{
  phone: string;
  name: string | null;
  assistant: string;
  link: string;
  onShared: () => void;
}> = ({ phone, name, assistant, link, onShared }) => {
  const [copied, setCopied] = useState(false);
  const first = name?.trim().split(/\s+/)[0] ?? null;
  return (
    <span className="ally-btn-row" data-testid="access-phone-invite">
      <a
        className="ally-link"
        href={`https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(
          WA_C.invite.message(first, assistant, link),
        )}`}
        target="_blank"
        rel="noreferrer"
        data-testid="access-invite-whatsapp"
        onClick={onShared}
      >
        {WA_C.invite.shareInvite}
      </a>
      <Button
        variant="ghost"
        type="button"
        onClick={() => {
          void copyToClipboard(link);
          setCopied(true);
          onShared();
        }}
      >
        {copied ? WA_C.invite.copied : WA_C.invite.copyLink}
      </Button>
    </span>
  );
};

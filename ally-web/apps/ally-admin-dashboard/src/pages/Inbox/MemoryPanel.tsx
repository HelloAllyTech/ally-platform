import React, { useState } from "react";

import { Link } from "react-router-dom";

import { Button as DsButton, InlineMessage, Input, Tag } from "@ally-ui-mono/design-system";
import {
  useEditMemoryLineMutation,
  useForgetMemoryLineMutation,
  useForgetPersonMutation,
  useGetPersonMemoryQuery,
  type MemoryLine,
} from "@api";

import { INBOX, fill } from "./copy";
import { useReadOnly } from "../AssistantHome/readOnly";
import { Sheet } from "../AssistantHome/ui/Sheet";

const t = INBOX.memory;

/** Open items first, then preferences, then context: the order the assistant reads them in. */
const ORDER: MemoryLine["section"][] = ["open_items", "preferences", "context"];

/** "12 Nov": the day they last said it, never with the year. */
const dayOf = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

const errorOf = (failure: unknown): string => {
  const code = (failure as { data?: { code?: string } })?.data?.code;
  return code === "never_store" ? t.neverStore : code === "invalid" ? t.invalid : t.editFailed;
};

/** One line: its text, where it came from, and Forget and Edit for editors. */
const Line: React.FC<{
  chatbotId: string;
  line: MemoryLine;
  /** Said in the chat open beside it. */
  here: boolean;
  canEdit: boolean;
  onOpenSource: (line: MemoryLine) => void;
  onForgotten: () => void;
}> = ({ chatbotId, line, here, canEdit, onOpenSource, onForgotten }) => {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(line.text);
  const [error, setError] = useState<string | null>(null);
  const [edit, editing$] = useEditMemoryLineMutation();
  const [forget, forgetting] = useForgetMemoryLineMutation();

  const save = async () => {
    setError(null);
    const value = text.trim();
    if (!value || value.length > 200) {
      setError(t.invalid);
      return;
    }
    try {
      await edit({ chatbotId, id: line.id, text: value }).unwrap();
      setEditing(false);
    } catch (failure) {
      setError(errorOf(failure));
    }
  };

  return (
    <li className="ally-memory__line" data-testid="memory-line">
      {editing ? (
        <div className="ally-memory__edit">
          <Input
            aria-label={t.edit}
            value={text}
            maxLength={200}
            autoFocus
            onChange={event => setText(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter") void save();
              if (event.key === "Escape") setEditing(false);
            }}
          />
          <div className="ally-inbox__btn-row">
            <DsButton
              variant="secondary"
              type="button"
              disabled={editing$.isLoading}
              onClick={() => void save()}
            >
              {t.save}
            </DsButton>
            <DsButton
              variant="secondary"
              type="button"
              onClick={() => {
                setEditing(false);
                setText(line.text);
                setError(null);
              }}
            >
              {t.cancel}
            </DsButton>
          </div>
        </div>
      ) : (
        <p className="ds-type-body">{line.text}</p>
      )}
      <p className="ds-type-body-compact ally-inbox__small ally-memory__meta">
        {line.sourceMessageId ? (
          <DsButton variant="link" type="button" onClick={() => onOpenSource(line)}>
            {fill(here ? t.saidHere : t.saidEarlier, { date: dayOf(line.saidAt) })}
          </DsButton>
        ) : (
          <span>{dayOf(line.saidAt)}</span>
        )}
        <span>
          {" · "}
          {line.expiresAt ? fill(t.keptUntil, { date: dayOf(line.expiresAt) }) : t.keptForever}
        </span>
        {line.sourceKind === "owner" && <span> · {t.byTeam}</span>}
      </p>
      {error && (
        <p className="ds-type-body-compact ally-inbox__small ally-memory__error" role="alert">
          {error}
        </p>
      )}
      {canEdit && !editing && (
        <div className="ally-inbox__btn-row">
          <DsButton
            variant="link"
            type="button"
            aria-label={fill(t.forgetLine, { line: line.text })}
            disabled={forgetting.isLoading}
            onClick={async () => {
              try {
                await forget({ chatbotId, id: line.id }).unwrap();
                onForgotten();
              } catch {
                setError(t.editFailed);
              }
            }}
          >
            {t.forget}
          </DsButton>
          <DsButton variant="link" type="button" onClick={() => setEditing(true)}>
            {t.edit}
          </DsButton>
        </div>
      )}
    </li>
  );
};

/** Asks once before everything about a person is forgotten; Keep is the safe choice. */
const ForgetPersonDialog: React.FC<{
  chatbotId: string;
  contactId: string;
  name: string | null;
  onClose: () => void;
  onDone: () => void;
}> = ({ chatbotId, contactId, name, onClose, onDone }) => {
  const [forgetPerson, { isLoading }] = useForgetPersonMutation();
  const [failed, setFailed] = useState(false);
  const title = name ? fill(t.confirmTitle, { name }) : t.confirmTitleNoName;
  return (
    <Sheet side="center" label={title} onClose={onClose} testId="forget-person">
      <div className="ally-memory__remove">
        <h2 className="ds-type-h3">{title}</h2>
        <p className="ds-type-body-compact ally-inbox__small">{t.confirmBody}</p>
        {failed && (
          <p className="ds-type-body-compact ally-inbox__small ally-memory__error" role="alert">
            {t.editFailed}
          </p>
        )}
        <div className="ally-memory__remove-actions">
          <DsButton variant="secondary" type="button" onClick={onClose}>
            {t.keep}
          </DsButton>
          <DsButton
            variant="danger"
            type="button"
            disabled={isLoading}
            onClick={async () => {
              setFailed(false);
              try {
                await forgetPerson({ chatbotId, contactId }).unwrap();
                onDone();
              } catch {
                setFailed(true);
              }
            }}
          >
            {t.confirm}
          </DsButton>
        </div>
      </div>
    </Sheet>
  );
};

/**
 * What the assistant remembers about the person in this chat (chunk 8a): their notes by section,
 * each with the day they said it and a link to that message; Forget and Edit on each line, and
 * Forget this person, for editors. With memory off, one line and the way to the switch.
 */
export const MemoryPanel: React.FC<{
  chatbotId: string;
  contactId: string;
  conversationId: string;
  canEdit: boolean;
  onOpenSource: (conversationId: string, messageId: string) => void;
}> = ({ chatbotId, contactId, conversationId, canEdit: canEditProp, onOpenSource }) => {
  // Ally staff's read-only view: the memory is shown, never forgotten or edited.
  const readOnly = useReadOnly();
  const canEdit = canEditProp && !readOnly;
  const { data, isLoading, isError, refetch } = useGetPersonMemoryQuery({
    chatbotId,
    contactId,
    conversationId,
  });
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const title = data?.name ? fill(t.title, { name: data.name }) : t.titleNoName;
  const open = (line: MemoryLine) =>
    line.sourceMessageId &&
    onOpenSource(line.sourceConversationId ?? conversationId, line.sourceMessageId);

  let body: React.ReactNode;
  if (isLoading) {
    body = <div className="ally-memory__loading" aria-busy="true" />;
  } else if (isError || !data) {
    body = (
      <InlineMessage tone="warning">
        {t.loadFailed}{" "}
        <DsButton variant="link" type="button" onClick={() => void refetch()}>
          {t.retry}
        </DsButton>
      </InlineMessage>
    );
  } else {
    const notes =
      !data.on && !data.lines.length ? (
        <p className="ds-type-body-compact ally-inbox__small" data-testid="memory-off">
          {t.off}{" "}
          {!readOnly && <Link to={`/assistants/${chatbotId}?section=settings`}>{t.turnOn}</Link>}
        </p>
      ) : !data.lines.length ? (
        <p className="ds-type-body-compact ally-inbox__small">{t.empty}</p>
      ) : (
        ORDER.filter(section => data.lines.some(l => l.section === section)).map(section => (
          <div key={section} className="ally-memory__section">
            <h5 className="ally-memory__heading ds-type-label">{t.sections[section]}</h5>
            <p className="ds-type-body-compact ally-inbox__small ally-memory__hint">
              {t.sectionHints[section]}
            </p>
            <ul className="ally-memory__lines">
              {data.lines
                .filter(l => l.section === section)
                .map(line => (
                  <Line
                    key={line.id}
                    chatbotId={chatbotId}
                    line={line}
                    here={line.sourceConversationId === conversationId}
                    canEdit={canEdit}
                    onOpenSource={open}
                    onForgotten={() => setNotice(t.forgotten)}
                  />
                ))}
            </ul>
          </div>
        ))
      );
    body = (
      <>
        {(data.on || data.lines.length > 0) && (
          <p className="ds-type-body-compact ally-inbox__small ally-memory__intro">
            {data.name ? fill(t.intro, { name: data.name }) : t.introNoName}
          </p>
        )}
        <section className="ally-memory__block" aria-label={t.about}>
          <h4 className="ds-type-body-compact ally-memory__title">{t.about}</h4>
          <dl className="ally-memory__facts">
            <div>
              <dt className="ds-type-body-compact ally-inbox__small">{t.name}</dt>
              <dd>
                {data.name ?? (
                  <span className="ds-type-body-compact ally-inbox__small">{t.noName}</span>
                )}
              </dd>
            </div>
          </dl>
          {data.beforeChat.length > 0 && (
            <>
              <h5 className="ally-memory__heading ds-type-label">{t.beforeChat}</h5>
              <p className="ds-type-body-compact ally-inbox__small ally-memory__hint">
                {t.beforeChatHint}
              </p>
              <dl className="ally-memory__facts" data-testid="memory-before-chat">
                {data.beforeChat.map(answer => (
                  <div key={answer.label}>
                    <dt className="ds-type-body-compact ally-inbox__small">{answer.label}</dt>
                    <dd>{answer.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </section>
        <section className="ally-memory__block" aria-label={t.notes}>
          <h4 className="ds-type-body-compact ally-memory__title">{t.notes}</h4>
          {notes}
        </section>
        {data.summary && (
          <section className="ally-memory__block" aria-label={t.summary}>
            <h4 className="ds-type-body-compact ally-memory__title">{t.summary}</h4>
            <p className="ds-type-body-compact ally-inbox__small ally-memory__hint">
              {t.summaryHint}
            </p>
            <p className="ds-type-body ally-memory__summary" data-testid="memory-summary">
              {data.summary}
            </p>
          </section>
        )}
        {data.chatEndNote && (
          <section
            className="ally-memory__block"
            aria-label={t.chatEnd}
            data-testid="memory-chat-end"
          >
            <h4 className="ds-type-body-compact ally-memory__title">{t.chatEnd}</h4>
            <p className="ds-type-body-compact ally-inbox__small ally-memory__hint">
              {data.chatEndNote.reason === "handover" ? t.chatEndHandover : t.chatEndIdle}{" "}
              {t.chatEndStaff}
            </p>
            <p className="ds-type-body ally-memory__summary">{data.chatEndNote.summary}</p>
            {data.chatEndNote.asks.length > 0 && (
              <>
                <h5 className="ally-memory__heading ds-type-label">{t.chatEndAsks}</h5>
                <ul className="ally-memory__lines">
                  {data.chatEndNote.asks.map(ask => (
                    <li key={ask} className="ds-type-body-compact ally-inbox__small">
                      {ask}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {data.chatEndNote.openItems.length > 0 && (
              <>
                <h5 className="ally-memory__heading ds-type-label">{t.chatEndOpen}</h5>
                <ul className="ally-memory__lines">
                  {data.chatEndNote.openItems.map(item => (
                    <li key={item} className="ds-type-body-compact ally-inbox__small">
                      {item}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
        {data.on && data.neverStore.length > 0 && (
          <section className="ally-memory__block" aria-label={t.neverKeeps}>
            <h4 className="ds-type-body-compact ally-memory__title">{t.neverKeeps}</h4>
            <ul className="ally-memory__never">
              {data.neverStore.map(item => (
                <li key={item}>
                  <Tag>{item}</Tag>
                </li>
              ))}
            </ul>
            {!readOnly && (
              <Link
                className="ds-type-body-compact ally-inbox__small ally-memory__link"
                to={`/assistants/${chatbotId}?section=settings`}
              >
                {t.changeNever}
              </Link>
            )}
          </section>
        )}
      </>
    );
  }

  return (
    <aside className="ally-memory" aria-label={title} data-testid="memory-panel">
      <h3 className="ds-type-h4">{title}</h3>
      {body}
      {notice && (
        <p className="ds-type-body-compact ally-inbox__small" role="status">
          {notice}
        </p>
      )}
      {/* FX20 J (T20-18): whenever there is something to forget (a name, a line, a summary),
          memory on or off. With memory off the name stayed, and the button was hidden. */}
      {canEdit && data && Boolean(data.lines.length > 0 || data.name || data.summary) && (
        <DsButton variant="link" type="button" onClick={() => setConfirming(true)}>
          {t.forgetPerson}
        </DsButton>
      )}
      {confirming && (
        <ForgetPersonDialog
          chatbotId={chatbotId}
          contactId={contactId}
          name={data?.name ?? null}
          onClose={() => setConfirming(false)}
          onDone={() => {
            setConfirming(false);
            setNotice(t.forgotPerson);
          }}
        />
      )}
    </aside>
  );
};

import React, { useRef } from "react";

import {
  Button,
  FileInput,
  type FileInputHandle,
  Input as DsInput,
  Link,
} from "@ally-ui-mono/design-system";
import type { InboxAttachment, InboxDeliveryStatus, InboxMessage } from "@api";

import { fill, INBOX_WA, TEAM_FILE_LIMITS_MB } from "./copy";

/**
 * WA-A §3: WhatsApp's ticks on a message sent to the person: one for sent, two for delivered, two
 * coloured for read; a failed send says so, with its reason in plain words. The label is the
 * accessible name, so the ticks are never the only signal.
 */
export const DeliveryTicks: React.FC<{
  status: InboxDeliveryStatus;
  failedReason?: string | null;
}> = ({ status, failedReason }) => {
  const label = INBOX_WA.delivery[status];
  if (status === "failed") {
    return (
      <p
        className="ds-type-body-compact ally-inbox__small ally-inbox__failed"
        role="note"
        data-testid="inbox-delivery"
      >
        <span aria-hidden="true">!</span> {label}
        {failedReason ? `: ${failedReason}` : ""}
      </p>
    );
  }
  return (
    <span
      className={`ds-type-caption ally-inbox__ticks ally-inbox__ticks--${status}`}
      title={label}
      aria-label={label}
      role="img"
      data-testid="inbox-delivery"
    >
      {status === "sent" ? "✓" : "✓✓"}
    </span>
  );
};

/**
 * WA-A §1–2: a voice note (playable, with its transcript), a photo, a document, or (MM1) a video.
 * A file the assistant sent from the library says which one above it ("Sent: Clinic map").
 */
export const MessageFiles: React.FC<{ attachments: InboxAttachment[] }> = ({ attachments }) => (
  <>
    {attachments.map((a, i) => (
      <div key={i} className="ally-inbox__file" data-testid={`inbox-file-${a.kind}`}>
        {a.title && (
          <p
            className="ds-type-body-compact ally-inbox__small ally-inbox__file-label"
            data-testid="inbox-file-sent"
          >
            {fill(INBOX_WA.sentFile, { title: a.title })}
          </p>
        )}
        {a.kind === "audio" && (
          <>
            <p className="ds-type-body-compact ally-inbox__small ally-inbox__file-label">
              {INBOX_WA.voiceNote}
              {a.durationSec ? ` · ${Math.round(a.durationSec)} s` : ""}
            </p>
            {a.url ? (
              <audio controls preload="none" src={a.url} aria-label={INBOX_WA.voiceNote} />
            ) : (
              <p className="ds-type-body-compact ally-inbox__small">{INBOX_WA.fileNotStored}</p>
            )}
            {a.transcript ? (
              <p className="ds-type-body-compact ally-inbox__small ally-inbox__transcript">
                <span className="sr-only">{INBOX_WA.transcript}: </span>
                {a.transcript}
              </p>
            ) : (
              <p className="ds-type-body-compact ally-inbox__small ally-inbox__transcript">
                {a.transcriptError === "too_long" ? INBOX_WA.tooLong : INBOX_WA.noTranscript}
              </p>
            )}
          </>
        )}
        {a.kind === "image" &&
          (a.url ? (
            <a href={a.url} target="_blank" rel="noreferrer">
              <img
                className="ally-inbox__image"
                src={a.url}
                alt={a.caption ?? INBOX_WA.photo}
                loading="lazy"
              />
            </a>
          ) : (
            <p className="ds-type-body-compact ally-inbox__small">{INBOX_WA.fileNotStored}</p>
          ))}
        {a.kind === "video" &&
          (a.url ? (
            <video
              className="ally-inbox__image"
              controls
              preload="none"
              playsInline
              src={a.url}
              aria-label={a.title ?? a.caption ?? a.filename ?? undefined}
            />
          ) : (
            <p className="ds-type-body-compact ally-inbox__small">{INBOX_WA.fileNotStored}</p>
          ))}
        {a.kind === "document" &&
          (a.url ? (
            <Link href={a.url} target="_blank" rel="noreferrer">
              {fill(INBOX_WA.openFile, { name: a.filename ?? "file" })}
            </Link>
          ) : (
            <p className="ds-type-body-compact ally-inbox__small">{INBOX_WA.fileNotStored}</p>
          ))}
      </div>
    ))}
  </>
);

/** Whether a message shows ticks: one sent to the person on WhatsApp. */
export const showsDelivery = (m: InboxMessage, channel: string): boolean =>
  channel === "whatsapp" && m.role !== "user" && Boolean(m.status);

export const ACCEPTED_FILES =
  "image/jpeg,image/png,application/pdf,text/plain,application/msword," +
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document," +
  "application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet," +
  "application/vnd.ms-powerpoint," +
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/**
 * WA-A §3: what a WhatsApp reply can carry besides its text: one file, or up to 3 reply buttons
 * (BT1's interactive send). Rendered inside the reply form.
 */
export const ReplyExtras: React.FC<{
  file: File | null;
  onFile: (file: File | null) => void;
  buttons: string[] | null;
  onButtons: (buttons: string[] | null) => void;
  disabled?: boolean;
}> = ({ file, onFile, buttons, onButtons, disabled }) => {
  const picker = useRef<FileInputHandle>(null);
  return (
    <div className="ally-inbox__extras">
      {file ? (
        <p className="ds-type-body-compact ally-inbox__small" data-testid="inbox-attached">
          {file.name}{" "}
          <Button variant="link" type="button" onClick={() => onFile(null)}>
            {INBOX_WA.removeFile}
          </Button>
        </p>
      ) : (
        <>
          <Button
            variant="link"
            type="button"
            disabled={disabled}
            title={fill(INBOX_WA.attachHint, {
              imageMb: String(TEAM_FILE_LIMITS_MB.image),
              documentMb: String(TEAM_FILE_LIMITS_MB.document),
            })}
            onClick={() => picker.current?.open()}
          >
            {INBOX_WA.attach}
          </Button>
          <FileInput
            ref={picker}
            accept={ACCEPTED_FILES}
            disabled={disabled}
            data-testid="inbox-attach-input"
            onFiles={files => onFile(files[0] ?? null)}
          />
        </>
      )}
      {!file &&
        (buttons === null ? (
          <Button
            variant="link"
            type="button"
            disabled={disabled}
            title={INBOX_WA.buttonsHint}
            onClick={() => onButtons(["", "", ""])}
          >
            {INBOX_WA.addButtons}
          </Button>
        ) : (
          <fieldset className="ally-inbox__buttons">
            <legend className="ds-type-body-compact ally-inbox__small">
              {INBOX_WA.buttonsHint}
            </legend>
            {buttons.map((value, i) => (
              <DsInput
                key={i}
                maxLength={20}
                aria-label={fill(INBOX_WA.buttonLabel, { n: String(i + 1) })}
                value={value}
                disabled={disabled}
                onChange={event =>
                  onButtons(buttons.map((b, j) => (j === i ? event.target.value : b)))
                }
              />
            ))}
            <Button variant="link" type="button" onClick={() => onButtons(null)}>
              {INBOX_WA.removeFile}
            </Button>
          </fieldset>
        ))}
    </div>
  );
};

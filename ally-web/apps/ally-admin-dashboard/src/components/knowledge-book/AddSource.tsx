import React, { useId, useRef, useState } from "react";

import axios from "axios";

import {
  useCreateChatbotDocumentUploadUrlMutation,
  useCreatePrivateChatbotDocumentMutation,
} from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { BOOK } from "./copy";
import { errorMessage } from "./hooks";
import {
  ACCEPT_ATTRIBUTES,
  DOCUMENT_MAX_PASTE_CHARS,
  DOCUMENT_UPLOAD_FORMATS,
  FILE_SIZE_LIMITS,
} from "../../constants/file";

type How = "text" | "file" | "website";
type FileSource = keyof typeof DOCUMENT_UPLOAD_FORMATS;

const ACCEPT = [ACCEPT_ATTRIBUTES.PDF, ACCEPT_ATTRIBUTES.DOCX, ACCEPT_ATTRIBUTES.EPUB].join(",");

/** Which format a file is, by its type or extension (browsers report .epub loosely). */
const formatOf = (file: File): FileSource | null => {
  const name = file.name.toLowerCase();
  return (
    (Object.keys(DOCUMENT_UPLOAD_FORMATS) as FileSource[]).find(
      key =>
        file.type === DOCUMENT_UPLOAD_FORMATS[key].mime ||
        DOCUMENT_UPLOAD_FORMATS[key].extensions.some(ext => name.endsWith(ext)),
    ) ?? null
  );
};

/**
 * Add knowledge three ways from one place (K2): paste text, upload a file, or give a website. It
 * uses the assistant's existing private-document routes; the book then reads, sorts and prepares
 * the source on its own, and the Working indicator takes over. Starts from the Sources list.
 */
export const AddSource: React.FC<{ botId: string; onDone: () => void; onCancel: () => void }> = ({
  botId,
  onDone,
  onCancel,
}) => {
  const [how, setHow] = useState<How>("text");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createUploadUrl] = useCreateChatbotDocumentUploadUrlMutation();
  const [createDocument] = useCreatePrivateChatbotDocumentMutation();
  const input = useRef<HTMLInputElement>(null);
  const groupName = useId();
  const titleId = useId();
  const textId = useId();
  const urlId = useId();
  const fileId = useId();

  const choose = (picked: File | undefined) => {
    setError(null);
    if (!picked) return setFile(null);
    if (!formatOf(picked)) {
      setFile(null);
      return setError(BOOK.add.wrongType);
    }
    if (picked.size > FILE_SIZE_LIMITS.DOCUMENT) {
      setFile(null);
      return setError(BOOK.add.tooLarge);
    }
    setFile(picked);
  };

  const ready =
    how === "text"
      ? Boolean(title.trim() && text.trim())
      : how === "file"
        ? Boolean(file)
        : /^https?:\/\/\S+/i.test(url.trim());

  const submit = async () => {
    setError(null);
    if (how === "text" && (!title.trim() || !text.trim())) return setError(BOOK.add.needText);
    if (how === "text" && text.length > DOCUMENT_MAX_PASTE_CHARS)
      return setError(BOOK.add.tooLongText);
    if (how === "website" && !/^https?:\/\/\S+/i.test(url.trim()))
      return setError(BOOK.add.needUrl);
    setBusy(true);
    try {
      if (how === "text") {
        await createDocument({
          id: botId,
          title: title.trim(),
          sourceType: "paste",
          text,
        }).unwrap();
      } else if (how === "website") {
        const address = url.trim();
        await createDocument({
          id: botId,
          title: title.trim() || address.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, ""),
          sourceType: "url",
          sourceUrl: address,
        }).unwrap();
      } else if (file) {
        const format = formatOf(file) as FileSource;
        const contentType = DOCUMENT_UPLOAD_FORMATS[format].mime;
        const { presignedUrl, fileUrl } = await createUploadUrl({
          id: botId,
          fileName: file.name,
          fileSize: file.size,
          contentType,
        }).unwrap();
        await axios.put(presignedUrl, file, { headers: { "Content-Type": contentType } });
        await createDocument({
          id: botId,
          title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
          sourceType: format,
          fileUrl,
          fileName: file.name,
          contentType,
          sizeBytes: file.size,
        }).unwrap();
      }
      onDone();
    } catch (failure) {
      setError(errorMessage(failure) ?? BOOK.add.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="ally-kb__add-source ally-card"
      aria-label={BOOK.add.heading}
      data-testid="add-source"
      onSubmit={event => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={event => {
        if (event.key === "Escape") onCancel();
      }}
    >
      <h3 className="ally-home__subhead">{BOOK.add.heading}</h3>
      <fieldset className="ally-kb__how">
        <legend className="ally-sr-only">{BOOK.add.tabs.label}</legend>
        {(["text", "file", "website"] as const).map(option => (
          <label key={option} className="ally-kb__how-option">
            <input
              type="radio"
              name={groupName}
              value={option}
              checked={how === option}
              onChange={() => {
                setHow(option);
                setError(null);
              }}
            />
            {BOOK.add.tabs[option]}
          </label>
        ))}
      </fieldset>

      {how !== "website" && (
        <div className="ally-field">
          <label htmlFor={titleId}>{BOOK.add.titleLabel}</label>
          <input
            id={titleId}
            className="ally-input"
            value={title}
            maxLength={200}
            onChange={event => setTitle(event.target.value)}
          />
          <span className="ally-small">{BOOK.add.titleHint}</span>
        </div>
      )}

      {how === "text" && (
        <div className="ally-field">
          <label htmlFor={textId}>{BOOK.add.textLabel}</label>
          <textarea
            id={textId}
            className="ally-input"
            rows={8}
            value={text}
            onChange={event => setText(event.target.value)}
          />
          <span className="ally-small">{BOOK.add.textHint}</span>
        </div>
      )}
      {how === "file" && (
        <div className="ally-field">
          <label htmlFor={fileId}>{BOOK.add.fileLabel}</label>
          <input
            id={fileId}
            ref={input}
            type="file"
            accept={ACCEPT}
            className="ally-input"
            onChange={event => choose(event.target.files?.[0])}
          />
          <span className="ally-small">{BOOK.add.fileHint}</span>
        </div>
      )}
      {how === "website" && (
        <div className="ally-field">
          <label htmlFor={urlId}>{BOOK.add.urlLabel}</label>
          <input
            id={urlId}
            className="ally-input"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={url}
            onChange={event => setUrl(event.target.value)}
          />
          <span className="ally-small">{BOOK.add.urlHint}</span>
        </div>
      )}

      {error && (
        <p className="ally-error" role="alert">
          {error}
        </p>
      )}
      <div className="ally-btn-row">
        <Button variant={ButtonVariant.PRIMARY} type="submit" disabled={!ready || busy}>
          {busy ? BOOK.add.adding : BOOK.add.submit}
        </Button>
        <Button variant={ButtonVariant.TERTIARY} type="button" onClick={onCancel}>
          {BOOK.add.cancel}
        </Button>
      </div>
    </form>
  );
};

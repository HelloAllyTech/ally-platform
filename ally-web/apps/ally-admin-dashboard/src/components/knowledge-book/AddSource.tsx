import React, { useState } from "react";

import axios from "axios";

import {
  Button,
  Card,
  Field,
  FilePicker,
  Input,
  RadioGroup,
  Textarea,
} from "@ally-ui-mono/design-system";
import {
  useCreateChatbotDocumentUploadUrlMutation,
  useCreatePrivateChatbotDocumentMutation,
} from "@api";

import { BOOK } from "./copy";
import {
  KNOWLEDGE_FILE_ACCEPT as ACCEPT,
  type KnowledgeFileFormat as FileSource,
  knowledgeFormatOf as formatOf,
  uploadErrorText,
  uploadKnowledgeFile,
  uploadStep,
  websiteTitle,
} from "./upload";
import {
  DOCUMENT_MAX_PASTE_CHARS,
  DOCUMENT_UPLOAD_FORMATS,
  FILE_SIZE_LIMITS,
} from "../../constants/file";

type How = "text" | "file" | "website";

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
          title: title.trim() || websiteTitle(address),
          sourceType: "url",
          sourceUrl: address,
        }).unwrap();
      } else if (file) {
        const format = formatOf(file) as FileSource;
        const contentType = DOCUMENT_UPLOAD_FORMATS[format].mime;
        const fileUrl = await uploadKnowledgeFile(file, contentType, {
          createUrl: () =>
            createUploadUrl({
              id: botId,
              fileName: file.name,
              fileSize: file.size,
              contentType,
            }).unwrap(),
          put: (url, body, type) => axios.put(url, body, { headers: { "Content-Type": type } }),
        });
        await uploadStep("save", () =>
          createDocument({
            id: botId,
            title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
            sourceType: format,
            fileUrl,
            fileName: file.name,
            contentType,
            sizeBytes: file.size,
          }).unwrap(),
        );
      }
      onDone();
    } catch (failure) {
      setError(uploadErrorText(failure, BOOK.add.failed));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <form
        className="ally-kb__add-source"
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
        <RadioGroup
          label={BOOK.add.tabs.label}
          value={how}
          onValueChange={option => {
            setHow(option as typeof how);
            setError(null);
          }}
          options={(["text", "file", "website"] as const).map(option => ({
            value: option,
            label: BOOK.add.tabs[option],
          }))}
        />

        {how !== "website" && (
          <Field label={BOOK.add.titleLabel} hint={BOOK.add.titleHint}>
            <Input value={title} maxLength={200} onChange={event => setTitle(event.target.value)} />
          </Field>
        )}

        {how === "text" && (
          <Field label={BOOK.add.textLabel} hint={BOOK.add.textHint}>
            <Textarea rows={8} value={text} onChange={event => setText(event.target.value)} />
          </Field>
        )}
        {how === "file" && (
          <div className="ally-field">
            <FilePicker
              label={BOOK.add.fileLabel}
              accept={ACCEPT}
              onFiles={files => choose(files[0])}
              data-testid="add-source-file"
            />
            <span className="ds-type-body-compact text-ds-muted" role="status">
              {file ? file.name : BOOK.add.fileHint}
            </span>
          </div>
        )}
        {how === "website" && (
          <Field label={BOOK.add.urlLabel} hint={BOOK.add.urlHint}>
            <Input
              type="url"
              inputMode="url"
              placeholder="https://"
              value={url}
              onChange={event => setUrl(event.target.value)}
            />
          </Field>
        )}

        {error && (
          <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
            {error}
          </p>
        )}
        <div className="ally-btn-row">
          <Button variant="primary" type="submit" disabled={!ready || busy}>
            {busy ? BOOK.add.adding : BOOK.add.submit}
          </Button>
          <Button variant="secondary" type="button" onClick={onCancel}>
            {BOOK.add.cancel}
          </Button>
        </div>
      </form>
    </Card>
  );
};

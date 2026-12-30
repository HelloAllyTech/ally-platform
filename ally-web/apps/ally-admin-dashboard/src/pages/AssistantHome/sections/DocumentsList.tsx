import React, { useRef, useState } from "react";

import axios from "axios";
import { useSelector } from "react-redux";

import { Button } from "@ally-ui-mono/design-system";
import {
  useCreateChatbotDocumentUploadUrlMutation,
  useCreatePrivateChatbotDocumentMutation,
  useGetKbDocumentsQuery,
} from "@api";
import { Input } from "@components/v2";
import type { RootState } from "@store";
import { KbCorpus } from "@types";
import type { HomeDocument } from "@types";

import {
  uploadErrorText,
  uploadKnowledgeFile,
  uploadStep,
} from "../../../components/knowledge-book/upload";
import {
  ACCEPT_ATTRIBUTES,
  DOCUMENT_UPLOAD_FORMATS,
  FILE_SIZE_LIMITS,
} from "../../../constants/file";
import { Permissions } from "../../../constants/permissions";
import { HOME, fill } from "../copy";
import { Collapsed } from "../fields";
import { LoadFailed } from "./AccessLists";
import { ListError, ListRow, ListRows, ListSkeleton, RemoveButton } from "../ui/List";
import { useHomeList } from "../useHomeList";

const t = HOME.lists.documents;
const k = HOME.knows;

type FileSource = keyof typeof DOCUMENT_UPLOAD_FORMATS;
const ACCEPT = [ACCEPT_ATTRIBUTES.PDF, ACCEPT_ATTRIBUTES.DOCX, ACCEPT_ATTRIBUTES.EPUB].join(",");

/** Which format a file is, by its type or its extension (browsers report .epub loosely). */
const sourceOf = (file: File): FileSource | null => {
  const name = file.name.toLowerCase();
  return (
    (Object.keys(DOCUMENT_UPLOAD_FORMATS) as FileSource[]).find(
      key =>
        file.type === DOCUMENT_UPLOAD_FORMATS[key].mime ||
        DOCUMENT_UPLOAD_FORMATS[key].extensions.some(ext => name.endsWith(ext)),
    ) ?? null
  );
};

const statusOf = (status: string): string =>
  status === "indexed" ? k.ready : status === "failed" ? k.failed : k.reading;

/**
 * TF1 round 2 (Saathi B-11): "From your library" only for someone who may read the library; for
 * anyone else its request was refused, with a permission toast, on every visit.
 */
const LibraryEntry: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const permissions = useSelector((state: RootState) => state.user?.permissions ?? []);
  return (permissions as string[]).includes(Permissions.VIEW_KNOWLEDGE_BASE) ? (
    <>{children}</>
  ) : null;
};

/** Picks library documents to add, one at a time (each saves on its own). */
const LibraryPicker: React.FC<{
  taken: string[];
  disabled: boolean;
  onAdd: (id: string) => void;
}> = ({ taken, disabled, onAdd }) => {
  const { data, isLoading } = useGetKbDocumentsQuery({ corpus: KbCorpus.WHATSAPP_QA, limit: 50 });
  const available = (data?.documents ?? []).filter(doc => !taken.includes(doc.id));
  if (isLoading) return <ListSkeleton rows={2} />;
  if (!available.length) return <p className="ally-small">{t.libraryEmpty}</p>;
  return (
    <ListRows label={t.libraryLabel}>
      {available.map(doc => (
        <ListRow
          key={doc.id}
          title={doc.title}
          actions={
            <Button
              variant="secondary"
              type="button"
              disabled={disabled}
              onClick={() => onAdd(doc.id)}
            >
              {HOME.lists.add}
            </Button>
          }
        />
      ))}
    </ListRows>
  );
};

/**
 * What it answers from (chunk 20d-2, What it knows → Documents): the pages it read and the files
 * added, each with whether it's ready. Upload a file or add one from the library; remove one.
 * Each is its own change, saved at once, with Undo.
 */
export const DocumentsList: React.FC<{ botId: string; canEdit: boolean }> = ({
  botId,
  canEdit,
}) => {
  const list = useHomeList(botId, "documents");
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [createUploadUrl] = useCreateChatbotDocumentUploadUrlMutation();
  const [createDocument] = useCreatePrivateChatbotDocumentMutation();
  const shown = list.items.filter(doc => !doc.archived);

  const upload = async (file: File) => {
    setUploadError(null);
    const sourceType = sourceOf(file);
    if (!sourceType) return setUploadError(t.wrongType);
    if (file.size > FILE_SIZE_LIMITS.DOCUMENT) return setUploadError(t.tooLarge);
    const contentType = DOCUMENT_UPLOAD_FORMATS[sourceType].mime;
    setUploading(file.name);
    try {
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
          title: file.name.replace(/\.[^.]+$/, ""),
          sourceType,
          fileUrl,
          fileName: file.name,
          contentType,
          sizeBytes: file.size,
        }).unwrap(),
      );
      list.refetch();
    } catch (failure) {
      // RX1 F2: which step failed and why.
      setUploadError(uploadErrorText(failure, t.failed));
    } finally {
      setUploading(null);
      if (input.current) input.current.value = "";
    }
  };

  const remove = (doc: HomeDocument) =>
    void list.change(
      { op: "remove", id: doc.id },
      // A library document can be added back; an uploaded file is archived and can't be restored yet.
      doc.private ? undefined : () => ({ op: "add", item: { documentId: doc.id } }),
    );

  if (list.loading) return <ListSkeleton rows={3} />;
  if (list.failed) return <LoadFailed onRetry={list.refetch} />;
  return (
    <div className="ally-home__list-block" data-testid="documents-list">
      {shown.length ? (
        <ListRows label={k.documents}>
          {shown.map(doc => (
            <ListRow
              key={doc.id}
              title={doc.title}
              meta={doc.private ? t.yourFile : t.library}
              badge={
                <span
                  className={`ally-badge ally-home__doc-status ally-home__doc-status--${doc.status}`}
                >
                  {statusOf(doc.status)}
                </span>
              }
              actions={
                canEdit && (
                  <RemoveButton
                    label={fill(HOME.lists.remove, { item: doc.title })}
                    disabled={list.saving}
                    onClick={() => remove(doc)}
                  />
                )
              }
            />
          ))}
        </ListRows>
      ) : (
        <p className="ally-small">{t.empty}</p>
      )}
      {canEdit && (
        <>
          <div className="ally-btn-row">
            <Input
              ref={input}
              type="file"
              accept={ACCEPT}
              className="ally-sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={event => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }}
            />
            <Button
              variant="secondary"
              type="button"
              disabled={Boolean(uploading)}
              onClick={() => input.current?.click()}
            >
              {t.upload}
            </Button>
            <span className="ally-small" aria-live="polite">
              {uploading ? fill(t.uploading, { name: uploading }) : t.uploadHint}
            </span>
          </div>
          <LibraryEntry>
            <Collapsed summary={t.fromLibrary} lazy>
              <LibraryPicker
                taken={list.items.map(doc => doc.id)}
                disabled={list.saving}
                onAdd={documentId =>
                  void list.change({ op: "add", item: { documentId } }, () => ({
                    op: "remove",
                    id: documentId,
                  }))
                }
              />
            </Collapsed>
          </LibraryEntry>
        </>
      )}
      <ListError error={uploadError ?? list.error} />
    </div>
  );
};

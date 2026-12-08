import React, { useCallback, useEffect, useId, useRef, useState } from "react";

import {
  useAddMediaFromDocumentMutation,
  useGetMediaDocumentsQuery,
  useGetMediaLibraryQuery,
  useRemoveMediaMutation,
  useRestoreMediaMutation,
  useTryMediaMutation,
  useUpdateMediaMutation,
  useUploadMediaMutation,
} from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";
import { Toast } from "@components/v2";
import type { MediaItemView, MediaKind, MediaPatch, MediaRefusal } from "@types";

import { MEDIA, MEDIA_LANGUAGES, fillMedia } from "../copy/media";
import { Sheet } from "../ui/Sheet";

import "./media.css";

const L = MEDIA.library;
const MB = 1024 * 1024;

/** 240 KB, 1.1 MB, 13.6 MB, as the server writes sizes. */
export function formatSize(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / MB;
  return `${mb >= 100 || Number.isInteger(mb) ? Math.round(mb) : mb.toFixed(1)} MB`;
}

/** 0:48, 2:05. */
export function formatDuration(seconds: number | null): string | null {
  if (seconds == null) return null;
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** What the server said when it refused something, or the generic line. */
function refusalOf(error: unknown): MediaRefusal {
  const data = (error as { data?: Partial<MediaRefusal> & { field?: string } })?.data;
  if (data?.heading && data.message) {
    return { code: data.code ?? "refused", heading: data.heading, message: data.message };
  }
  return { code: "failed", heading: MEDIA.add.failed[0], message: MEDIA.add.failed[1] };
}

/** A field refusal's line (400 `invalid`), or null. */
function fieldError(error: unknown): { field: string; message: string } | null {
  const data = (error as { data?: { field?: string; message?: string } })?.data;
  return data?.field && data.message ? { field: data.field, message: data.message } : null;
}

const KindIcon: React.FC<{ kind: MediaKind }> = ({ kind }) => (
  <svg
    className="mm-thumb__icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    aria-hidden="true"
  >
    {kind === "image" && (
      <>
        <rect x="3" y="4" width="18" height="16" />
        <circle cx="9" cy="10" r="2" />
        <path d="M3 18l6-5 4 3 3-2 5 4" />
      </>
    )}
    {kind === "video" && (
      <>
        <rect x="3" y="5" width="14" height="14" />
        <path d="M17 10l4-3v10l-4-3z" />
      </>
    )}
    {kind === "audio" && (
      <>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0014 0M12 18v3" />
      </>
    )}
    {kind === "document" && (
      <>
        <path d="M6 3h8l4 4v14H6z" />
        <path d="M14 3v4h4M9 13h6M9 17h6" />
      </>
    )}
  </svg>
);

const Thumb: React.FC<{ item: MediaItemView; large?: boolean }> = ({ item, large }) => (
  <div className={`mm-thumb${large ? " mm-thumb--large" : ""}`} aria-hidden="true">
    {item.thumbUrl ? (
      <img src={item.thumbUrl} alt="" loading="lazy" />
    ) : (
      <KindIcon kind={item.kind} />
    )}
    {formatDuration(item.file.durationSec) && (item.kind === "video" || item.kind === "audio") && (
      <span className="mm-thumb__len">{formatDuration(item.file.durationSec)}</span>
    )}
  </div>
);

/**
 * MM1: "What it knows → What it can send", the assistant's media library, as in the approved mock
 * (docs/agents-v2/mm1/mock/media.html). Owners and editors add, edit, switch, try and remove files;
 * viewers see the list. Every change waits for Publish changes on a live assistant.
 */
export const MediaLibrary: React.FC<{ botId: string; canEdit: boolean }> = ({ botId, canEdit }) => {
  const { data, isLoading, isError } = useGetMediaLibraryQuery(botId);
  const [update] = useUpdateMediaMutation();
  const [remove] = useRemoveMediaMutation();
  const [restore] = useRestoreMediaMutation();
  const [open, setOpen] = useState<null | "add" | "pick">(null);
  const [editing, setEditing] = useState<{ id: string; isNew: boolean } | null>(null);
  const [examples, setExamples] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<{ id: string } | null>(null);

  const items = data?.items ?? [];
  const current = editing ? (items.find(i => i.id === editing.id) ?? null) : null;

  const removeItem = async (item: MediaItemView) => {
    setEditing(null);
    try {
      await remove({ id: botId, mediaId: item.id }).unwrap();
      // Undo only while the removal waits for Publish changes (never published: gone at once).
      if (item.status !== "new") setToast({ id: item.id });
    } catch {
      /* the list shows it is still there */
    }
  };

  if (isLoading) {
    return (
      <p className="ally-small mm-lib__loading" role="status">
        …
      </p>
    );
  }
  if (isError || !data) return null;

  const usedPercent = Math.min(100, (data.usedBytes / data.capBytes) * 100);

  return (
    <section className="mm-lib" data-testid="media-library" aria-labelledby="part-tab-media">
      {!canEdit && (
        <p className="mm-info" data-testid="media-viewer-note">
          {L.viewerNote}
        </p>
      )}
      <p className="mm-intro">{L.intro}</p>

      {items.length === 0 ? (
        <div className="mm-empty" data-testid="media-empty">
          <h2>{MEDIA.empty.title}</h2>
          <p>{MEDIA.empty.body}</p>
          <ul>
            {MEDIA.empty.examples.map(example => (
              <li key={example}>{example}</li>
            ))}
          </ul>
          {canEdit && <Actions onAdd={() => setOpen("add")} onPick={() => setOpen("pick")} />}
        </div>
      ) : (
        <>
          <div className="mm-bar">
            <div className="mm-storage">
              <span id="mm-storage-label">
                {fillMedia(L.storage, { used: formatSize(data.usedBytes) })}
              </span>
              <div
                className="mm-storage__track"
                role="progressbar"
                aria-labelledby="mm-storage-label"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(usedPercent)}
              >
                <div className="mm-storage__fill" style={{ width: `${usedPercent}%` }} />
              </div>
            </div>
            {canEdit && <Actions onAdd={() => setOpen("add")} onPick={() => setOpen("pick")} />}
          </div>

          <ul className="mm-items" data-testid="media-items">
            {items.map(item => {
              const status = item.status === "live" && !item.active ? "off" : item.status;
              const shown = examples[item.id];
              const duration = formatDuration(item.file.durationSec);
              return (
                <li
                  key={item.id}
                  className={`mm-item${item.active ? "" : " mm-item--off"}${
                    item.status === "removed" ? " mm-item--removed" : ""
                  }`}
                  data-testid={`media-item-${item.id}`}
                >
                  <Thumb item={item} />
                  <div className="mm-item__main">
                    <div className="mm-item__title">
                      <span>{item.title}</span>
                      <span className={`mm-chip mm-chip--${status}`}>{L.status[status]}</span>
                    </div>
                    <p className="mm-item__when">
                      <b>{L.sendWhen}</b> {item.sendWhen || "—"}
                    </p>
                    <div className="mm-item__meta">
                      {[
                        L.kinds[item.kind],
                        formatSize(item.file.sizeBytes),
                        ...(duration && item.kind !== "image" && item.kind !== "document"
                          ? [duration]
                          : []),
                        item.languages.length
                          ? item.languages
                              .map(code => MEDIA_LANGUAGES.find(([c]) => c === code)?.[1] ?? code)
                              .join(", ")
                          : L.allLanguages,
                      ].join(" · ")}
                    </div>
                    {item.mismatchCount > 0 && (
                      <div className="mm-note" data-testid={`media-mismatch-${item.id}`}>
                        {item.mismatchCount === 1
                          ? MEDIA.mismatch.once
                          : fillMedia(MEDIA.mismatch.several, { n: item.mismatchCount })}{" "}
                        <Button
                          variant={ButtonVariant.TEXT}
                          type="button"
                          className="mm-link"
                          aria-expanded={Boolean(shown)}
                          onClick={() => setExamples(e => ({ ...e, [item.id]: !e[item.id] }))}
                        >
                          {shown ? MEDIA.mismatch.hide : MEDIA.mismatch.show}
                        </Button>
                        {shown && (
                          <>
                            <ol>
                              {item.mismatchExamples.map((question, i) => (
                                <li key={i}>{fillMedia(MEDIA.mismatch.example, { question })}</li>
                              ))}
                            </ol>
                            <div>{MEDIA.mismatch.advice}</div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="mm-item__side">
                    <Button
                      variant={ButtonVariant.ICON}
                      type="button"
                      role="switch"
                      className="mm-switch"
                      aria-checked={item.active}
                      aria-label={fillMedia(L.switchLabel, { title: item.title })}
                      disabled={!canEdit || item.status === "removed"}
                      onClick={() =>
                        void update({
                          id: botId,
                          mediaId: item.id,
                          patch: { active: !item.active },
                        })
                      }
                    >
                      <span className="mm-switch__track" aria-hidden="true" />
                      <span aria-hidden="true">{item.active ? L.on : L.off}</span>
                    </Button>
                    {canEdit && item.status !== "removed" && (
                      <Button
                        variant={ButtonVariant.TERTIARY}
                        size="sm"
                        type="button"
                        className="mm-btn"
                        onClick={() => setEditing({ id: item.id, isNew: false })}
                      >
                        {L.edit}
                        <span className="mm-sr"> {item.title}</span>
                      </Button>
                    )}
                    {canEdit && item.status === "removed" && (
                      <Button
                        variant={ButtonVariant.TERTIARY}
                        size="sm"
                        type="button"
                        className="mm-btn"
                        onClick={() => void restore({ id: botId, mediaId: item.id })}
                      >
                        {MEDIA.edit.undo}
                        <span className="mm-sr"> {item.title}</span>
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mm-footnote">{L.footnote}</p>
        </>
      )}

      {open === "add" && (
        <AddDialog
          botId={botId}
          onClose={() => setOpen(null)}
          onAdded={id => {
            setOpen(null);
            setEditing({ id, isNew: true });
          }}
        />
      )}
      {open === "pick" && (
        <PickDialog
          botId={botId}
          onClose={() => setOpen(null)}
          onAdded={id => {
            setOpen(null);
            setEditing({ id, isNew: true });
          }}
        />
      )}
      {editing && current && (
        <EditDrawer
          botId={botId}
          item={current}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onRemove={() => void removeItem(current)}
        />
      )}
      {toast && (
        <Toast
          message={MEDIA.edit.undoToast}
          actionLabel={MEDIA.edit.undo}
          onAction={() => void restore({ id: botId, mediaId: toast.id })}
          onDone={() => setToast(null)}
        />
      )}
    </section>
  );
};

const Actions: React.FC<{ onAdd: () => void; onPick: () => void }> = ({ onAdd, onPick }) => (
  <div className="mm-actions">
    <Button
      variant={ButtonVariant.PRIMARY}
      type="button"
      className="mm-btn"
      onClick={onAdd}
      data-testid="media-add"
    >
      {L.add}
    </Button>
    <Button
      variant={ButtonVariant.TERTIARY}
      type="button"
      className="mm-btn"
      onClick={onPick}
      data-testid="media-pick"
    >
      {L.fromDocs}
    </Button>
  </div>
);

// ── Add a file ─────────────────────────────────────────────────────────────

const ACCEPT =
  "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/3gpp,audio/*,application/pdf,.m4a,.amr,.opus";

const AddDialog: React.FC<{
  botId: string;
  onClose: () => void;
  onAdded: (id: string) => void;
}> = ({ botId, onClose, onAdded }) => {
  const [upload, { isLoading }] = useUploadMediaMutation();
  const [refused, setRefused] = useState<MediaRefusal | null>(null);
  const [name, setName] = useState("");
  const [video, setVideo] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const send = async (file: File | undefined) => {
    if (!file) return;
    setRefused(null);
    setName(file.name);
    setVideo(file.type.startsWith("video/"));
    try {
      const item = await upload({ id: botId, file }).unwrap();
      onAdded(item.id);
    } catch (error) {
      setRefused(refusalOf(error));
    }
  };

  return (
    <Sheet label={MEDIA.add.title} onClose={onClose} side="center" testId="media-add-dialog">
      <div className="mm-dialog">
        <div className="mm-dialog__head">
          <h2>{MEDIA.add.title}</h2>
          <Button
            variant={ButtonVariant.ICON}
            type="button"
            className="mm-x"
            aria-label={MEDIA.edit.close}
            onClick={onClose}
          >
            ×
          </Button>
        </div>
        <div className="mm-dialog__body">
          <div
            className={`mm-drop${dragging ? " mm-drop--over" : ""}`}
            onDragOver={event => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
              event.preventDefault();
              setDragging(false);
              void send(event.dataTransfer.files?.[0]);
            }}
          >
            <strong className="mm-drop__hint">{MEDIA.add.drop}</strong>
            <span className="mm-drop__hint">{MEDIA.add.or}</span>
            <Button
              variant={ButtonVariant.PRIMARY}
              type="button"
              className="mm-btn"
              disabled={isLoading}
              onClick={() => input.current?.click()}
            >
              {refused ? MEDIA.add.chooseAgain : MEDIA.add.choose}
            </Button>
            <Input
              ref={input}
              type="file"
              accept={ACCEPT}
              hidden
              data-testid="media-file-input"
              onChange={event => {
                void send(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
          {isLoading && (
            <div className="mm-progress" role="status">
              {fillMedia(MEDIA.add.preparing, { name })}
              <div className="mm-progress__track">
                <div className="mm-progress__fill" />
              </div>
              {video && <p className="mm-hint">{MEDIA.add.preparingVideo}</p>}
            </div>
          )}
          {refused && (
            <div className="mm-refused" role="alert" data-testid="media-refused">
              <strong>{refused.heading}</strong>
              {refused.message}
            </div>
          )}
          <ul className="mm-limits">
            {MEDIA.add.limits.map(([kind, limit]) => (
              <li key={kind}>
                <b>{kind}</b>
                <span>{limit}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Sheet>
  );
};

// ── Choose from your documents ─────────────────────────────────────────────

const PickDialog: React.FC<{
  botId: string;
  onClose: () => void;
  onAdded: (id: string) => void;
}> = ({ botId, onClose, onAdded }) => {
  const { data: documents = [] } = useGetMediaDocumentsQuery(botId);
  const [add, { isLoading }] = useAddMediaFromDocumentMutation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [refused, setRefused] = useState<MediaRefusal | null>(null);
  const name = useId();
  return (
    <Sheet label={MEDIA.pick.title} onClose={onClose} side="center" testId="media-pick-dialog">
      <div className="mm-dialog">
        <div className="mm-dialog__head">
          <h2>{MEDIA.pick.title}</h2>
          <Button
            variant={ButtonVariant.ICON}
            type="button"
            className="mm-x"
            aria-label={MEDIA.edit.close}
            onClick={onClose}
          >
            ×
          </Button>
        </div>
        <div className="mm-dialog__body">
          <p className="mm-hint">{MEDIA.pick.sub}</p>
          <ul className="mm-docs">
            {documents.map(doc => {
              const disabled = doc.alreadyAdded || !doc.isPdf;
              return (
                <li key={doc.id}>
                  <label className={disabled ? "mm-docs--off" : ""}>
                    <Input
                      className="!h-auto !w-auto"
                      type="radio"
                      name={name}
                      disabled={disabled}
                      checked={chosen === doc.id}
                      onChange={() => setChosen(doc.id)}
                    />
                    <KindIcon kind="document" />
                    <span>
                      <span>{doc.title}</span>
                      <br />
                      <span className="mm-docs__meta">
                        {[
                          doc.isPdf ? "PDF" : null,
                          doc.sizeBytes ? formatSize(doc.sizeBytes) : null,
                          doc.alreadyAdded
                            ? MEDIA.pick.already
                            : !doc.isPdf
                              ? MEDIA.pick.notPdf
                              : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {refused && (
            <div className="mm-refused" role="alert">
              <strong>{refused.heading}</strong>
              {refused.message}
            </div>
          )}
        </div>
        <div className="mm-dialog__foot">
          <Button
            variant={ButtonVariant.TERTIARY}
            type="button"
            className="mm-btn"
            onClick={onClose}
          >
            {MEDIA.pick.cancel}
          </Button>
          <Button
            variant={ButtonVariant.PRIMARY}
            type="button"
            className="mm-btn"
            disabled={!chosen || isLoading}
            onClick={async () => {
              if (!chosen) return;
              setRefused(null);
              try {
                const item = await add({ id: botId, documentId: chosen }).unwrap();
                onAdded(item.id);
              } catch (error) {
                setRefused(refusalOf(error));
              }
            }}
          >
            {MEDIA.pick.add}
          </Button>
        </div>
      </div>
    </Sheet>
  );
};

// ── Edit, and Try it ───────────────────────────────────────────────────────

const E = MEDIA.edit;

const EditDrawer: React.FC<{
  botId: string;
  item: MediaItemView;
  isNew: boolean;
  onClose: () => void;
  onRemove: () => void;
}> = ({ botId, item, isNew, onClose, onRemove }) => {
  const [update] = useUpdateMediaMutation();
  const [tryIt, { isLoading: trying }] = useTryMediaMutation();
  const [values, setValues] = useState({
    title: item.title,
    sendWhen: item.sendWhen,
    caption: item.caption ?? "",
    altText: item.altText ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<{
    attached: boolean;
    title: string;
    other: string | null;
    reply: string;
  } | null>(null);
  const ids = useId();

  // A new upload asks for the two required lines straight away.
  useEffect(() => {
    if (!isNew) return;
    const missing: Record<string, string> = {};
    if (!item.sendWhen) missing.sendWhen = E.requiredSendWhen;
    if (item.kind === "image" && !item.altText) missing.altText = E.requiredAlt;
    setErrors(missing);
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = useCallback(
    async (patch: MediaPatch) => {
      const field = Object.keys(patch)[0];
      try {
        await update({ id: botId, mediaId: item.id, patch }).unwrap();
        setErrors(e => {
          const next = { ...e };
          delete next[field];
          return next;
        });
        setSaved(true);
      } catch (error) {
        const bad = fieldError(error);
        if (bad) setErrors(e => ({ ...e, [bad.field]: bad.message }));
      }
    },
    [botId, item.id, update],
  );

  /** A text field saves when the owner leaves it, only if it changed. */
  const blur = (field: "title" | "sendWhen" | "caption" | "altText") => {
    const value = values[field].trim();
    const before = (item[field] ?? "").trim();
    if (value === before) return;
    if (field === "sendWhen" && !value) {
      setErrors(e => ({ ...e, sendWhen: E.requiredSendWhen }));
      return;
    }
    if (field === "altText" && !value && item.kind === "image") {
      setErrors(e => ({ ...e, altText: E.requiredAlt }));
      return;
    }
    void save({ [field]: field === "caption" || field === "altText" ? value || null : value });
  };

  const toggleLanguage = (code: string | null) => {
    const next =
      code === null
        ? []
        : item.languages.includes(code)
          ? item.languages.filter(c => c !== code)
          : [...item.languages, code];
    void save({ languages: next });
  };

  const text = (
    field: "title" | "sendWhen" | "caption" | "altText",
    [label, hint]: readonly string[],
    options: { required?: boolean; multiline?: boolean; max: number },
  ) => {
    const id = `${ids}-${field}`;
    const error = errors[field];
    const props = {
      id,
      className: "mm-input",
      value: values[field],
      maxLength: options.max,
      "aria-describedby": `${id}-hint${error ? ` ${id}-error` : ""}`,
      "aria-invalid": error ? true : undefined,
      "aria-required": options.required || undefined,
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setValues(v => ({ ...v, [field]: event.target.value })),
      onBlur: () => blur(field),
    };
    return (
      <div className="mm-field">
        <label htmlFor={id}>
          {label}
          {options.required && <span className="mm-req"> · {E.required}</span>}
        </label>
        <p className="mm-hint" id={`${id}-hint`}>
          {hint}
        </p>
        {options.multiline ? (
          <textarea {...props} />
        ) : (
          <Input {...props} className="mm-input !w-full" />
        )}
        {field === "sendWhen" && (
          <div className="mm-count" aria-hidden="true">
            {values.sendWhen.length} / {options.max}
          </div>
        )}
        {error && (
          <p className="mm-error" id={`${id}-error`} role="alert">
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <Sheet label={isNew ? E.newTitle : E.title} onClose={onClose} side="right" testId="media-edit">
      <div className="mm-drawer">
        <div className="mm-drawer__head">
          <h2>{isNew ? E.newTitle : E.title}</h2>
          {saved && (
            <span className="mm-saved" role="status">
              {E.saved}
            </span>
          )}
          <Button
            variant={ButtonVariant.ICON}
            type="button"
            className="mm-x"
            aria-label={E.close}
            onClick={onClose}
          >
            ×
          </Button>
        </div>
        <div className="mm-drawer__body">
          <div className="mm-preview">
            <Thumb item={item} large />
            <div className="mm-preview__what">
              {L.kinds[item.kind]} · {formatSize(item.file.sizeBytes)}
            </div>
          </div>
          {text("title", E.fields.title, { required: true, max: 80 })}
          {text("sendWhen", E.fields.sendWhen, { required: true, max: 160 })}
          {item.kind === "image" &&
            text("altText", E.fields.alt, { required: true, multiline: true, max: 250 })}
          {text("caption", item.kind === "audio" ? E.fields.captionAudio : E.fields.caption, {
            multiline: true,
            max: 1024,
          })}
          <div className="mm-field" role="group" aria-labelledby={`${ids}-lang`}>
            <span className="mm-label" id={`${ids}-lang`}>
              {E.fields.languages[0]}
            </span>
            <p className="mm-hint">{E.fields.languages[1]}</p>
            <div className="mm-chips">
              <Button
                variant={ButtonVariant.ICON}
                type="button"
                aria-pressed={item.languages.length === 0}
                onClick={() => toggleLanguage(null)}
              >
                {L.allLanguages}
              </Button>
              {MEDIA_LANGUAGES.map(([code, label]) => (
                <Button
                  variant={ButtonVariant.ICON}
                  key={code}
                  type="button"
                  aria-pressed={item.languages.includes(code)}
                  onClick={() => toggleLanguage(code)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
          <div className="mm-field">
            <span className="mm-label" id={`${ids}-on`}>
              {E.fields.on[0]}
            </span>
            <p className="mm-hint" id={`${ids}-on-hint`}>
              {E.fields.on[1]}
            </p>
            <Button
              variant={ButtonVariant.ICON}
              type="button"
              role="switch"
              className="mm-switch"
              aria-checked={item.active}
              aria-labelledby={`${ids}-on`}
              aria-describedby={`${ids}-on-hint`}
              onClick={() => void save({ active: !item.active })}
            >
              <span className="mm-switch__track" aria-hidden="true" />
              <span aria-hidden="true">{item.active ? L.on : L.off}</span>
            </Button>
          </div>

          <form
            className="mm-try"
            data-testid="media-try"
            onSubmit={async event => {
              event.preventDefault();
              const asked = question.trim() || E.try.placeholder;
              setResult(null);
              try {
                setResult(await tryIt({ id: botId, mediaId: item.id, question: asked }).unwrap());
              } catch {
                setResult(null);
              }
            }}
          >
            <h3>{E.try.title}</h3>
            <p className="mm-hint">
              {E.try.sub} {E.try.draftNote}
            </p>
            <div className="mm-try__row">
              <Input
                className="mm-input !w-full"
                aria-label={E.try.sub}
                placeholder={E.try.placeholder}
                value={question}
                onChange={event => setQuestion(event.target.value)}
              />
              <Button
                variant={ButtonVariant.PRIMARY}
                type="submit"
                className="mm-btn"
                disabled={trying}
              >
                {E.try.run}
              </Button>
            </div>
            {trying && (
              <p className="mm-hint" role="status">
                …
              </p>
            )}
            {result && (
              <div
                className={`mm-result ${result.attached ? "mm-result--yes" : "mm-result--no"}`}
                role="status"
                data-testid="media-try-result"
              >
                <div className="mm-result__head">
                  {result.attached
                    ? `✓ ${fillMedia(E.try.yes, { title: result.title })}`
                    : E.try.no}
                </div>
                <p className="mm-result__reply">“{result.reply}”</p>
                {!result.attached && (
                  <p className="mm-hint">
                    {result.other ? fillMedia(E.try.other, { other: result.other }) : E.try.noHint}
                  </p>
                )}
              </div>
            )}
          </form>

          <div className="mm-danger">
            <Button
              variant={ButtonVariant.TEXT}
              type="button"
              className="mm-btn"
              onClick={onRemove}
            >
              {E.remove}
            </Button>
            <p className="mm-hint">{E.removeNote}</p>
          </div>
        </div>
      </div>
    </Sheet>
  );
};

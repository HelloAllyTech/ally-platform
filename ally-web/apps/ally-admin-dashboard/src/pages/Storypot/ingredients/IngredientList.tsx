import React, { useState } from "react";

import { toast } from "sonner";

import {
  Button,
  Card,
  Dialog,
  EmptyState,
  Field,
  FilePicker,
  Image,
  InlineMessage,
  Input,
  Link,
  Skeleton,
  Tag,
  Textarea,
} from "@ally-ui-mono/design-system";
import {
  useCreateStorypotIngredientMutation,
  useDeleteStorypotIngredientMutation,
  useGetStorypotFileUrlQuery,
  useReleaseStorypotIngredientMutation,
  useUploadStorypotIngredientMutation,
  type StorypotIngredient,
  type StorypotIngredientKind,
} from "@api";

import { PAGES_COPY } from "../copy";

const COPY = PAGES_COPY.ingredients;
type ListKind = Exclude<StorypotIngredientKind, "theme">;

const messageOf = (error: unknown): string => {
  const message = (error as { data?: { message?: string | string[] } })?.data?.message;
  if (Array.isArray(message)) return message[0] ?? COPY.form.failed;
  return message || COPY.form.failed;
};

const isLink = (source: string) => /^https?:\/\//i.test(source);

const Picture: React.FC<{ item: StorypotIngredient }> = ({ item }) => {
  const { data: src, isLoading } = useGetStorypotFileUrlQuery(item.id);
  return (
    <div className="h-40 w-full overflow-hidden rounded-ds-control bg-ds-sunken">
      {isLoading ? (
        <Skeleton block />
      ) : (
        <Image
          src={typeof src === "string" ? src : ""}
          alt={item.title}
          fit="contain"
          fallbackText={item.title}
        />
      )}
    </div>
  );
};

const Item: React.FC<{
  item: StorypotIngredient;
  canEdit: boolean;
  isOwner: boolean;
  onRemove: (item: StorypotIngredient) => void;
}> = ({ item, canEdit, isOwner, onRemove }) => {
  const [expanded, setExpanded] = useState(false);
  const [release, releasing] = useReleaseStorypotIngredientMutation();
  const text = item.text ?? "";
  const long = text.length > 280;

  return (
    <Card>
      <div className="flex flex-col gap-ds-2">
        {item.kind === "image" && <Picture item={item} />}
        <div className="flex flex-wrap items-center gap-ds-2">
          <h3 className="ds-type-label min-w-0 flex-1 break-words text-ds-ink">{item.title}</h3>
          {item.status === "held" && <Tag tone="warning">{COPY.item.heldTag}</Tag>}
          {item.fromWebsite && <Tag>{COPY.item.fromWebsite}</Tag>}
        </div>
        {item.kind !== "image" && text && (
          <p className="ds-type-body-compact whitespace-pre-wrap break-words text-ds-ink-2">
            {expanded || !long ? text : `${text.slice(0, 280)}…`}
          </p>
        )}
        {long && item.kind !== "image" && (
          <div>
            <Button variant="link" size="sm" onClick={() => setExpanded(v => !v)}>
              {expanded ? COPY.item.showLess : COPY.item.showMore}
            </Button>
          </div>
        )}
        {item.source && (
          <p className="ds-type-caption break-all text-ds-muted">
            {COPY.item.source}:{" "}
            {isLink(item.source) ? (
              <Link href={item.source} target="_blank" newTabLabel="opens in a new tab">
                {item.source}
              </Link>
            ) : (
              item.source
            )}
          </p>
        )}
        {item.status === "held" && (
          <InlineMessage tone="warning" title={item.holdReason ?? undefined}>
            {COPY.item.heldBody} {isOwner ? COPY.item.heldOwner : ""}
          </InlineMessage>
        )}
        {(canEdit || isOwner) && (
          <div className="flex flex-wrap gap-ds-2">
            {item.status === "held" && isOwner && (
              <Button
                variant="secondary"
                size="sm"
                loading={releasing.isLoading}
                onClick={() =>
                  void release(item.id)
                    .unwrap()
                    .catch(error => toast.error(messageOf(error)))
                }
              >
                {COPY.item.release}
              </Button>
            )}
            {canEdit && (
              <Button variant="ghost" size="sm" onClick={() => onRemove(item)}>
                {COPY.item.remove}
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
};

/** One kind of ingredient: what is there, and (for an Owner or Editor) adding more. */
export const IngredientList: React.FC<{
  kind: ListKind;
  items: StorypotIngredient[];
  canEdit: boolean;
  isOwner: boolean;
}> = ({ kind, items, canEdit, isOwner }) => {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toRemove, setToRemove] = useState<StorypotIngredient | null>(null);
  const [create, creating] = useCreateStorypotIngredientMutation();
  const [upload, uploading] = useUploadStorypotIngredientMutation();
  const [remove, removing] = useDeleteStorypotIngredientMutation();

  const isImage = kind === "image";
  const canUpload = kind !== "rule";
  const needsSource = kind === "data";

  const add = async () => {
    setError(null);
    try {
      await create({
        kind,
        title: title.trim() || undefined,
        text: text.trim(),
        source: source.trim() || undefined,
      }).unwrap();
      setTitle("");
      setText("");
      setSource("");
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const onFiles = async (files: File[]) => {
    setError(null);
    if (needsSource && !source.trim()) {
      setError(COPY.form.uploadSourceNeeded);
      return;
    }
    for (const file of files) {
      try {
        await upload({
          kind,
          file,
          title: files.length === 1 ? title.trim() || undefined : undefined,
          source: source.trim() || undefined,
        }).unwrap();
      } catch (e) {
        setError(`${file.name}: ${messageOf(e)}`);
        return;
      }
    }
    setTitle("");
    setSource("");
  };

  const confirmRemove = async () => {
    if (!toRemove) return;
    try {
      await remove(toRemove.id).unwrap();
    } catch (e) {
      toast.error(messageOf(e));
    }
    setToRemove(null);
  };

  return (
    <div className="flex flex-col gap-ds-4" data-testid={`storypot-list-${kind}`}>
      {canEdit && (
        <Card>
          <form
            className="flex flex-col gap-ds-3"
            noValidate
            onSubmit={event => {
              event.preventDefault();
              if (!isImage && text.trim()) void add();
            }}
          >
            {!isImage && (
              <Field label={COPY.form.text[kind]}>
                <Textarea
                  autoGrow
                  maxRows={12}
                  rows={kind === "script" ? 5 : 2}
                  maxLength={20000}
                  value={text}
                  onChange={event => setText(event.target.value)}
                />
              </Field>
            )}
            {kind !== "rule" && (
              <div className="grid gap-ds-3 sm:grid-cols-2">
                <Field label={COPY.form.title} hint={COPY.form.titleHint}>
                  <Input
                    maxLength={120}
                    value={title}
                    onChange={event => setTitle(event.target.value)}
                  />
                </Field>
                {!isImage && (
                  <Field
                    label={COPY.form.source}
                    required={needsSource}
                    hint={needsSource ? COPY.form.sourceHintData : COPY.form.sourceHint}
                  >
                    <Input
                      maxLength={600}
                      value={source}
                      onChange={event => setSource(event.target.value)}
                    />
                  </Field>
                )}
              </div>
            )}
            {error && <InlineMessage tone="danger">{error}</InlineMessage>}
            <div className="flex flex-wrap items-center gap-ds-3">
              {!isImage && (
                <Button
                  type="submit"
                  variant="primary"
                  loading={creating.isLoading}
                  disabled={!text.trim() || (needsSource && !source.trim())}
                >
                  {COPY.form.add}
                </Button>
              )}
              {canUpload && (
                <FilePicker
                  label={COPY.form.upload[kind]}
                  accept={
                    isImage ? "image/png,image/jpeg,image/webp" : ".docx,.pdf,.txt,text/plain"
                  }
                  multiple={isImage}
                  disabled={uploading.isLoading}
                  variant={isImage ? "primary" : "secondary"}
                  onFiles={files => void onFiles(files)}
                />
              )}
              {canUpload && (
                <span className="ds-type-caption text-ds-muted">
                  {isImage ? COPY.form.uploadHintImages : COPY.form.uploadHintDocs}
                </span>
              )}
            </div>
          </form>
        </Card>
      )}

      {items.length === 0 ? (
        <EmptyState title={COPY.empty[kind].title} description={COPY.empty[kind].body} />
      ) : (
        <ul className={isImage ? "grid gap-ds-3 sm:grid-cols-2" : "flex flex-col gap-ds-3"}>
          {items.map(item => (
            <li key={item.id}>
              <Item item={item} canEdit={canEdit} isOwner={isOwner} onRemove={setToRemove} />
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={toRemove !== null}
        onOpenChange={open => !open && setToRemove(null)}
        title={COPY.item.removeTitle}
        description={COPY.item.removeBody}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setToRemove(null)}>
              {COPY.item.cancel}
            </Button>
            <Button
              variant="danger"
              loading={removing.isLoading}
              onClick={() => void confirmRemove()}
            >
              {COPY.item.remove}
            </Button>
          </>
        }
      />
    </div>
  );
};

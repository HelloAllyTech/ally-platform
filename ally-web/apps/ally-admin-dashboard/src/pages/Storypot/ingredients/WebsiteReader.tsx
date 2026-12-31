import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import {
  Button,
  Card,
  Field,
  InlineMessage,
  Input,
  Spinner,
  Swatch,
} from "@ally-ui-mono/design-system";
import {
  storypotApi,
  useGetStorypotWebsiteReadQuery,
  useReadStorypotWebsiteMutation,
  useSaveStorypotThemeMutation,
  type StorypotTheme,
  type StorypotWebsiteRead,
} from "@api";
import { TAG_TYPES } from "@constants";
import { store } from "@store";

import { PAGES_COPY } from "../copy";

const COPY = PAGES_COPY.ingredients.website;

const messageOf = (error: unknown): string => {
  const message = (error as { data?: { message?: string | string[] } })?.data?.message;
  if (Array.isArray(message)) return message[0] ?? COPY.failed;
  return message || COPY.failed;
};

/**
 * "Start with your website": the person gives an address, Storypot reads its public pages, and
 * what it found (pages, colours, logo) is shown. Colours are only suggested; the person chooses
 * to use them.
 */
export const WebsiteReader: React.FC<{
  latest: StorypotWebsiteRead | null;
  theme: StorypotTheme;
}> = ({ latest, theme }) => {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [startRead, starting] = useReadStorypotWebsiteMutation();
  const [saveTheme, savingTheme] = useSaveStorypotThemeMutation();
  const [watchId, setWatchId] = useState<string | null>(
    latest?.status === "reading" ? latest.id : null,
  );
  // Ask again every two seconds while the website is being read.
  const watched = useGetStorypotWebsiteReadQuery(watchId ?? "", {
    skip: !watchId,
    pollingInterval: 2000,
  });
  const current = watchId && watched.data ? watched.data : latest;

  useEffect(() => {
    if (watchId && watched.data && watched.data.status !== "reading") {
      setWatchId(null);
      // The pages it found are ingredients now: fetch the list again.
      store.dispatch(storypotApi.util.invalidateTags([TAG_TYPES.STORYPOT]));
    }
  }, [watchId, watched.data]);

  const read = async () => {
    setError(null);
    try {
      const started = await startRead({ url: url.trim() }).unwrap();
      setWatchId(started.id);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const applyColors = async (colors: string[]) => {
    try {
      await saveTheme({
        ...theme,
        colors: { primary: colors[0], secondary: colors[1], accent: colors[2] },
      }).unwrap();
      toast.success(COPY.colorsUsed);
    } catch (e) {
      toast.error(messageOf(e));
    }
  };

  const reading = Boolean(watchId) || current?.status === "reading";
  const found = current?.status === "done" ? current.found : null;

  return (
    <Card data-testid="storypot-website">
      <div className="flex flex-col gap-ds-3">
        <h2 className="ds-type-h3 text-ds-ink">{COPY.title}</h2>
        <form
          className="flex flex-wrap items-end gap-ds-3"
          noValidate
          onSubmit={event => {
            event.preventDefault();
            if (url.trim() && !reading) void read();
          }}
        >
          <div className="min-w-0 flex-1">
            <Field label={COPY.label} error={error ?? undefined}>
              <Input
                type="url"
                inputMode="url"
                placeholder={COPY.placeholder}
                value={url}
                onChange={event => setUrl(event.target.value)}
              />
            </Field>
          </div>
          <Button
            type="submit"
            variant="primary"
            loading={starting.isLoading}
            disabled={!url.trim() || reading}
          >
            {COPY.read}
          </Button>
        </form>

        {reading && (
          <div data-testid="storypot-website-reading">
            <Spinner showLabel label={COPY.reading} />
          </div>
        )}

        {!reading && current?.status === "failed" && (
          <InlineMessage tone="danger" title={COPY.failed}>
            {current.error}
          </InlineMessage>
        )}

        {!reading && found && (
          <div className="flex flex-col gap-ds-2" data-testid="storypot-website-found">
            <p className="ds-type-label text-ds-ink">
              {COPY.found(found.pages.length, found.colors.length > 0, Boolean(found.logoUrl))}
            </p>
            <p className="ds-type-caption break-all text-ds-muted">{current?.url}</p>
            {found.colors.length > 0 && (
              <div className="flex flex-wrap items-center gap-ds-3">
                <div className="flex gap-ds-2">
                  {found.colors.map(color => (
                    <Swatch key={color} color={color} aria-label={color} disabled />
                  ))}
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={savingTheme.isLoading}
                  onClick={() => void applyColors(found.colors)}
                >
                  {COPY.useColors}
                </Button>
              </div>
            )}
            {found.skipped.length > 0 && (
              <p className="ds-type-caption text-ds-muted">{COPY.skipped(found.skipped.length)}</p>
            )}
          </div>
        )}

        <p className="ds-type-caption text-ds-muted">{COPY.rules}</p>
      </div>
    </Card>
  );
};

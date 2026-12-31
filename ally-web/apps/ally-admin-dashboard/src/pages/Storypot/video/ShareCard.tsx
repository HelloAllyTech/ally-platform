import React, { useEffect, useMemo, useState } from "react";

import { ExternalLink } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  Button,
  Card,
  Checkbox,
  DateField,
  Dialog,
  Field,
  InlineMessage,
  Link,
  RadioGroup,
  Skeleton,
  Tag,
  Textarea,
  type TagTone,
} from "@ally-ui-mono/design-system";
import {
  useCancelStorypotShareMutation,
  useConfirmStorypotShareMutation,
  useGetStorypotSharesQuery,
  useResolveStorypotPostMutation,
  useRetryStorypotPostMutation,
  useSuggestStorypotCaptionsMutation,
  type StorypotAccount,
  type StorypotMe,
  type StorypotPlatform,
  type StorypotPostStatus,
  type StorypotSharePost,
  type StorypotVideo,
} from "@api";
import { ROUTES } from "@constants";

import { PAGES_COPY } from "../copy";
import { apiMessage } from "./scenes";

const COPY = PAGES_COPY.video.share;
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const TONE: Record<StorypotPostStatus, TagTone> = {
  waiting: "neutral",
  posting: "accent",
  posted: "success",
  failed: "danger",
  unknown: "warning",
  cancelled: "neutral",
};

/**
 * Sharing an approved, made video: tick the accounts, check each caption, then share now or
 * at a chosen time. Nothing is posted until an Owner or Approver answers "yes" to the exact
 * video, captions and accounts. Below it, the record: each account's post on its own line,
 * as Waiting, Posted with its link, or Failed with the reason and a way to try again.
 */
export const ShareCard: React.FC<{
  video: StorypotVideo;
  me: StorypotMe;
}> = ({ video, me }) => {
  const navigate = useNavigate();
  const [watching, setWatching] = useState(false);
  const { data, isLoading, isError, refetch } = useGetStorypotSharesQuery(video.id, {
    pollingInterval: watching ? 3000 : 0,
  });
  const [suggest, suggesting] = useSuggestStorypotCaptionsMutation();
  const [confirm, confirming] = useConfirmStorypotShareMutation();
  const [cancel, cancelling] = useCancelStorypotShareMutation();
  const [retry, retrying] = useRetryStorypotPostMutation();
  const [resolve, resolving] = useResolveStorypotPostMutation();

  const [ticked, setTicked] = useState<string[]>([]);
  const [captions, setCaptions] = useState<Record<string, string>>({});
  const [suggested, setSuggested] = useState<Partial<Record<StorypotPlatform, string>>>({});
  const [suggestFailed, setSuggestFailed] = useState(false);
  const [timing, setTiming] = useState<"now" | "later">("now");
  const [time, setTime] = useState("");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Watch only while something is on its way out right now.
  const moving = Boolean(
    data?.shares.some(
      share =>
        share.status === "confirmed" &&
        share.posts.some(
          post => post.status === "posting" || (post.status === "waiting" && !share.scheduledFor),
        ),
    ),
  );
  useEffect(() => setWatching(moving), [moving]);

  // A new version starts with nothing ticked: what was ticked was for another video.
  useEffect(() => {
    setTicked([]);
    setCaptions({});
    setSuggested({});
  }, [video.currentVersion]);

  const accounts = useMemo(() => data?.accounts ?? [], [data]);
  const chosen = accounts.filter(account => ticked.includes(account.id));
  const scheduledAt = timing === "later" && time ? new Date(time) : null;
  const timeOk =
    timing === "now" || (scheduledAt !== null && scheduledAt.getTime() > Date.now() + 60_000);
  const allTest = chosen.every(
    account =>
      account.pretend || !data?.platforms.find(p => p.platform === account.platform)?.realPosting,
  );
  const postedHere = (account: StorypotAccount) =>
    data?.shares.some(
      share =>
        share.version === video.currentVersion &&
        share.posts.some(post => post.account === account.name && post.status === "posted"),
    );

  const fetchSuggestions = async (
    platforms: StorypotPlatform[],
    replace: boolean,
    fill: string[],
  ) => {
    setSuggestFailed(false);
    try {
      const result = await suggest({ id: video.id, platforms }).unwrap();
      setSuggested(previous => ({ ...previous, ...result.captions }));
      setCaptions(previous => {
        const next = { ...previous };
        for (const account of accounts) {
          const text = result.captions[account.platform];
          if (text && fill.includes(account.id)) {
            if (replace || !next[account.id]?.trim()) next[account.id] = text;
          }
        }
        return next;
      });
    } catch {
      setSuggestFailed(true);
    }
  };

  const onTick = (account: StorypotAccount, on: boolean) => {
    setError(null);
    if (!on) {
      setTicked(previous => previous.filter(id => id !== account.id));
      return;
    }
    setTicked(previous => [...previous, account.id]);
    const known = suggested[account.platform];
    if (known) {
      setCaptions(previous =>
        previous[account.id]?.trim() ? previous : { ...previous, [account.id]: known },
      );
    } else {
      void fetchSuggestions([account.platform], false, [account.id]);
    }
  };

  const onConfirm = async () => {
    setError(null);
    try {
      await confirm({
        id: video.id,
        baseVersion: video.currentVersion,
        posts: chosen.map(account => ({
          accountId: account.id,
          caption: (captions[account.id] ?? "").trim(),
        })),
        ...(scheduledAt ? { scheduledFor: scheduledAt.toISOString() } : {}),
      }).unwrap();
      setAsking(false);
      setTicked([]);
      toast.success(scheduledAt ? COPY.scheduled : COPY.confirmed);
    } catch (e) {
      setAsking(false);
      setError(apiMessage(e, COPY.confirmFailed));
    }
  };
  const onCancel = async (shareId: string) => {
    try {
      await cancel(shareId).unwrap();
    } catch (e) {
      toast.error(apiMessage(e, COPY.cancelFailed));
    }
  };
  const onRetry = async (post: StorypotSharePost) => {
    try {
      await retry(post.id).unwrap();
    } catch (e) {
      toast.error(apiMessage(e, COPY.retryFailed));
    }
  };
  const onResolve = async (post: StorypotSharePost, wasPosted: boolean) => {
    try {
      await resolve({ postId: post.id, wasPosted }).unwrap();
    } catch (e) {
      toast.error(apiMessage(e, COPY.retryFailed));
    }
  };

  const question = scheduledAt
    ? COPY.askLater(chosen.length, when(scheduledAt.toISOString()))
    : COPY.askNow(chosen.length);

  return (
    <Card>
      <div className="flex flex-col gap-ds-3" data-testid="storypot-share">
        <div className="flex flex-col gap-ds-1">
          <h2 className="ds-type-h4 text-ds-ink">{COPY.title}</h2>
          <p className="ds-type-caption text-ds-muted">{COPY.note}</p>
        </div>

        {isLoading && <Skeleton lines={4} />}
        {isError && (
          <InlineMessage tone="danger">
            {COPY.loadError}{" "}
            <Button variant="link" size="sm" onClick={() => void refetch()}>
              {PAGES_COPY.video.tryAgain}
            </Button>
          </InlineMessage>
        )}

        {data && !me.can.share && (
          <p className="ds-type-caption text-ds-muted">{COPY.onlyApprover}</p>
        )}

        {data && me.can.share && !data.canShare && (
          <p className="ds-type-body-compact text-ds-ink-2">{data.reason}</p>
        )}

        {data && me.can.share && data.canShare && accounts.length === 0 && (
          <div className="flex flex-col gap-ds-2 rounded-ds-control bg-ds-sunken p-ds-3">
            <span className="ds-type-label text-ds-ink">{COPY.noAccounts}</span>
            {me.can.manageAccounts ? (
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => navigate(ROUTES.STORYPOT_ACCOUNTS)}
                >
                  {COPY.noAccountsOwner}
                </Button>
              </div>
            ) : (
              <span className="ds-type-caption text-ds-muted">{COPY.noAccountsOther}</span>
            )}
          </div>
        )}

        {data && me.can.share && data.canShare && accounts.length > 0 && (
          <>
            <ul className="flex flex-col gap-ds-2">
              {accounts.map(account => {
                const on = ticked.includes(account.id);
                const platform = data.platforms.find(p => p.platform === account.platform);
                const test = account.pretend || !platform?.realPosting;
                return (
                  <li
                    key={account.id}
                    className="flex flex-col gap-ds-2 rounded-ds-control bg-ds-sunken p-ds-3"
                  >
                    <div className="flex flex-wrap items-center gap-ds-2">
                      <Checkbox
                        label={`${platform?.name ?? account.platform}: ${account.name}`}
                        checked={on}
                        disabled={account.needsReconnect}
                        onCheckedChange={next => onTick(account, next)}
                      />
                      {account.needsReconnect ? (
                        <Tag tone="danger">{COPY.reconnect}</Tag>
                      ) : (
                        test && <Tag tone="warning">{COPY.testMode}</Tag>
                      )}
                    </div>
                    {on && (
                      <>
                        {postedHere(account) && (
                          <span className="ds-type-caption text-ds-muted">
                            {COPY.alreadyPosted}
                          </span>
                        )}
                        <Field label={COPY.captionLabel(account.name)}>
                          <Textarea
                            rows={3}
                            maxLength={account.platform === "linkedin" ? 3000 : 2200}
                            value={captions[account.id] ?? ""}
                            placeholder={suggesting.isLoading ? COPY.suggesting : undefined}
                            onChange={event =>
                              setCaptions(previous => ({
                                ...previous,
                                [account.id]: event.target.value,
                              }))
                            }
                          />
                        </Field>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>

            {chosen.length > 0 && (
              <>
                <div className="flex flex-wrap items-center gap-ds-2">
                  <p className="ds-type-caption min-w-0 flex-1 text-ds-muted">
                    {me.sample.ai ? COPY.captionNoteSample : COPY.captionNote}
                  </p>
                  <Button
                    variant="link"
                    size="sm"
                    loading={suggesting.isLoading}
                    onClick={() =>
                      void fetchSuggestions([...new Set(chosen.map(a => a.platform))], true, ticked)
                    }
                  >
                    {COPY.suggestAgain}
                  </Button>
                </div>
                {suggestFailed && (
                  <InlineMessage tone="warning">{COPY.suggestFailed}</InlineMessage>
                )}

                <RadioGroup
                  label={COPY.whenLabel}
                  value={timing}
                  onValueChange={value => setTiming(value === "later" ? "later" : "now")}
                  options={[
                    { value: "now", label: COPY.now },
                    { value: "later", label: COPY.later },
                  ]}
                />
                {timing === "later" && (
                  <Field label={COPY.timeLabel} hint={!timeOk ? COPY.timeNeeded : undefined}>
                    <DateField
                      kind="datetime-local"
                      value={time}
                      onChange={event => setTime(event.target.value)}
                    />
                  </Field>
                )}
              </>
            )}

            {error && <InlineMessage tone="danger">{error}</InlineMessage>}

            <div className="flex flex-wrap justify-end gap-ds-2">
              <Button
                variant="primary"
                disabled={chosen.length === 0 || !timeOk}
                onClick={() => setAsking(true)}
              >
                {timing === "later" ? COPY.schedule : COPY.shareNow}
              </Button>
            </div>
          </>
        )}

        {data && data.shares.length > 0 && (
          <div className="flex flex-col gap-ds-2" data-testid="storypot-share-record">
            <h3 className="ds-type-label text-ds-ink">{COPY.recordTitle}</h3>
            {data.shares.map(share => {
              const pending = share.posts.some(post => post.status === "waiting");
              return (
                <div key={share.id} className="flex flex-col border-t border-ds-line pt-ds-2">
                  <span className="ds-type-caption text-ds-muted">
                    {COPY.sharedBy(share.confirmedBy, when(share.confirmedAt), share.version)}
                    {share.scheduledFor ? `. ${COPY.scheduledFor(when(share.scheduledFor))}` : ""}
                  </span>
                  <ul className="flex flex-col">
                    {share.posts.map(post => (
                      <li key={post.id} className="flex flex-col gap-ds-1 py-ds-2">
                        <div className="flex flex-wrap items-center gap-ds-2">
                          <span className="ds-type-body-compact min-w-0 flex-1 text-ds-ink">
                            {post.account}
                          </span>
                          <Tag tone={TONE[post.status]}>
                            {post.status === "posted" && post.test
                              ? COPY.postedTest
                              : COPY.status[post.status]}
                          </Tag>
                          {post.link && (
                            <Link href={post.link} target="_blank" rel="noreferrer">
                              <span className="flex items-center gap-ds-1">
                                {COPY.open}
                                <ExternalLink size={14} aria-hidden />
                              </span>
                            </Link>
                          )}
                          {post.status === "failed" && me.can.share && (
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={retrying.isLoading && retrying.originalArgs === post.id}
                              onClick={() => void onRetry(post)}
                            >
                              {COPY.retry}
                            </Button>
                          )}
                        </div>
                        {post.status === "unknown" ? (
                          <div className="flex flex-col gap-ds-2">
                            <span className="ds-type-caption text-ds-ink-2">
                              {COPY.unknownBody}
                            </span>
                            {me.can.share && (
                              <div className="flex flex-wrap gap-ds-2">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  loading={retrying.isLoading && retrying.originalArgs === post.id}
                                  onClick={() => void onRetry(post)}
                                >
                                  {COPY.checkAgain}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={resolving.isLoading}
                                  onClick={() => void onResolve(post, true)}
                                >
                                  {COPY.wasPosted}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={resolving.isLoading}
                                  onClick={() => void onResolve(post, false)}
                                >
                                  {COPY.wasNotPosted}
                                </Button>
                              </div>
                            )}
                          </div>
                        ) : (
                          post.error && (
                            <span className="ds-type-caption text-ds-ink-2">{post.error}</span>
                          )
                        )}
                      </li>
                    ))}
                  </ul>
                  {pending && me.can.share && (
                    <div className="flex flex-wrap items-center gap-ds-2 pb-ds-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={cancelling.isLoading && cancelling.originalArgs === share.id}
                        onClick={() => void onCancel(share.id)}
                      >
                        {COPY.cancelShare}
                      </Button>
                      <span className="ds-type-caption text-ds-muted">{COPY.toChange}</span>
                    </div>
                  )}
                </div>
              );
            })}
            <p className="ds-type-caption text-ds-muted">{COPY.oneFailing}</p>
          </div>
        )}
      </div>

      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={question}
        description={COPY.askBody(video.currentVersion)}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAsking(false)}>
              {COPY.cancel}
            </Button>
            <Button
              variant="primary"
              loading={confirming.isLoading}
              onClick={() => void onConfirm()}
            >
              {scheduledAt ? COPY.confirmLater : COPY.confirmNow}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-ds-3">
          <ul className="flex flex-col gap-ds-2">
            {chosen.map(account => (
              <li
                key={account.id}
                className="flex flex-col gap-ds-1 rounded-ds-control bg-ds-sunken p-ds-3"
              >
                <span className="ds-type-label text-ds-ink">{account.name}</span>
                <span className="ds-type-body-compact whitespace-pre-wrap text-ds-ink-2">
                  {(captions[account.id] ?? "").trim() || COPY.noCaption}
                </span>
              </li>
            ))}
          </ul>
          {allTest && <InlineMessage tone="warning">{COPY.askTest}</InlineMessage>}
        </div>
      </Dialog>
    </Card>
  );
};

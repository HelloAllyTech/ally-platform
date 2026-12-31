import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import {
  Banner,
  Button,
  Card,
  Dialog,
  EmptyState,
  Field,
  Input,
  Switch,
  Textarea,
} from "@ally-ui-mono/design-system";
import {
  useGetStorypotAdminSettingsQuery,
  useGetStorypotFailedJobsQuery,
  useGetStorypotAdminOrgsQuery,
  useGetStorypotFailedPostsQuery,
  useSaveStorypotAdminSettingMutation,
  type StorypotAdminSettings,
} from "@api";

import { STAFF_COPY, staffError } from "../copy";
import { LoadState } from "./LoadState";

type Key = keyof StorypotAdminSettings;

/** One setting, loaded and saved as a whole. `draft` is null until it has loaded. */
function useSetting<K extends Key>(key: K) {
  const query = useGetStorypotAdminSettingsQuery();
  const [saveSetting, saving] = useSaveStorypotAdminSettingMutation();
  const [draft, setDraft] = useState<StorypotAdminSettings[K] | null>(null);
  const loaded = query.data?.[key];
  useEffect(() => {
    if (loaded !== undefined) setDraft(loaded);
  }, [loaded]);
  const save = async (value: StorypotAdminSettings[K] | null = draft) => {
    if (value === null) return;
    try {
      await saveSetting({ key, value }).unwrap();
      toast.success(STAFF_COPY.common.saved);
    } catch (e) {
      toast.error(staffError(e));
      if (loaded !== undefined) setDraft(loaded);
    }
  };
  return { query, draft, setDraft, save, saving: saving.isLoading };
}

const SaveRow: React.FC<{ saving: boolean }> = ({ saving }) => (
  <div>
    <Button type="submit" variant="primary" loading={saving}>
      {STAFF_COPY.common.save}
    </Button>
  </div>
);

/** Which video styles and starting templates organisations can pick. */
export const TemplatesPanel: React.FC = () => {
  const COPY = STAFF_COPY.templates;
  const styles = useSetting("styles");
  const templates = useSetting("templates");
  const list = (
    title: string,
    s: ReturnType<typeof useSetting<"styles">> | ReturnType<typeof useSetting<"templates">>,
  ) => (
    <Card>
      <div className="flex flex-col gap-ds-3">
        <h2 className="ds-type-h4 text-ds-ink">{title}</h2>
        {(s.draft ?? []).map(item => (
          <Switch
            key={item.id}
            label={item.name}
            checked={item.enabled}
            disabled={s.saving}
            onCheckedChange={enabled => {
              const next = (s.draft ?? []).map(i => (i.id === item.id ? { ...i, enabled } : i));
              s.setDraft(next);
              void s.save(next);
            }}
          />
        ))}
      </div>
    </Card>
  );
  return (
    <LoadState
      loading={styles.query.isLoading}
      error={styles.query.isError}
      onRetry={() => void styles.query.refetch()}
    >
      <div className="flex flex-col gap-ds-4" data-testid="storypot-admin-templates">
        <div className="grid gap-ds-4 lg:grid-cols-2">
          {list(COPY.stylesTitle, styles)}
          {list(COPY.templatesTitle, templates)}
        </div>
        <p className="ds-type-caption text-ds-muted">{COPY.hint}</p>
      </div>
    </LoadState>
  );
};

/** Rules every organisation's videos must pass. */
export const SafetyPanel: React.FC = () => {
  const COPY = STAFF_COPY.safety;
  const { query, draft, setDraft, save, saving } = useSetting("safety_rules");
  const [phrases, setPhrases] = useState("");
  const loadedPhrases = query.data?.safety_rules.blockedPhrases;
  useEffect(() => {
    if (loadedPhrases) setPhrases(loadedPhrases.join("\n"));
  }, [loadedPhrases]);

  return (
    <LoadState loading={query.isLoading} error={query.isError} onRetry={() => void query.refetch()}>
      {draft && (
        <form
          className="flex flex-col gap-ds-4"
          noValidate
          data-testid="storypot-admin-safety"
          onSubmit={event => {
            event.preventDefault();
            void save({
              ...draft,
              blockedPhrases: phrases
                .split("\n")
                .map(p => p.trim())
                .filter(Boolean),
            });
          }}
        >
          <Card>
            <div className="flex flex-col gap-ds-3">
              <h2 className="ds-type-h4 text-ds-ink">{COPY.topicsTitle}</h2>
              <p className="ds-type-caption text-ds-muted">{COPY.topicsHint}</p>
              {(["health", "mentalHealth", "children"] as const).map(topic => (
                <Switch
                  key={topic}
                  label={COPY[topic]}
                  checked={draft.strictTopics[topic]}
                  onCheckedChange={on =>
                    setDraft({ ...draft, strictTopics: { ...draft.strictTopics, [topic]: on } })
                  }
                />
              ))}
            </div>
          </Card>
          <Card>
            <div className="flex flex-col gap-ds-3">
              <h2 className="ds-type-h4 text-ds-ink">{COPY.phrasesTitle}</h2>
              <Field label={COPY.phrasesLabel} hint={COPY.phrasesHint}>
                <Textarea
                  rows={6}
                  value={phrases}
                  onChange={event => setPhrases(event.target.value)}
                />
              </Field>
            </div>
          </Card>
          <SaveRow saving={saving} />
        </form>
      )}
    </LoadState>
  );
};

const stamp = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";

/**
 * Videos that could not be made and posts that failed or need checking. Status and the
 * technical reason only: never a script, a caption, a token or the video itself.
 */
export const FailedJobsPanel: React.FC = () => {
  const COPY = STAFF_COPY.failed;
  const jobs = useGetStorypotFailedJobsQuery();
  const posts = useGetStorypotFailedPostsQuery();
  // Names come from the organisations list. If it can't be read, a short id is shown.
  const orgs = useGetStorypotAdminOrgsQuery(undefined);
  const orgName = (id: string) =>
    orgs.data?.find(org => org.id === id)?.name ?? COPY.organisation(id);
  return (
    <LoadState
      loading={jobs.isLoading || posts.isLoading}
      error={jobs.isError || posts.isError}
      onRetry={() => {
        void jobs.refetch();
        void posts.refetch();
      }}
    >
      <div className="flex flex-col gap-ds-4" data-testid="storypot-admin-failed">
        <Card>
          <div className="flex flex-col gap-ds-2">
            <h2 className="ds-type-h4 text-ds-ink">{COPY.jobsTitle}</h2>
            {(jobs.data ?? []).length === 0 ? (
              <EmptyState title={COPY.empty} description={COPY.emptyBody} />
            ) : (
              <ul className="flex flex-col">
                {(jobs.data ?? []).map(job => (
                  <li key={job.id} className="flex flex-col border-t border-ds-line py-ds-2">
                    <span className="ds-type-label text-ds-ink">
                      {orgName(job.tenantId)}, {stamp(job.finishedAt ?? job.createdAt)}
                    </span>
                    <span className="ds-type-caption text-ds-muted">
                      {COPY.job(job.version, job.attempts, job.creditsReturned)}
                    </span>
                    <span className="ds-type-caption break-words text-ds-ink-2">{job.error}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <Card>
          <div className="flex flex-col gap-ds-2">
            <h2 className="ds-type-h4 text-ds-ink">{COPY.postsTitle}</h2>
            <p className="ds-type-caption text-ds-muted">{COPY.postsNote}</p>
            {(posts.data ?? []).length === 0 ? (
              <EmptyState title={COPY.postsEmpty} />
            ) : (
              <ul className="flex flex-col">
                {(posts.data ?? []).map(post => (
                  <li key={post.id} className="flex flex-col border-t border-ds-line py-ds-2">
                    <span className="ds-type-label text-ds-ink">
                      {orgName(post.tenantId)}, {COPY.platform[post.platform] ?? post.platform},{" "}
                      {stamp(post.updatedAt)}
                    </span>
                    <span className="ds-type-caption text-ds-muted">
                      {post.status === "unknown" ? COPY.postUnknown : COPY.postFailed},{" "}
                      {COPY.attempts(post.attempts)}
                      {post.test ? `, ${COPY.postTest}` : ""}
                    </span>
                    <span className="ds-type-caption break-words text-ds-ink-2">
                      {post.technical || post.reason}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </LoadState>
  );
};

/** Platform switches, with stop-all, and the model names. */
export const SwitchesPanel: React.FC = () => {
  const COPY = STAFF_COPY.switches;
  const switches = useSetting("switches");
  const models = useSetting("models");
  const [confirming, setConfirming] = useState(false);
  const s = switches.draft;

  const set = (patch: Partial<StorypotAdminSettings["switches"]>) => {
    if (!s) return;
    const next = { ...s, ...patch };
    switches.setDraft(next);
    void switches.save(next);
  };

  return (
    <LoadState
      loading={switches.query.isLoading}
      error={switches.query.isError}
      onRetry={() => void switches.query.refetch()}
    >
      {s && (
        <div className="flex flex-col gap-ds-4" data-testid="storypot-admin-switches">
          {s.stopAll && <Banner tone="danger">{COPY.stopped}</Banner>}
          <Card>
            <div className="flex flex-col gap-ds-3">
              <h2 className="ds-type-h4 text-ds-ink">{COPY.stopTitle}</h2>
              <p className="ds-type-body-compact text-ds-ink-2">{COPY.stopBody}</p>
              <div>
                {s.stopAll ? (
                  <Button
                    variant="secondary"
                    loading={switches.saving}
                    onClick={() => set({ stopAll: false })}
                  >
                    {COPY.resume}
                  </Button>
                ) : (
                  <Button variant="danger" onClick={() => setConfirming(true)}>
                    {COPY.stopAll}
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex flex-col gap-ds-3">
              <h2 className="ds-type-h4 text-ds-ink">{COPY.partsTitle}</h2>
              <Switch
                label={COPY.rendering}
                checked={s.rendering}
                onCheckedChange={rendering => set({ rendering })}
              />
              <Switch
                label={COPY.websiteReading}
                checked={s.websiteReading}
                onCheckedChange={websiteReading => set({ websiteReading })}
              />
            </div>
          </Card>

          <Card>
            <div className="flex flex-col gap-ds-3">
              <h2 className="ds-type-h4 text-ds-ink">{COPY.postingTitle}</h2>
              <p className="ds-type-caption text-ds-muted">{COPY.postingHint}</p>
              {(["instagram", "facebook", "linkedin"] as const).map(platform => (
                <Switch
                  key={platform}
                  label={COPY[platform]}
                  checked={s.realPosting[platform]}
                  onCheckedChange={on => set({ realPosting: { ...s.realPosting, [platform]: on } })}
                />
              ))}
            </div>
          </Card>

          {models.draft && (
            <Card>
              <form
                className="flex flex-col gap-ds-3"
                noValidate
                onSubmit={event => {
                  event.preventDefault();
                  void models.save();
                }}
              >
                <h2 className="ds-type-h4 text-ds-ink">{COPY.modelsTitle}</h2>
                <p className="ds-type-caption text-ds-muted">{COPY.modelsHint}</p>
                <div className="grid gap-ds-3 sm:grid-cols-2">
                  <Field label={COPY.writer}>
                    <Input
                      code
                      value={models.draft.writer}
                      onChange={event =>
                        models.setDraft({ ...models.draft!, writer: event.target.value })
                      }
                    />
                  </Field>
                  <Field label={COPY.helper}>
                    <Input
                      code
                      value={models.draft.helper}
                      onChange={event =>
                        models.setDraft({ ...models.draft!, helper: event.target.value })
                      }
                    />
                  </Field>
                </div>
                <SaveRow saving={models.saving} />
              </form>
            </Card>
          )}

          <Dialog
            open={confirming}
            onOpenChange={setConfirming}
            title={COPY.confirmTitle}
            description={COPY.confirmBody}
            size="sm"
            footer={
              <>
                <Button variant="secondary" onClick={() => setConfirming(false)}>
                  {STAFF_COPY.common.cancel}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    setConfirming(false);
                    set({ stopAll: true });
                  }}
                >
                  {COPY.stopAll}
                </Button>
              </>
            }
          />
        </div>
      )}
    </LoadState>
  );
};

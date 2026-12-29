import React, { useEffect, useState } from "react";

import { Link } from "react-router-dom";

import {
  Button,
  ChatMessage,
  ChatThread,
  EmptyState,
  Field,
  InlineMessage,
  Input,
  RowButton,
  Skeleton,
  Spinner,
  Tag,
  Textarea,
  type TagTone,
} from "@ally-ui-mono/design-system";
import {
  useCreateCourseLabBuildMutation,
  useGetCourseLabBuildQuery,
  useGetCourseLabBuildsQuery,
  useSayToCourseLabBuildMutation,
  useStopCourseLabBuildMutation,
  type CourseLabBuild,
  type CourseLabBuildStatus,
} from "@api";
import { en, ROUTES } from "@constants";

import { CheckList } from "./CheckList";

const t = en.courseLab.build;

/** Matches ally-be `COURSE_LAB_BUILDER.MIN_BRIEF_CHARS` / `MAX_MESSAGE_CHARS`. */
const MIN_BRIEF_CHARS = 20;
const MAX_TEXT_CHARS = 8000;
/** How often a working build is read again. */
const POLL_MS = 3000;

const STATUS_TONE: Record<CourseLabBuildStatus, TagTone> = {
  working: "accent",
  waiting: "warning",
  loaded: "success",
  failed: "danger",
  stopped: "neutral",
};

const StatusTag: React.FC<{ status: CourseLabBuildStatus }> = ({ status }) => (
  <Tag tone={STATUS_TONE[status] ?? "neutral"}>{t.statusLabel[status] ?? status}</Tag>
);

const errorMessage = (error: unknown, fallback: string) =>
  (error as { data?: { message?: string } } | undefined)?.data?.message ?? fallback;

/** The brief form's fields (ally-be `CourseLabBriefFieldsDto`); all optional. */
interface BriefFields {
  learners: string;
  outcomes: string;
  skills: string;
  minutes: string;
  languages: string;
}

const EMPTY_FIELDS: BriefFields = {
  learners: "",
  outcomes: "",
  skills: "",
  minutes: "",
  languages: "",
};

const NewBuild: React.FC<{ onStarted: (id: string) => void }> = ({ onStarted }) => {
  const [fields, setFields] = useState<BriefFields>(EMPTY_FIELDS);
  const [brief, setBrief] = useState("");
  const [create, { isLoading, error, isError }] = useCreateCourseLabBuildMutation();
  const set = (key: keyof BriefFields) => (value: string) =>
    setFields(current => ({ ...current, [key]: value }));
  // What the server will build the brief from: every filled field plus the notes.
  const length =
    brief.trim().length +
    (["learners", "outcomes", "skills", "languages"] as const).reduce(
      (n, key) => n + fields[key].trim().length,
      0,
    );
  const minutes = Number(fields.minutes);

  const start = async () => {
    const sent = {
      learners: fields.learners.trim() || undefined,
      outcomes: fields.outcomes.trim() || undefined,
      skills: fields.skills.trim() || undefined,
      languages: fields.languages.trim() || undefined,
      minutes: Number.isInteger(minutes) && minutes > 0 ? minutes : undefined,
    };
    const anyField = Object.values(sent).some(value => value !== undefined);
    const result = await create(
      anyField ? { brief: brief.trim(), fields: sent } : { brief: brief.trim() },
    );
    if ("data" in result && result.data) onStarted(result.data.id);
  };

  return (
    <section aria-label={t.briefTitle} className="flex flex-col gap-3">
      <h2 className="text-base font-semibold text-typography-900">{t.briefTitle}</h2>
      <p className="text-sm text-typography-600">{t.briefIntro}</p>
      <Field label={t.learnersLabel}>
        <Input
          maxLength={1000}
          value={fields.learners}
          placeholder={t.learnersPlaceholder}
          onChange={event => set("learners")(event.target.value)}
        />
      </Field>
      <Field label={t.outcomesLabel}>
        <Textarea
          rows={2}
          maxLength={2000}
          value={fields.outcomes}
          placeholder={t.outcomesPlaceholder}
          onChange={event => set("outcomes")(event.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
        <Field label={t.skillsLabel} hint={t.skillsHint}>
          <Input
            maxLength={1000}
            value={fields.skills}
            placeholder={t.skillsPlaceholder}
            onChange={event => set("skills")(event.target.value)}
          />
        </Field>
        <Field label={t.minutesLabel}>
          <Input
            type="number"
            min={5}
            max={600}
            inputMode="numeric"
            value={fields.minutes}
            placeholder="20"
            onChange={event => set("minutes")(event.target.value)}
          />
        </Field>
      </div>
      <Field label={t.languagesLabel} hint={t.languagesHint}>
        <Input
          maxLength={300}
          value={fields.languages}
          placeholder={t.languagesPlaceholder}
          onChange={event => set("languages")(event.target.value)}
        />
      </Field>
      <Field
        label={t.briefLabel}
        hint={
          length > 0 && length < MIN_BRIEF_CHARS ? t.briefTooShort(MIN_BRIEF_CHARS) : t.briefHint
        }
      >
        <Textarea
          rows={4}
          maxLength={MAX_TEXT_CHARS}
          value={brief}
          placeholder={t.briefPlaceholder}
          onChange={event => setBrief(event.target.value)}
        />
      </Field>
      <div className="flex items-center gap-3">
        <Button disabled={isLoading || length < MIN_BRIEF_CHARS} onClick={() => void start()}>
          {isLoading ? t.starting : t.start}
        </Button>
        {isError && (
          <span role="alert" className="text-sm text-destructive-700">
            {errorMessage(error, t.startFailed)}
          </span>
        )}
      </div>
    </section>
  );
};

const statusLine = (build: CourseLabBuild) => {
  if (build.status === "working") return t.working;
  if (build.status === "loaded") return t.loaded;
  if (build.status === "stopped") return t.stopped;
  if (build.status === "failed") return build.error ?? t.failed;
  return t.waiting;
};

const Conversation: React.FC<{ id: string }> = ({ id }) => {
  const [polling, setPolling] = useState(true);
  const { data, isLoading, isError, refetch } = useGetCourseLabBuildQuery(id, {
    pollingInterval: polling ? POLL_MS : 0,
    refetchOnMountOrArgChange: true,
  });
  const [say, sayState] = useSayToCourseLabBuildMutation();
  const [stop, stopState] = useStopCourseLabBuildMutation();
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (data) setPolling(data.status === "working");
  }, [data]);

  if (isLoading) return <Skeleton lines={8} />;
  if (isError || !data)
    return (
      <div className="flex flex-col items-start gap-3">
        <InlineMessage tone="danger">{t.loadError}</InlineMessage>
        <Button variant="secondary" onClick={() => refetch()}>
          {en.courseLab.retry}
        </Button>
      </div>
    );

  const working = data.status === "working";
  const outOfSteps = data.passes >= data.maxPasses;
  const send = async () => {
    const message = draft.trim();
    if (!message || working || sayState.isLoading) return;
    const result = await say({ id, message });
    if ("data" in result) {
      setDraft("");
      setPolling(true);
    }
  };

  return (
    <section aria-label={data.title ?? t.untitled} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-base font-semibold text-typography-900">
            {data.title ?? t.untitled}
          </h2>
          <StatusTag status={data.status} />
        </div>
        {data.trackId && (
          <Link
            to={ROUTES.EDIT_TRACK(data.trackId)}
            className="text-sm text-primary-600 hover:underline"
            data-testid="course-lab-build-draft"
          >
            {t.openDraft}
          </Link>
        )}
      </div>

      <ChatThread label={t.listTitle}>
        <ChatMessage role="user">
          <span className="block text-xs text-typography-500">{t.yourBrief}</span>
          <span className="whitespace-pre-wrap">{data.brief}</span>
        </ChatMessage>
        {data.turns.map((turn, index) =>
          turn.who === "tool" ? (
            <p
              key={index}
              className="border-l-2 border-neutral-200 pl-3 text-xs text-typography-500"
              data-testid="course-lab-tool-line"
            >
              {turn.text}
            </p>
          ) : (
            <ChatMessage key={index} role={turn.who === "person" ? "user" : "assistant"}>
              <span className="whitespace-pre-wrap">{turn.text}</span>
            </ChatMessage>
          ),
        )}
      </ChatThread>

      <div className="flex items-center gap-2 text-sm text-typography-700" role="status">
        {working && <Spinner size="sm" label={t.statusLabel.working} />}
        <span>{statusLine(data)}</span>
      </div>

      <div className="flex flex-col gap-2">
        <Textarea
          rows={3}
          maxLength={MAX_TEXT_CHARS}
          value={draft}
          disabled={working || outOfSteps}
          placeholder={t.messagePlaceholder}
          aria-label={t.messagePlaceholder}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void send();
          }}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            disabled={!draft.trim() || working || outOfSteps || sayState.isLoading}
            onClick={() => void send()}
          >
            {sayState.isLoading ? t.sending : t.send}
          </Button>
          {working && (
            <Button
              size="sm"
              variant="secondary"
              disabled={stopState.isLoading}
              onClick={() => void stop(id)}
            >
              {stopState.isLoading ? t.stopping : t.stop}
            </Button>
          )}
          {sayState.isError && (
            <span role="alert" className="text-xs text-destructive-700">
              {errorMessage(sayState.error, t.sendFailed)}
            </span>
          )}
          <span className="text-xs text-typography-500">
            {outOfSteps
              ? t.allowanceUsed
              : t.usage(data.passes, data.maxPasses, data.inputTokens + data.outputTokens)}
          </span>
        </div>
      </div>

      <section
        aria-label={t.checksTitle}
        className="rounded-lg border border-neutral-200 bg-white px-5 py-4"
      >
        <h3 className="text-sm font-semibold text-typography-900">{t.checksTitle}</h3>
        {data.report ? (
          <CheckList checks={data.report.checks} />
        ) : (
          <p className="mt-2 text-sm text-typography-500">{t.noChecksYet}</p>
        )}
      </section>
    </section>
  );
};

/**
 * The Build tab: a person writes a brief, ally-be's course builder agent writes the course
 * file, checks it and loads a draft, and the two talk here until the draft is right.
 */
export const BuildView: React.FC = () => {
  const [anyWorking, setAnyWorking] = useState(false);
  const { data, isLoading, isError, refetch } = useGetCourseLabBuildsQuery(undefined, {
    refetchOnMountOrArgChange: true,
    pollingInterval: anyWorking ? POLL_MS : 0,
  });
  useEffect(() => setAnyWorking(!!data?.some(build => build.status === "working")), [data]);
  const builds = data ?? [];
  const [open, setOpen] = useState<string | "new" | null>(null);
  const current = open ?? builds[0]?.id ?? "new";

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[18rem_1fr]" data-testid="course-lab-build">
      <aside aria-label={t.listTitle} className="flex flex-col gap-2">
        <Button
          size="sm"
          variant={current === "new" ? "primary" : "secondary"}
          onClick={() => setOpen("new")}
        >
          {t.newBuild}
        </Button>
        {isLoading ? (
          <Skeleton lines={4} />
        ) : isError ? (
          <div className="flex flex-col items-start gap-2">
            <InlineMessage tone="danger">{t.listError}</InlineMessage>
            <Button size="sm" variant="secondary" onClick={() => refetch()}>
              {en.courseLab.retry}
            </Button>
          </div>
        ) : builds.length === 0 ? (
          <EmptyState title={t.listTitle} description={t.noBuilds} />
        ) : (
          <ul className="flex flex-col gap-1">
            {builds.map(build => (
              <li key={build.id}>
                <RowButton selected={current === build.id} onClick={() => setOpen(build.id)}>
                  <span className="block min-w-0 flex-1 text-sm">
                    <span className="block truncate text-typography-900">
                      {build.title ?? build.brief}
                    </span>
                    <span className="mt-1 block">
                      <StatusTag status={build.status} />
                    </span>
                  </span>
                </RowButton>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <div className="min-w-0">
        {isLoading && open === null ? (
          <Skeleton lines={8} />
        ) : current === "new" ? (
          <NewBuild onStarted={id => setOpen(id)} />
        ) : (
          <Conversation key={current} id={current} />
        )}
      </div>
    </div>
  );
};

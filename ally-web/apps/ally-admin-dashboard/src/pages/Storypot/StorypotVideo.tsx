import React, { useEffect, useMemo, useState } from "react";

import { ArrowDown, ArrowUp, Plus, Trash2, Undo2 } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  Banner,
  Button,
  Card,
  EmptyState,
  Field,
  InlineMessage,
  Input,
  LoadingRegion,
  RowButton,
  Skeleton,
  Tag,
} from "@ally-ui-mono/design-system";
import { checkLayout, type Scene, type Storyboard } from "@ally-ui-mono/storypot-player";
import {
  useAnswerStorypotSuggestionMutation,
  useGetStorypotIngredientsQuery,
  useGetStorypotMeQuery,
  useGetStorypotVideoQuery,
  useRestoreStorypotVideoMutation,
  useSaveStorypotStoryboardMutation,
  useUndoStorypotVideoMutation,
} from "@api";
import { PreviewPlayer } from "@components/storypot/player/PreviewPlayer";
import { SceneFrame } from "@components/storypot/player/SceneFrame";
import { ROUTES } from "@constants";

import { PAGES_COPY } from "./copy";
import { ChatPanel } from "./video/ChatPanel";
import { ChecksCard } from "./video/ChecksCard";
import { FinalVideoCard } from "./video/FinalVideoCard";
import { SceneForm } from "./video/SceneForm";
import { apiMessage, MAX_SCENES, newScene } from "./video/scenes";
import { ShareCard } from "./video/ShareCard";

const COPY = PAGES_COPY.video;
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/**
 * One video's storyboard: the script, the scenes as the player draws them, the form that
 * changes a scene, suggested wording, and every version. Nothing here saves on its own: the
 * person presses Save, and ally-be checks the storyboard and writes a new numbered version.
 */
export const StorypotVideo: React.FC = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data: me } = useGetStorypotMeQuery();
  // While a final video is being made the page asks again every few seconds, but never while
  // there are unsaved edits on screen: a fresh copy must not replace what someone is typing.
  const [watching, setWatching] = useState(false);
  const {
    data: video,
    isLoading,
    isError,
    error,
    refetch,
  } = useGetStorypotVideoQuery(id, {
    pollingInterval: watching ? 3000 : 0,
  });
  const { data: ingredients } = useGetStorypotIngredientsQuery();
  const [save, saving] = useSaveStorypotStoryboardMutation();
  const [undo, undoing] = useUndoStorypotVideoMutation();
  const [restore, restoring] = useRestoreStorypotVideoMutation();
  const [answer, answering] = useAnswerStorypotSuggestionMutation();

  const [draft, setDraft] = useState<Storyboard | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<{ text: string; moved: boolean } | null>(null);

  // The page's copy starts from what is saved, and again whenever a newer version arrives.
  const savedVersion = video?.currentVersion;
  useEffect(() => {
    if (!video) return;
    setDraft(video.storyboard);
    setSaveError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a different version loads
  }, [video?.id, savedVersion]);

  const making = video?.final?.status === "waiting" || video?.final?.status === "working";
  const edited = !!video && !!draft && JSON.stringify(draft) !== JSON.stringify(video.storyboard);
  useEffect(() => setWatching(making && !edited), [making, edited]);

  const pictures = useMemo(
    () =>
      (ingredients?.items ?? [])
        .filter(item => item.kind === "image" && item.status === "ready")
        .map(item => ({ id: item.id, title: item.title || item.fileName || "Picture" })),
    [ingredients],
  );
  const layout = useMemo(() => {
    if (!draft) return [];
    try {
      return checkLayout(draft);
    } catch {
      return [];
    }
  }, [draft]);

  const back = (
    <div>
      <Button variant="link" size="sm" onClick={() => navigate(ROUTES.STORYPOT)}>
        {COPY.back}
      </Button>
    </div>
  );

  if (isError) {
    const notFound = (error as { status?: number })?.status === 404;
    return (
      <div className="flex flex-col gap-ds-4">
        {back}
        <EmptyState
          title={notFound ? COPY.notFound : COPY.loadError}
          description={notFound ? COPY.notFoundBody : undefined}
          action={
            notFound ? undefined : (
              <Button variant="secondary" onClick={() => void refetch()}>
                {COPY.tryAgain}
              </Button>
            )
          }
        />
      </div>
    );
  }
  if (isLoading || !video || !draft || !me) {
    return (
      <div className="flex flex-col gap-ds-4">
        {back}
        <LoadingRegion loading skeleton={<Skeleton lines={8} />}>
          {null}
        </LoadingRegion>
      </div>
    );
  }

  const canEdit = me.can.editVideos;
  const dirty = JSON.stringify(draft) !== JSON.stringify(video.storyboard);
  const busy = saving.isLoading || undoing.isLoading || restoring.isLoading || answering.isLoading;
  const index = Math.max(
    0,
    draft.scenes.findIndex(scene => scene.id === selectedId),
  );
  const selected = draft.scenes[index];
  const setScenes = (scenes: Scene[]) => setDraft({ ...draft, scenes });

  const onSave = async () => {
    setSaveError(null);
    try {
      await save({ id, storyboard: draft, baseVersion: video.currentVersion }).unwrap();
      toast.success(COPY.saved);
    } catch (e) {
      const data = (e as { data?: { errorCode?: string; errors?: string[] } })?.data;
      setSaveError({
        text: data?.errors?.length ? data.errors.join(" ") : apiMessage(e, COPY.saveFailed),
        moved: data?.errorCode === "STORYPOT_VERSION_MOVED",
      });
    }
  };
  const run = async (action: Promise<unknown>, done: string) => {
    try {
      await action;
      toast.success(done);
    } catch (e) {
      toast.error(apiMessage(e, COPY.saveFailed));
    }
  };
  const move = (by: -1 | 1) => {
    const scenes = [...draft.scenes];
    const target = index + by;
    if (target < 0 || target >= scenes.length) return;
    [scenes[index], scenes[target]] = [scenes[target], scenes[index]];
    setScenes(scenes);
  };

  return (
    <div className="flex flex-col gap-ds-4" data-testid="storypot-video">
      {back}

      <div className="flex flex-wrap items-end gap-ds-3">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          {canEdit ? (
            <Field label={COPY.name}>
              <Input
                maxLength={120}
                value={draft.title}
                onChange={event => setDraft({ ...draft, title: event.target.value })}
              />
            </Field>
          ) : (
            <h1 className="ds-type-h2 text-ds-ink">{video.title}</h1>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-ds-2">
          <Tag tone={video.status === "approved" ? "success" : "neutral"}>
            {PAGES_COPY.videos.status[video.status]}
          </Tag>
          <Tag>{COPY.version(video.currentVersion)}</Tag>
          <Tag>{COPY.seconds(video.seconds)}</Tag>
          {video.aiMode === "sample" && <Tag tone="warning">{COPY.sample}</Tag>}
        </div>
        {canEdit && (
          <div className="flex items-center gap-ds-2">
            <Button
              variant="secondary"
              icon={<Undo2 aria-hidden />}
              disabled={!video.canUndo || dirty || busy}
              loading={undoing.isLoading}
              onClick={() => void run(undo(id).unwrap(), COPY.undone)}
            >
              {COPY.undo}
            </Button>
            <Button
              variant="primary"
              disabled={!dirty || busy}
              loading={saving.isLoading}
              onClick={() => void onSave()}
            >
              {COPY.save}
            </Button>
          </div>
        )}
      </div>

      {!canEdit && <InlineMessage tone="info">{COPY.readOnly}</InlineMessage>}
      {video.aiMode === "sample" && <InlineMessage tone="info">{COPY.sampleBody}</InlineMessage>}
      {video.problems.map(problem => (
        <Banner key={problem.problem} tone="warning">
          {problem.detail}
        </Banner>
      ))}
      {saveError && (
        <InlineMessage tone="danger" title={saveError.moved ? COPY.moved : COPY.saveFailed}>
          <span className="flex flex-wrap items-center gap-ds-3">
            {!saveError.moved && <span>{saveError.text}</span>}
            {saveError.moved && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDraft(video.storyboard);
                  setSaveError(null);
                  void refetch();
                }}
              >
                {COPY.loadNewest}
              </Button>
            )}
          </span>
        </InlineMessage>
      )}
      {dirty && !saveError && (
        <InlineMessage tone="warning">
          <span className="flex flex-wrap items-center gap-ds-3">
            <span>{COPY.unsaved}</span>
            <Button variant="link" size="sm" onClick={() => setDraft(video.storyboard)}>
              {COPY.discard}
            </Button>
          </span>
        </InlineMessage>
      )}

      <div className="grid gap-ds-4 lg:grid-cols-12">
        {/* Laptop: storyboard, chat and preview side by side. Narrower: the chat sits under the
            storyboard, and on a phone the three stack. */}
        <div className="flex min-w-0 flex-col gap-ds-4 lg:col-span-8 xl:col-span-4">
          {video.originalScript && (
            <Card>
              <div className="flex flex-col gap-ds-2">
                <h2 className="ds-type-h4 text-ds-ink">{COPY.yourScript}</h2>
                <p className="ds-type-body whitespace-pre-wrap text-ds-ink-2">
                  {video.originalScript}
                </p>
                <p className="ds-type-caption text-ds-muted">{COPY.yourScriptNote}</p>
              </div>
            </Card>
          )}

          <section className="flex flex-col gap-ds-3" aria-labelledby="storypot-scenes-title">
            <h2 id="storypot-scenes-title" className="ds-type-h4 text-ds-ink">
              {COPY.scenes}
            </h2>
            <ul className="grid grid-cols-2 gap-ds-2 sm:grid-cols-4">
              {draft.scenes.map((scene, i) => (
                <li key={scene.id}>
                  <RowButton
                    selected={i === index}
                    aria-label={COPY.sceneLabel(i + 1, scene.caption)}
                    onClick={() => setSelectedId(scene.id)}
                  >
                    <span className="flex w-full flex-col gap-ds-1">
                      <SceneFrame
                        storyboard={draft}
                        sceneIndex={i}
                        label={COPY.sceneLabel(i + 1, scene.caption)}
                      />
                      <span className="ds-type-caption text-ds-muted">{COPY.scene(i + 1)}</span>
                    </span>
                  </RowButton>
                </li>
              ))}
            </ul>
            {layout.length > 0 && (
              <InlineMessage tone="warning">
                <ul className="flex flex-col gap-ds-1">
                  {layout.map(problem => (
                    <li key={`${problem.sceneId}-${problem.problem}`}>
                      {COPY.problemIn(
                        draft.scenes.findIndex(scene => scene.id === problem.sceneId) + 1,
                        COPY.problems[problem.problem] ?? problem.detail,
                      )}
                    </li>
                  ))}
                </ul>
              </InlineMessage>
            )}
          </section>

          {selected && (
            <Card>
              <div className="flex flex-col gap-ds-4">
                <div className="flex flex-wrap items-center gap-ds-2">
                  <h2 className="ds-type-h4 flex-1 text-ds-ink">{COPY.scene(index + 1)}</h2>
                  {canEdit && (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={COPY.moveUp}
                        icon={<ArrowUp aria-hidden />}
                        disabled={index === 0}
                        onClick={() => move(-1)}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={COPY.moveDown}
                        icon={<ArrowDown aria-hidden />}
                        disabled={index === draft.scenes.length - 1}
                        onClick={() => move(1)}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={COPY.remove}
                        icon={<Trash2 aria-hidden />}
                        disabled={draft.scenes.length === 1}
                        onClick={() => setScenes(draft.scenes.filter((_, i) => i !== index))}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Plus aria-hidden />}
                        disabled={draft.scenes.length >= MAX_SCENES}
                        onClick={() => {
                          const added = newScene(draft.scenes, COPY.newCaption);
                          const scenes = [...draft.scenes];
                          scenes.splice(index + 1, 0, added);
                          setScenes(scenes);
                          setSelectedId(added.id);
                        }}
                      >
                        {COPY.addScene}
                      </Button>
                    </>
                  )}
                </div>
                <SceneForm
                  scene={selected}
                  pictures={pictures}
                  disabled={!canEdit}
                  onChange={scene =>
                    setScenes(draft.scenes.map((s, i) => (i === index ? scene : s)))
                  }
                />
              </div>
            </Card>
          )}
        </div>

        <div className="min-w-0 lg:col-span-8 lg:row-start-2 xl:col-span-4 xl:col-start-5 xl:row-start-1">
          <ChatPanel video={video} me={me} dirty={dirty} />
        </div>

        <div className="flex min-w-0 flex-col gap-ds-4 lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-1 xl:row-span-1">
          {selected && (
            <Card>
              <div className="flex flex-col gap-ds-2">
                <h2 className="ds-type-h4 text-ds-ink">{COPY.preview}</h2>
                <div className="mx-auto w-full max-w-xs">
                  <PreviewPlayer
                    storyboard={draft}
                    sceneIndex={index}
                    label={COPY.sceneLabel(index + 1, selected.caption)}
                    videoId={video.id}
                    clips={video.voice.mode === "live" && !dirty ? video.voice.clips : []}
                    copy={COPY.player}
                  />
                </div>
                <p className="ds-type-caption text-ds-muted">
                  {COPY.previewNote}{" "}
                  {video.voice.mode === "sample" ? COPY.previewNoteSilent : COPY.previewNoteVoice}
                </p>
              </div>
            </Card>
          )}

          <ChecksCard video={video} me={me} dirty={dirty} />

          <FinalVideoCard video={video} me={me} dirty={dirty} />

          <ShareCard video={video} me={me} />

          {video.suggestions.length > 0 && (
            <Card>
              <div className="flex flex-col gap-ds-3" data-testid="storypot-suggestions">
                <div className="flex flex-col gap-ds-1">
                  <h2 className="ds-type-h4 text-ds-ink">{COPY.suggestions.title}</h2>
                  <p className="ds-type-caption text-ds-muted">{COPY.suggestions.note}</p>
                </div>
                {video.suggestions.map(suggestion => (
                  <div
                    key={suggestion.id}
                    className="flex flex-col gap-ds-2 border-t border-ds-line pt-ds-3"
                  >
                    <div>
                      <p className="ds-type-label text-ds-muted">{COPY.suggestions.before}</p>
                      <p className="ds-type-body-compact text-ds-ink">{suggestion.before}</p>
                    </div>
                    <div>
                      <p className="ds-type-label text-ds-muted">{COPY.suggestions.after}</p>
                      <p className="ds-type-body-compact text-ds-ink">{suggestion.after}</p>
                    </div>
                    {suggestion.reason && (
                      <p className="ds-type-caption text-ds-muted">{suggestion.reason}</p>
                    )}
                    {canEdit && (
                      <div className="flex flex-wrap gap-ds-2">
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={dirty || busy}
                          onClick={() =>
                            void run(
                              answer({
                                id,
                                suggestionId: suggestion.id,
                                answer: "accept",
                              }).unwrap(),
                              COPY.suggestions.accepted,
                            )
                          }
                        >
                          {COPY.suggestions.accept}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={dirty || busy}
                          onClick={() =>
                            void run(
                              answer({
                                id,
                                suggestionId: suggestion.id,
                                answer: "decline",
                              }).unwrap(),
                              COPY.suggestions.declined,
                            )
                          }
                        >
                          {COPY.suggestions.decline}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
                {canEdit && dirty && (
                  <p className="ds-type-caption text-ds-muted">{COPY.suggestions.saveFirst}</p>
                )}
              </div>
            </Card>
          )}

          <Card>
            <div className="flex flex-col gap-ds-3" data-testid="storypot-versions">
              <div className="flex flex-col gap-ds-1">
                <h2 className="ds-type-h4 text-ds-ink">{COPY.versions.title}</h2>
                <p className="ds-type-caption text-ds-muted">{COPY.versions.note}</p>
              </div>
              <ul className="flex flex-col">
                {video.versions.map(version => (
                  <li
                    key={version.version}
                    className="flex items-start gap-ds-2 border-t border-ds-line py-ds-2"
                  >
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="ds-type-label text-ds-ink">
                        {COPY.version(version.version)}
                      </span>
                      <span className="ds-type-body-compact text-ds-ink-2">{version.note}</span>
                      <span className="ds-type-caption text-ds-muted">
                        {when(version.createdAt)}
                        {version.by ? `, ${COPY.versions.by(version.by)}` : ""}
                      </span>
                    </div>
                    {version.version === video.currentVersion ? (
                      <Tag tone="accent">{COPY.versions.current}</Tag>
                    ) : (
                      canEdit && (
                        <Button
                          variant="link"
                          size="sm"
                          disabled={dirty || busy}
                          onClick={() =>
                            void run(
                              restore({ id, version: version.version }).unwrap(),
                              COPY.versions.wentBack(version.version),
                            )
                          }
                        >
                          {COPY.versions.goBack}
                        </Button>
                      )
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

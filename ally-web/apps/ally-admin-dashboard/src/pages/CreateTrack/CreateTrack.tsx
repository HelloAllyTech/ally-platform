import { FC, useCallback, useEffect, useMemo, useState } from "react";

import { FormProvider, useFieldArray, useForm } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  Button as DsButton,
  Combobox,
  Select,
  Tooltip,
  TooltipProvider,
} from "@ally-ui-mono/design-system";
import { ANALYTICS_EVENTS, useAnalytics } from "@ally-ui-mono/ui-shared";
import {
  useCreateTrackMutation,
  useGetTrackTranslationsQuery,
  useResetTrackPreviewMutation,
  useStartTrackPreviewMutation,
  useLazyGetTrackByIdQuery,
  useUpdateTrackByIdMutation,
  useUpdateTrackStructureMutation,
  useUpdateLiveAttemptLimitMutation,
} from "@api";
import { WandStars, WarningAlt } from "@assets";
import { ActionConfirmationPopup, Button, Header } from "@components";
import { CourseImageContext, CourseImageContextValue } from "@components/image-studio";
import { getConsumerAppUrl } from "@components/organization-access-details/text-helpline/helpers";
import { ButtonVariant } from "@components/types";
import {
  DEFAULT_TRACK_FORM_VALUES,
  ROUTES,
  TRACK_ENTITY_LABEL,
  TRACK_SETTINGS_NODE_KEY,
  en,
} from "@constants";
import { useAllyGuideAccess, useCanUseCourseCopilot, useContentAuthoring } from "@hooks";
import {
  CompletionCriteria,
  SimulationStatus,
  TrackFormValues,
  TrackItemContent,
  TrackItemType,
} from "@types";

import { AllyNotesEditor } from "./components/AllyNotesEditor";
import { ItemEditorCanvas } from "./components/ItemEditorCanvas";
import { LandingPageEditor } from "./components/landing/LandingPageEditor";
import { TrackOutlineRail } from "./components/TrackOutlineRail";
import { TrackSettingsEditor } from "./components/TrackSettingsEditor";
import { TrackTranslationsEditor } from "./components/TrackTranslationsEditor";
import {
  TrackSelection,
  isLandingSelection,
  isSettingsSelection,
  isAllyNotesSelection,
  isTranslationsSelection,
} from "./components/types";
import {
  cloneSectionWithNewIds,
  createEmptySection,
  createItemFormValueFromTemplate,
  createItemOfType,
  deserializeTrack,
  extractTrackMetadata,
  getLiveAttemptLimitChanges,
  hasAssessmentRuleChanges,
  ItemPosition,
  moveTrackItem,
  serializeTrackForm,
  validateTrackForPublish,
} from "./trackFormUtils";

/**
 * Track 2.0 ("Course") builder. A 3-region shell (top bar / left outline rail /
 * right editor canvas) driven by one `useForm<TrackFormValues>`. Save persists
 * metadata then the whole structure; publish additionally flips status to ACTIVE.
 */
export const CreateTrack: FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const [trackId, setTrackId] = useState<string | null>(id ?? null);
  const canUseCourseCopilot = useCanUseCourseCopilot();
  const allyAccess = useAllyGuideAccess();
  // Create Courses off: an existing course opens read-only — the outline and
  // every editor render, nothing saves (ally-be refuses the write anyway). New
  // courses are blocked at the route.
  const { canAuthorCourses } = useContentAuthoring();
  const isViewOnly = Boolean(id) && !canAuthorCourses;
  const [selection, setSelection] = useState<TrackSelection>("settings");
  const [showDiscardPopup, setShowDiscardPopup] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showErrorPopover, setShowErrorPopover] = useState(false);
  // A save held back while the author confirms an assessment-rule change on a live course.
  const [pendingLiveSave, setPendingLiveSave] = useState<(() => Promise<unknown>) | null>(null);

  const [getTrackById, { data: trackDetail }] = useLazyGetTrackByIdQuery();
  // Drives the badge on the rail's Languages node. Skipped until the course
  // exists — a course with no id has nothing to translate.
  const { data: translations } = useGetTrackTranslationsQuery(trackId ?? "", {
    skip: !trackId,
  });
  const [createTrack] = useCreateTrackMutation();
  const [updateTrackMetadata] = useUpdateTrackByIdMutation();
  const [updateTrackStructure] = useUpdateTrackStructureMutation();
  const [updateLiveAttemptLimit] = useUpdateLiveAttemptLimitMutation();
  const { track } = useAnalytics();

  const formMethods = useForm<TrackFormValues>({
    defaultValues: DEFAULT_TRACK_FORM_VALUES,
    mode: "onChange",
  });
  const {
    control,
    watch,
    reset,
    getValues,
    formState: { isDirty },
  } = formMethods;

  const sectionArray = useFieldArray({ control, name: "sections", keyName: "fieldId" });

  // Keyed on the route param, not `trackId` state — `trackId` is also set
  // internally right after a fresh create (see `persist`), and refetching at
  // that moment races the structure PUT: the GET can return the just-created
  // track before it has any sections, which then wipes the in-progress form.
  useEffect(() => {
    if (id) getTrackById(id);
  }, [id, getTrackById]);

  useEffect(() => {
    if (trackDetail) reset(deserializeTrack(trackDetail));
  }, [trackDetail, reset]);

  // Browser-level unsaved-changes guard (in addition to the in-app popup).
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (isDirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const watchedValues = watch();
  const publishErrors = useMemo(() => validateTrackForPublish(watchedValues), [watchedValues]);
  const errorKeys = useMemo(
    () => new Set(publishErrors.map(error => error.nodeKey)),
    [publishErrors],
  );
  const canPublish = publishErrors.length === 0;
  const publishedLanguageCount = useMemo(
    () =>
      (translations?.languages ?? []).filter(language => language.status === "PUBLISHED").length,
    [translations],
  );

  /* ----------------------------- Rail actions ---------------------------- */

  const handleAddSection = () => {
    sectionArray.append(createEmptySection(sectionArray.fields.length));
  };

  const handleAddItem = (sectionIndex: number, type: TrackItemType) => {
    const section = getValues(`sections.${sectionIndex}`);
    const items = [...(section.items ?? []), createItemOfType(type)];
    formMethods.setValue(`sections.${sectionIndex}.items`, items, { shouldDirty: true });
    setSelection({ sectionIndex, itemIndex: items.length - 1 });
  };

  /**
   * "Choose from library" path: inserts a saved template's content as a
   * brand-new, fully independent item — content/completionCriteria arrive
   * already deep-copied by TemplatePickerModal, so nothing here can ever
   * mutate the template itself.
   */
  const handleAddItemFromTemplate = (
    sectionIndex: number,
    type: TrackItemType,
    content: TrackItemContent,
    completionCriteria: CompletionCriteria | null,
    title: string,
  ) => {
    const section = getValues(`sections.${sectionIndex}`);
    const newItem = createItemFormValueFromTemplate({ type, title, content, completionCriteria });
    const items = [...(section.items ?? []), newItem];
    formMethods.setValue(`sections.${sectionIndex}.items`, items, { shouldDirty: true });
    setSelection({ sectionIndex, itemIndex: items.length - 1 });
  };

  // Deleting is reversible here: the removed content is held for the toast's Undo instead of
  // asking "are you sure?" first (a confirm on every delete is the friction; losing work is the harm).
  const handleDeleteSection = (sectionIndex: number) => {
    const removed = cloneSectionWithNewIds(getValues(`sections.${sectionIndex}`), {
      keepServerIds: true,
    });
    const original = getValues(`sections.${sectionIndex}`);
    sectionArray.remove(sectionIndex);
    setSelection("settings");
    toast("Section deleted", {
      action: {
        label: "Undo",
        onClick: () => sectionArray.insert(sectionIndex, { ...removed, title: original.title }),
      },
    });
  };

  const handleRenameSection = (sectionIndex: number, title: string) => {
    formMethods.setValue(`sections.${sectionIndex}.title`, title, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const handleDuplicateSection = (sectionIndex: number) => {
    const copy = cloneSectionWithNewIds(getValues(`sections.${sectionIndex}`));
    sectionArray.insert(sectionIndex + 1, copy);
  };

  const handleDeleteItem = (sectionIndex: number, itemIndex: number) => {
    const section = getValues(`sections.${sectionIndex}`);
    const removed = section.items?.[itemIndex];
    const items = (section.items ?? []).filter((_, index) => index !== itemIndex);
    formMethods.setValue(`sections.${sectionIndex}.items`, items, { shouldDirty: true });
    setSelection("settings");
    if (removed) {
      toast("Component deleted", {
        action: {
          label: "Undo",
          onClick: () => {
            const current = [...(getValues(`sections.${sectionIndex}.items`) ?? [])];
            current.splice(itemIndex, 0, removed);
            formMethods.setValue(`sections.${sectionIndex}.items`, current, { shouldDirty: true });
          },
        },
      });
    }
  };

  const handleDuplicateItem = (sectionIndex: number, itemIndex: number) => {
    const section = getValues(`sections.${sectionIndex}`);
    const source = section.items?.[itemIndex];
    if (!source) return;
    const copy = cloneSectionWithNewIds({ ...section, items: [source] }).items[0];
    const items = [...(section.items ?? [])];
    items.splice(itemIndex + 1, 0, { ...copy, title: `${source.title || "Component"} (copy)` });
    formMethods.setValue(`sections.${sectionIndex}.items`, items, { shouldDirty: true });
    setSelection({ sectionIndex, itemIndex: itemIndex + 1 });
  };

  const handleReorderSections = (from: number, to: number) => {
    sectionArray.move(from, to);
  };

  /**
   * Moves a component within its section or into another (OPP-0697). The editor follows the
   * component that was open, wherever it now sits, so the trainer keeps editing the same one.
   */
  const handleMoveItem = (from: ItemPosition, to: ItemPosition) => {
    const current = getValues("sections");
    const next = moveTrackItem(current, from, to);
    if (next === current) return;
    const openId =
      typeof selection === "string"
        ? undefined
        : current[selection.sectionIndex]?.items?.[selection.itemIndex]?.localId;
    for (const sectionIndex of new Set([from.sectionIndex, to.sectionIndex])) {
      formMethods.setValue(`sections.${sectionIndex}.items`, next[sectionIndex].items, {
        shouldDirty: true,
      });
    }
    if (!openId) return;
    for (const [sectionIndex, section] of next.entries()) {
      const itemIndex = section.items.findIndex(item => item.localId === openId);
      if (itemIndex !== -1) {
        setSelection({ sectionIndex, itemIndex });
        return;
      }
    }
  };

  const sectionName = (sectionIndex: number) =>
    sections[sectionIndex]?.title?.trim() || `Section ${sectionIndex + 1}`;

  /* ------------------------------- Persist ------------------------------- */

  /** Persist metadata (+ optional status) then structure. Returns the id on success. */
  const persist = async (status?: SimulationStatus): Promise<string | null> => {
    const values = getValues();
    if (!values.title?.trim()) {
      toast.error(en.errors.titleIsRequired);
      return null;
    }

    setIsSaving(true);
    try {
      const metadata = extractTrackMetadata(values);
      let currentId = trackId;

      if (currentId) {
        await updateTrackMetadata({
          id: currentId,
          data: { ...metadata, ...(status ? { status } : {}) },
        }).unwrap();
      } else {
        const created = await createTrack(metadata).unwrap();
        currentId = created.id;
        setTrackId(created.id);
      }

      // A raised attempt limit (quiz or annotation) on a live course goes through
      // its own endpoint: the structure PUT treats `maxAttempts` as structural and
      // 409s once learners are enrolled. Sent first, so the PUT below then matches
      // what is stored.
      if (trackId && trackDetail?.status === SimulationStatus.ACTIVE) {
        for (const change of getLiveAttemptLimitChanges(trackDetail, values)) {
          await updateLiveAttemptLimit({
            trackItemId: change.trackItemId,
            maxAttempts: change.maxAttempts,
          }).unwrap();
          track(ANALYTICS_EVENTS.LIVE_QUIZ_ATTEMPTS_INCREASED, {
            trackItemId: change.trackItemId,
            itemType: change.itemType,
            maxAttempts: change.maxAttempts,
          });
        }
      }

      await updateTrackStructure({
        id: currentId,
        data: serializeTrackForm(values),
      }).unwrap();

      // On a fresh create the status flip needs its own call (metadata POST
      // has no status field).
      if (status && !trackId) {
        await updateTrackMetadata({ id: currentId, data: { status } }).unwrap();
      }

      // Reset from the server's copy, not the form's: a section or component
      // added in this session only gets its id here. Without it the next save
      // would create it again, and the Landing page could not key a chapter's
      // teaser to it. A failed refetch falls back to what was just sent.
      try {
        reset(deserializeTrack(await getTrackById(currentId).unwrap()));
      } catch {
        reset(getValues());
      }
      return currentId;
    } catch (error: any) {
      const message =
        error?.status === 409
          ? error?.data?.message ||
            "This track's structure is locked because learners are already enrolled."
          : error?.data?.message || `Failed to save ${TRACK_ENTITY_LABEL.toLowerCase()}`;
      toast.error(message);
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * Assessment settings are editable after learners enrol, but a change applies
   * to new attempts only, so confirm first. The track GET exposes no enrolment
   * count, so a published (ACTIVE) course stands in for "learners may be
   * enrolled". Returns true when the save was held for confirmation.
   */
  const holdForLiveEditConfirm = (run: () => Promise<unknown>): boolean => {
    if (
      !trackId ||
      trackDetail?.status !== SimulationStatus.ACTIVE ||
      !hasAssessmentRuleChanges(trackDetail, getValues())
    ) {
      return false;
    }
    setPendingLiveSave(() => run);
    return true;
  };

  const runSaveDraft = async () => {
    const savedId = await persist();
    return savedId ? [savedId] : null;
  };

  const handleSaveDraft = async () => {
    if (holdForLiveEditConfirm(runSaveDraft)) return null;
    return runSaveDraft();
  };

  const runPublish = async () => {
    const savedId = await persist(SimulationStatus.ACTIVE);
    if (savedId) {
      toast.success(`${TRACK_ENTITY_LABEL} published successfully`);
      navigate(-1);
    }
  };

  const handlePublish = async () => {
    if (!canPublish) return;
    if (holdForLiveEditConfirm(runPublish)) return;
    await runPublish();
  };

  const handleBack = () => {
    // A view-only admin has nothing to save, and the popup's "Save and exit" would fail.
    if (isDirty && !isViewOnly) setShowDiscardPopup(true);
    else navigate(-1);
  };

  const runSaveAndExit = async () => {
    const savedId = await persist();
    if (savedId) {
      setShowDiscardPopup(false);
      navigate(-1);
    }
  };

  const handleSaveAndExit = async () => {
    if (holdForLiveEditConfirm(runSaveAndExit)) {
      setShowDiscardPopup(false);
      return;
    }
    await runSaveAndExit();
  };

  const confirmLiveSave = async () => {
    const run = pendingLiveSave;
    setPendingLiveSave(null);
    if (run) await run();
  };

  const handleDiscard = () => {
    setShowDiscardPopup(false);
    navigate(-1);
  };

  /* ----------------------------- Image Studio ---------------------------- */

  // The backend makes the first image accepted in a course with no style
  // example that example; mirror it, so the next save doesn't clear it.
  const handleImageAccepted = useCallback(
    (imageId: string) => {
      if (!trackId || getValues("imageStyleAnchorId")) return;
      formMethods.setValue("imageStyleAnchorId", imageId, { shouldDirty: true });
    },
    [trackId, getValues, formMethods],
  );

  const courseImage = useMemo<CourseImageContextValue>(
    () => ({
      trackId,
      courseStyleId: watchedValues.imageStyleId ?? null,
      courseStyleAnchorId: watchedValues.imageStyleAnchorId ?? null,
      courseTitle: watchedValues.title,
      onImageAccepted: handleImageAccepted,
    }),
    [
      trackId,
      watchedValues.imageStyleId,
      watchedValues.imageStyleAnchorId,
      watchedValues.title,
      handleImageAccepted,
    ],
  );

  /* -------------------------------- Render ------------------------------- */

  // The same words as the shell's breadcrumb above the page ("New course" / "Edit course"), so the
  // trail and the heading never name the page two ways.
  const title = id
    ? isViewOnly
      ? `View ${TRACK_ENTITY_LABEL.toLowerCase()}`
      : en.nav.pages.editTrack
    : en.nav.pages.newTrack;
  const sections = watchedValues.sections ?? [];

  const renderCanvas = () => {
    if (isSettingsSelection(selection)) {
      return (
        <TrackSettingsEditor
          trackId={trackId}
          isPublished={trackDetail?.status === SimulationStatus.ACTIVE}
        />
      );
    }
    if (isLandingSelection(selection)) {
      return (
        <LandingPageEditor
          trackId={trackId}
          isPublished={trackDetail?.status === SimulationStatus.ACTIVE}
        />
      );
    }
    if (isTranslationsSelection(selection)) {
      return <TrackTranslationsEditor trackId={trackId} isDirty={isDirty} />;
    }
    if (isAllyNotesSelection(selection)) {
      return <AllyNotesEditor trackId={trackId} canDraft={canUseCourseCopilot} />;
    }
    const { sectionIndex, itemIndex } = selection;
    const item = sections[sectionIndex]?.items?.[itemIndex];
    if (!item) {
      return (
        <div className="h-full flex items-center justify-center text-sm text-typography-500">
          Select a component from the outline to edit it.
        </div>
      );
    }
    return (
      <>
        {!isViewOnly && (
          <div className="flex items-center justify-end gap-4 px-4 pt-2">
            {sections.length > 1 && (
              <div className="flex items-center gap-1.5" data-testid="move-item-section">
                <TooltipProvider>
                  <Tooltip label="Moves this component to the end of the section you pick. You can also drag it in the outline onto a spot in any section.">
                    <span
                      tabIndex={0}
                      className="whitespace-nowrap text-xs text-typography-600 underline decoration-dotted cursor-help"
                    >
                      Move to section
                    </span>
                  </Tooltip>
                </TooltipProvider>
                <div className="w-64">
                  {(() => {
                    const moveOptions = sections.map((section, index) => ({
                      value: String(index),
                      label: `${index + 1}. ${sectionName(index)}`,
                    }));
                    const onMove = (value: string) => {
                      const target = Number(value);
                      if (Number.isNaN(target) || target === sectionIndex) return;
                      handleMoveItem(
                        { sectionIndex, itemIndex },
                        { sectionIndex: target, itemIndex: sections[target]?.items?.length ?? 0 },
                      );
                      toast(`Moved to the end of "${sectionName(target)}"`);
                    };
                    return moveOptions.length >= 8 ? (
                      <Combobox
                        id={`move-item-${item.localId}`}
                        aria-label="Move this component to another section"
                        options={moveOptions}
                        value={String(sectionIndex)}
                        onValueChange={onMove}
                      />
                    ) : (
                      <Select
                        id={`move-item-${item.localId}`}
                        aria-label="Move this component to another section"
                        options={moveOptions}
                        value={String(sectionIndex)}
                        onValueChange={onMove}
                      />
                    );
                  })()}
                </div>
              </div>
            )}
            <DsButton
              variant="link"
              size="sm"
              onClick={() => handleDuplicateItem(sectionIndex, itemIndex)}
            >
              Duplicate component
            </DsButton>
          </div>
        )}
        <ItemEditorCanvas
          key={item.localId}
          sectionIndex={sectionIndex}
          itemIndex={itemIndex}
          type={item.type}
          onDelete={() => handleDeleteItem(sectionIndex, itemIndex)}
          isPublished={trackDetail?.status === SimulationStatus.ACTIVE}
        />
      </>
    );
  };

  // Only for a course that exists on the server: the copilot binds to the saved course, not to
  // whatever is in the form. Unsaved edits would be dropped on the way out (or the copilot would
  // edit a stale version), so the button waits for a save and says why.
  // OPP-0818: a course builder plays the saved, unpublished course as a learner.
  const [startTrackPreview, { isLoading: isOpeningPreview }] = useStartTrackPreviewMutation();
  const [resetTrackPreview, { isLoading: isResettingPreview }] = useResetTrackPreviewMutation();
  const [hasOpenedPreview, setHasOpenedPreview] = useState(false);
  const canPreview =
    !!trackId && !isViewOnly && !!trackDetail && trackDetail.status !== SimulationStatus.ACTIVE;
  const handlePreview = async () => {
    if (!trackId) return;
    // Opened before the request, so the browser treats it as the click's own window.
    const tab = window.open("about:blank", "_blank");
    try {
      await startTrackPreview(trackId).unwrap();
      const url = `${getConsumerAppUrl()}/track/${trackId}`;
      if (tab) tab.location.href = url;
      else window.open(url, "_blank");
      setHasOpenedPreview(true);
    } catch (error: any) {
      tab?.close();
      toast.error(error?.data?.message || en.coursePreview.failed);
    }
  };
  const handleStartPreviewOver = async () => {
    if (!trackId) return;
    try {
      await resetTrackPreview(trackId).unwrap();
      toast.success(en.coursePreview.startOverDone);
    } catch (error: any) {
      toast.error(error?.data?.message || en.coursePreview.failed);
    }
  };
  const previewButtons = canPreview ? (
    <>
      <TooltipProvider>
        <Tooltip label={isDirty ? en.coursePreview.unsavedHint : en.coursePreview.hint}>
          <span>
            <Button
              variant={ButtonVariant.TEXT}
              disabled={isDirty || isOpeningPreview}
              onClick={handlePreview}
              className="inline-flex items-center gap-1 px-4 py-1 h-[36px] text-primary-500"
            >
              {en.coursePreview.button}
            </Button>
          </span>
        </Tooltip>
      </TooltipProvider>
      {hasOpenedPreview && (
        <Button
          variant={ButtonVariant.TEXT}
          disabled={isResettingPreview}
          onClick={handleStartPreviewOver}
          className="inline-flex items-center px-4 py-1 h-[36px] text-primary-500"
        >
          {en.coursePreview.startOver}
        </Button>
      )}
    </>
  ) : undefined;

  const askCopilotButton =
    trackId && canUseCourseCopilot ? (
      <TooltipProvider>
        <Tooltip
          label={isDirty ? en.courseCopilot.askCopilotUnsaved : en.courseCopilot.askCopilotHint}
        >
          <span>
            <Button
              variant={ButtonVariant.TEXT}
              disabled={isDirty}
              onClick={() => navigate(`${ROUTES.COURSE_COPILOT_NEW}?trackId=${trackId}`)}
              className="inline-flex items-center gap-1 px-4 py-1 h-[36px] text-primary-500"
            >
              <WandStars className="w-4 h-4" />
              {en.courseCopilot.askCopilot}
            </Button>
          </span>
        </Tooltip>
      </TooltipProvider>
    ) : undefined;

  // Where a publish problem is, in the outline's own words, and a way to open it.
  const issueTarget = (nodeKey: string): { where: string; select: (() => void) | undefined } => {
    if (nodeKey === TRACK_SETTINGS_NODE_KEY) {
      return {
        where: en.simulation.publishIssueSettings(TRACK_ENTITY_LABEL),
        select: () => setSelection("settings"),
      };
    }
    const item = /^item:(\d+):(\d+)$/.exec(nodeKey);
    if (item) {
      const sectionIndex = Number(item[1]);
      const itemIndex = Number(item[2]);
      const name = sections[sectionIndex]?.items?.[itemIndex]?.title?.trim();
      return {
        where: `${sectionName(sectionIndex)} › ${name || `Component ${itemIndex + 1}`}`,
        select: () => setSelection({ sectionIndex, itemIndex }),
      };
    }
    const section = /^section:(\d+)$/.exec(nodeKey);
    const sectionIndex = section ? Number(section[1]) : null;
    const hasItems = sectionIndex !== null && (sections[sectionIndex]?.items?.length ?? 0) > 0;
    return {
      where: sectionIndex !== null ? sectionName(sectionIndex) : nodeKey,
      select:
        sectionIndex !== null && hasItems
          ? () => setSelection({ sectionIndex, itemIndex: 0 })
          : undefined,
    };
  };

  // Under Save and Publish, inside the header row (see Header's `actionsFooter`), so it can never
  // sit on top of the buttons it is about. It says plainly that publishing is blocked; each problem
  // says what is wrong and where, with a link that opens that part of the course.
  const publishIssues = canPublish ? undefined : (
    <div className="relative">
      <DsButton
        variant="ghost"
        size="sm"
        icon={<WarningAlt className="w-4 h-4" />}
        aria-expanded={showErrorPopover}
        onClick={() => setShowErrorPopover(prev => !prev)}
      >
        {en.simulation.publishBlockedSummary(publishErrors.length)}
      </DsButton>
      {showErrorPopover && (
        <div
          role="region"
          aria-label={en.simulation.publishBlockedTitle}
          className="absolute left-0 md:left-auto md:right-0 mt-1 w-80 max-w-[calc(100vw-2rem)] max-h-72 overflow-y-auto bg-white border border-border-light rounded-md shadow-lg p-3 z-30"
        >
          <p className="m-0 mb-2 text-xs font-semibold text-typography-900">
            {en.simulation.publishBlockedTitle}
          </p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {publishErrors.map((error, index) => {
              const target = issueTarget(error.nodeKey);
              return (
                <li key={`${error.nodeKey}-${index}`} className="text-xs text-typography-700">
                  <span className="flex gap-1.5">
                    <WarningAlt className="w-3.5 h-3.5 text-destructive-500 flex-shrink-0 mt-0.5" />
                    {error.message}
                  </span>
                  {target.select ? (
                    <DsButton
                      variant="link"
                      size="sm"
                      onClick={() => {
                        target.select?.();
                        setShowErrorPopover(false);
                      }}
                    >
                      {en.simulation.publishIssueGoTo(target.where)}
                    </DsButton>
                  ) : (
                    <span className="block text-typography-500">{target.where}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );

  return (
    <FormProvider {...formMethods}>
      <CourseImageContext.Provider value={courseImage}>
        {/* Below lg the outline rail sits above the editor and the page scrolls as
          one; side by side, the rail leaves the editor too narrow to use. */}
        <div className="lg:h-[100vh] lg:overflow-hidden font-primary">
          <Header
            isValid={canPublish}
            isPublishing={isSaving}
            onBack={handleBack}
            onPublish={handlePublish}
            onSaveDraft={handleSaveDraft}
            title={title}
            showPreview={false}
            type="Track"
            extraActions={
              previewButtons || askCopilotButton ? (
                <>
                  {previewButtons}
                  {askCopilotButton}
                </>
              ) : undefined
            }
            actionsFooter={publishIssues}
            viewOnly={
              isViewOnly
                ? {
                    title: en.contentAccess.viewOnlyBannerTitle,
                    subtitle: en.contentAccess.viewOnlyBannerSubtitle(
                      en.contentAccess.courses,
                      en.contentAccess.createCoursesToggle,
                    ),
                  }
                : undefined
            }
          />

          {/* `disabled` reaches every native control below; the rail's drag-reorder
            is not a control, so its handlers are no-ops instead. */}
          <fieldset
            disabled={isViewOnly}
            className="m-0 min-w-0 border-0 p-0 flex flex-col lg:flex-row lg:h-[calc(100vh-140px)]"
          >
            <TrackOutlineRail
              sections={sections}
              selection={selection}
              errorKeys={errorKeys}
              onSelectSettings={() => setSelection("settings")}
              onSelectLanding={() => setSelection("landing")}
              onSelectTranslations={() => setSelection("translations")}
              onSelectAllyNotes={allyAccess.canView ? () => setSelection("allyNotes") : undefined}
              publishedLanguageCount={publishedLanguageCount}
              onSelectItem={(sectionIndex, itemIndex) => setSelection({ sectionIndex, itemIndex })}
              onAddSection={handleAddSection}
              onAddItem={handleAddItem}
              onAddItemFromTemplate={handleAddItemFromTemplate}
              onDeleteSection={handleDeleteSection}
              onDuplicateSection={handleDuplicateSection}
              onRenameSection={handleRenameSection}
              onReorderSections={isViewOnly ? () => undefined : handleReorderSections}
              onMoveItem={isViewOnly ? () => undefined : handleMoveItem}
            />
            <div className="flex-1 min-w-0 lg:overflow-y-auto custom-scrollbar py-4 lg:p-6">
              {renderCanvas()}
            </div>
          </fieldset>

          <ActionConfirmationPopup
            isOpen={showDiscardPopup}
            onClose={() => setShowDiscardPopup(false)}
            title={en.simulation.unsaved}
            titleItalic={en.simulation.changes}
            description={en.simulation.discardDescription}
            primaryButton={{
              label: en.simulation.saveAndExit,
              onClick: handleSaveAndExit,
              variant: ButtonVariant.PRIMARY,
            }}
            secondaryButton={{
              label: en.simulation.discardChanges,
              onClick: handleDiscard,
              variant: ButtonVariant.SECONDARY,
            }}
          />

          <ActionConfirmationPopup
            isOpen={pendingLiveSave !== null}
            onClose={() => setPendingLiveSave(null)}
            title="Save changes to a live course?"
            description="Learners are already enrolled in this course. Attempts already submitted keep the rule they were judged on; your changes apply to new attempts."
            primaryButton={{
              label: "Save changes",
              onClick: confirmLiveSave,
              variant: ButtonVariant.PRIMARY,
            }}
            secondaryButton={{
              label: "Cancel",
              onClick: () => setPendingLiveSave(null),
              variant: ButtonVariant.SECONDARY,
            }}
          />
        </div>
      </CourseImageContext.Provider>
    </FormProvider>
  );
};

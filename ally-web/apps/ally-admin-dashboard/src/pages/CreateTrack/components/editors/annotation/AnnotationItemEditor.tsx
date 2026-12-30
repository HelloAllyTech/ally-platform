import { FC, useMemo, useState } from "react";

import { useFormContext, useWatch } from "react-hook-form";

import {
  Button,
  Input,
  RadioGroup,
  Tooltip,
  TooltipProvider,
  Field,
  Textarea,
} from "@ally-ui-mono/design-system";
import { ArtifactLabelPalette, ArtifactMarker } from "@ally-ui-mono/design-system";
import { TooltipIcon } from "@assets";
import {
  ANNOTATION_KIND_OPTIONS,
  ANNOTATION_REVEAL_OPTIONS,
  DEFAULT_ANNOTATION_SETTINGS,
  MAX_ANNOTATION_UNITS,
} from "@constants";
import { useContentAuthoring } from "@hooks";
import {
  AnnotationArtifactKind,
  AnnotationFormValue,
  AnnotationLabelDef,
  AnnotationRevealKey,
  AnnotationTarget,
  TrackFormValues,
  TrackItemType,
} from "@types";

import { resegmentArtifact } from "../../../annotationSegmentation";
import { AttemptLimitField } from "../AttemptLimitField";
import { ItemEditorFrame } from "../ItemEditorFrame";
import { AnnotationLabelsEditor } from "./AnnotationLabelsEditor";

interface AnnotationItemEditorProps {
  sectionIndex: number;
  itemIndex: number;
  onDelete: () => void;
  /** The course is live: Max attempts can only go up, through its own endpoint. */
  isPublished?: boolean;
}

const sectionClass = "border-t border-border-light pt-4 flex flex-col gap-3";
const headingClass = "text-sm font-semibold text-typography-900";
const subClass = "text-xs text-typography-500";

const EMPTY: AnnotationFormValue = {
  kind: "TRANSCRIPT",
  intro: "",
  units: [],
  labels: [],
  targets: [],
  settings: { ...DEFAULT_ANNOTATION_SETTINGS },
  sourceText: "",
};

/**
 * Authoring for the Annotation component, in the order the work actually
 * happens: paste the artifact, say what to look for, mark the answer, set the
 * rules. The answer key is laid down with the very same widget the learner
 * marks with, which is what stops the author's mental model drifting from the
 * thing learners see.
 */
export const AnnotationItemEditor: FC<AnnotationItemEditorProps> = ({
  sectionIndex,
  itemIndex,
  onDelete,
  isPublished = false,
}) => {
  const {
    control,
    setValue,
    formState: { defaultValues },
  } = useFormContext<TrackFormValues>();
  const { canAuthorCourses } = useContentAuthoring();
  const base = `sections.${sectionIndex}.items.${itemIndex}.annotation` as const;

  // What the server holds (the form's defaults are reset from it after every
  // load and save). Structure is locked on a live course, so index = item.
  const savedItem = defaultValues?.sections?.[sectionIndex]?.items?.[itemIndex];
  const isLive = isPublished && Boolean(savedItem?.serverId);

  const annotation =
    (useWatch({ control, name: base }) as AnnotationFormValue | undefined) ?? EMPTY;

  const [armedLabelId, setArmedLabelId] = useState<string | null>(null);
  const [dropNotice, setDropNotice] = useState<string | null>(null);

  const patch = (next: Partial<AnnotationFormValue>) => {
    setValue(base, { ...annotation, ...next }, { shouldDirty: true });
  };

  const overCap = annotation.units.length > MAX_ANNOTATION_UNITS;

  /** Re-segment on every keystroke so the author sees the learner's view live. */
  const applySource = (raw: string, kind: AnnotationArtifactKind) => {
    const { units, targets, droppedTargetCount } = resegmentArtifact({
      raw,
      kind,
      existingUnits: annotation.units,
      existingTargets: annotation.targets,
    });
    patch({ sourceText: raw, kind, units, targets });
    setDropNotice(
      droppedTargetCount
        ? `${droppedTargetCount} answer ${
            droppedTargetCount === 1 ? "mark was" : "marks were"
          } removed — their lines are gone.`
        : null,
    );
  };

  const toggleTarget = (unitId: string, labelId: string) => {
    const exists = annotation.targets.some(
      target => target.unitId === unitId && target.labelId === labelId,
    );
    patch({
      targets: exists
        ? annotation.targets.filter(
            target => !(target.unitId === unitId && target.labelId === labelId),
          )
        : [...annotation.targets, { unitId, labelId }],
    });
  };

  const setLabels = (labels: AnnotationLabelDef[]) => patch({ labels });

  const removeLabel = (labelId: string) => {
    if (armedLabelId === labelId) setArmedLabelId(null);
    patch({
      labels: annotation.labels.filter(label => label.id !== labelId),
      targets: annotation.targets.filter(target => target.labelId !== labelId),
    });
  };

  const setNote = (unitId: string, labelId: string, note: string) => {
    patch({
      targets: annotation.targets.map(target =>
        target.unitId === unitId && target.labelId === labelId ? { ...target, note } : target,
      ),
    });
  };

  const setSettings = (next: Partial<AnnotationFormValue["settings"]>) => {
    patch({ settings: { ...annotation.settings, ...next } });
  };

  const targetsByUnit = useMemo(() => {
    const map = new Map<string, AnnotationTarget[]>();
    for (const target of annotation.targets) {
      const list = map.get(target.unitId) ?? [];
      list.push(target);
      map.set(target.unitId, list);
    }
    return map;
  }, [annotation.targets]);

  const labelById = useMemo(
    () => new Map(annotation.labels.map(label => [label.id, label])),
    [annotation.labels],
  );

  const namedLabels = annotation.labels.filter(label => label.text.trim());

  return (
    <ItemEditorFrame
      sectionIndex={sectionIndex}
      itemIndex={itemIndex}
      type={TrackItemType.ANNOTATED_ARTIFACT}
      onDelete={onDelete}
    >
      {/* ---- Source ---- */}
      <div className="flex flex-col gap-3">
        <p className={headingClass}>The artifact</p>

        <div className="flex flex-wrap gap-2">
          {ANNOTATION_KIND_OPTIONS.map(option => (
            <Button
              key={option.value}
              variant={annotation.kind === option.value ? "primary" : "secondary"}
              size="sm"
              aria-pressed={annotation.kind === option.value}
              onClick={() => applySource(annotation.sourceText, option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
        <p className={subClass}>
          {ANNOTATION_KIND_OPTIONS.find(o => o.value === annotation.kind)?.hint}
        </p>

        <Field id={`${base}.intro`} label="What the learner is looking for">
          <Textarea
            value={annotation.intro ?? ""}
            onChange={event => patch({ intro: event.target.value })}
            rows={2}
            placeholder="e.g. Where does the caller minimise what they're feeling?"
          />
        </Field>

        <Field id={`${base}.sourceText`} label="Paste the transcript or note">
          <Textarea
            value={annotation.sourceText}
            onChange={event => applySource(event.target.value, annotation.kind)}
            rows={8}
            placeholder={
              annotation.kind === "TRANSCRIPT"
                ? "Caller: I don't really know why I called.\nVolunteer: Take your time."
                : "One paragraph per block.\n\nSeparate them with a blank line."
            }
          />
        </Field>

        <div className="flex items-center gap-3">
          <span className={overCap ? "text-xs font-medium text-destructive-500" : subClass}>
            {annotation.units.length} of {MAX_ANNOTATION_UNITS} lines
          </span>
          {overCap && (
            <span className="text-xs text-destructive-500">
              Trim the artifact before publishing.
            </span>
          )}
        </div>
        {dropNotice && <p className="text-xs text-destructive-500">{dropNotice}</p>}
      </div>

      {/* ---- Labels ---- */}
      <div className={sectionClass}>
        <AnnotationLabelsEditor
          labels={annotation.labels}
          onChange={setLabels}
          onRemoveLabel={removeLabel}
        />
      </div>

      {/* ---- Answer key ---- */}
      <div className={sectionClass}>
        <p className={headingClass}>The answer key</p>
        <p className={subClass}>
          Pick a label, then tap the lines it applies to. Add a note to each one — that note is what
          the learner reads when the answer is revealed, and it is the part they remember.
        </p>

        {!annotation.units.length || !namedLabels.length ? (
          <p className="rounded-md border border-dashed border-ds-line-strong px-3 py-6 text-center text-sm text-typography-500">
            {!annotation.units.length
              ? "Paste an artifact above to start marking."
              : "Name at least one label above to start marking."}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
            <ArtifactMarker
              units={annotation.units}
              labels={namedLabels}
              marks={annotation.targets.map(target => ({
                unitId: target.unitId,
                labelId: target.labelId,
              }))}
              armedLabelId={armedLabelId}
              onToggleMark={toggleTarget}
              renderUnitFooter={unitId => (
                <div className="flex flex-col gap-1.5">
                  {(targetsByUnit.get(unitId) ?? []).map(target => (
                    <Input
                      key={target.labelId}
                      value={target.note ?? ""}
                      onChange={event => setNote(unitId, target.labelId, event.target.value)}
                      placeholder={`Why is this "${
                        labelById.get(target.labelId)?.text ?? "marked"
                      }"?`}
                    />
                  ))}
                </div>
              )}
            />

            <div className="lg:sticky lg:top-4 lg:self-start">
              <ArtifactLabelPalette
                labels={namedLabels}
                armedLabelId={armedLabelId}
                onArm={setArmedLabelId}
              />
              <p className="mt-2 text-xs text-typography-500">
                {annotation.targets.length} mark
                {annotation.targets.length === 1 ? "" : "s"} in the key
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ---- Settings ---- */}
      <div className={sectionClass}>
        <p className={headingClass}>Scoring</p>

        <div className="flex flex-wrap items-end gap-5">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-typography-700">Pass score (%)</span>
            <div className="w-24">
              <Input
                type="number"
                min={0}
                max={100}
                value={annotation.settings.passScore}
                onChange={event => setSettings({ passScore: Number(event.target.value) })}
                onWheel={event => event.currentTarget.blur()}
              />
            </div>
          </label>

          <div className="flex flex-col gap-1">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-typography-700">
              Max attempts
              <TooltipProvider>
                <Tooltip
                  label={
                    isLive
                      ? "On a live course the limit can only go up, and applies to every enrolled learner."
                      : "Checking Unlimited lets learners retry this artifact as many times as they want."
                  }
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    icon={<TooltipIcon />}
                    aria-label="About max attempts"
                  />
                </Tooltip>
              </TooltipProvider>
            </span>
            <AttemptLimitField
              value={annotation.settings.maxAttempts}
              onChange={maxAttempts => setSettings({ maxAttempts })}
              savedValue={savedItem?.annotation?.settings?.maxAttempts}
              isLive={isLive}
              canEdit={canAuthorCourses}
            />
          </div>

          <label className="flex flex-col gap-1">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-typography-700">
              Cost of a wrong mark
              <TooltipProvider>
                <Tooltip label="Points deducted for each line marked that isn't in the answer key. Without a cost, marking every line with every label scores 100%. Set to 0 for a low-stakes practice run.">
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    icon={<TooltipIcon />}
                    aria-label="About the cost of a wrong mark"
                  />
                </Tooltip>
              </TooltipProvider>
            </span>
            <div className="w-24">
              <Input
                type="number"
                min={0}
                step={0.5}
                value={annotation.settings.falsePositivePenalty}
                onChange={event =>
                  setSettings({ falsePositivePenalty: Number(event.target.value) })
                }
                onWheel={event => event.currentTarget.blur()}
              />
            </div>
          </label>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <span className="text-xs font-medium text-typography-700">Show the answer key</span>
          <RadioGroup
            label="Show the answer key"
            value={annotation.settings.revealKey}
            onValueChange={value => setSettings({ revealKey: value as AnnotationRevealKey })}
            options={ANNOTATION_REVEAL_OPTIONS.map(option => ({
              value: option.value,
              label: option.label,
              description: option.hint,
            }))}
          />
        </div>

        <p className={`${subClass} pt-1`}>
          Learners are told the pass score and the cost of a wrong mark before they start, but never
          how many lines are in the key — that would turn it into a hunt.
        </p>
      </div>
    </ItemEditorFrame>
  );
};

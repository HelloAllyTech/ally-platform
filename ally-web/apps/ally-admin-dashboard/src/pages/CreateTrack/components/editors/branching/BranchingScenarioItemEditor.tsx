import { FC, lazy, Suspense, useMemo, useRef, useState } from "react";

import { useFormContext, useWatch } from "react-hook-form";
import { toast } from "sonner";

import {
  Button as DsButton,
  Combobox,
  Field,
  Input,
  RadioGroup,
  RowButton,
} from "@ally-ui-mono/design-system";
import { TooltipIcon, Trash } from "@assets";
import { Button } from "@components";
import { TextArea, Tooltip } from "@components/design-system-v2/adapters/Controls";
import { ImageSourceField, useCourseImage, useImageStudioEnabled } from "@components/image-studio";
import { ButtonVariant } from "@components/types";
import {
  MAX_BRANCHING_CHOICE_TEXT,
  MAX_BRANCHING_CHOICES,
  MAX_BRANCHING_NODE_TEXT,
  MAX_BRANCHING_NODES,
  MAX_BRANCHING_TAKEAWAY,
  MAX_BRANCHING_TITLE,
  MAX_QUESTION_IMAGE_BYTES,
  MAX_QUESTION_MEDIA_ALT_LENGTH,
  MIN_BRANCHING_DECISION_CHOICES,
  QUESTION_IMAGE_CONTENT_TYPES,
} from "@constants";
import {
  BranchingChoice,
  BranchingExperience,
  BranchingNode,
  BranchingOutcomeTone,
  BranchingScenarioContent,
  ImageCastOption,
  ImageReferenceOptions,
  TrackFormValues,
  TrackItemType,
} from "@types";

import { sceneContext, sceneReferenceOptions, sceneSlotKey } from "../../../branchingImages";
import {
  addStep,
  BranchingSceneMode,
  connectChoice,
  createEnding,
  endingScore,
  isEnding,
  isStoryExperience,
  OUTCOME_DEFAULT_SCORE,
  reachableNodeIds,
  removeChoiceFromNode,
  sceneMode,
  setSceneMode,
  storyPhotoWarning,
  validateBranching,
} from "../../../branchingScenario";
import { useTrackMediaUpload } from "../../../useTrackMediaUpload";
import { ItemEditorFrame } from "../ItemEditorFrame";
import { BranchingFlowCanvas } from "./BranchingFlowCanvas";
import { BranchingPreviewModal } from "./BranchingPreviewModal";

interface BranchingScenarioItemEditorProps {
  sectionIndex: number;
  itemIndex: number;
  onDelete: () => void;
}

const headingClass = "text-sm font-semibold text-typography-900";
const subClass = "text-xs text-typography-500";
const labelClass = "text-xs font-medium text-typography-700";

const NEW_SCENE = "__new__";

/** Cast and "Fill empty scenes": loaded only when Image Studio is on. */
const BranchingImageTools = lazy(() => import("./BranchingImageTools"));

const OUTCOME_OPTIONS: { value: BranchingOutcomeTone; label: string }[] = [
  { value: "POSITIVE", label: "Positive" },
  { value: "MIXED", label: "Mixed" },
  { value: "NEGATIVE", label: "Negative" },
];

const SCENE_MODE_OPTIONS: { value: BranchingSceneMode; label: string }[] = [
  { value: "choose", label: "Asks the learner to choose" },
  { value: "oneButton", label: "Continues with one button" },
  { value: "ending", label: "Is an ending" },
];

const HelpTip: FC<{ label: string }> = ({ label }) => (
  <Tooltip label={label} align="top">
    <span className="inline-flex items-center">
      <DsButton
        variant="ghost"
        size="sm"
        iconOnly
        icon={<TooltipIcon />}
        aria-label="More information"
      />
    </span>
  </Tooltip>
);

/**
 * Authoring for the Branching scenario component: a graph of scenes the learner
 * walks by making choices. A flow chart (left) shows every scene and choice and
 * is where branches are added and re-joined; a collapsed list view is the
 * keyboard alternative; the form (right) edits the selected scene. A scene with no choices is an ending, so "making an ending" and
 * "stopping asking a question" are the same switch; a scene with one choice shows the learner a single button.
 */
export const BranchingScenarioItemEditor: FC<BranchingScenarioItemEditorProps> = ({
  sectionIndex,
  itemIndex,
  onDelete,
}) => {
  const { control, setValue } = useFormContext<TrackFormValues>();
  const base = `sections.${sectionIndex}.items.${itemIndex}.branching` as const;
  const content = useWatch({ control, name: base }) as BranchingScenarioContent | undefined;
  const serverId = useWatch({
    control,
    name: `sections.${sectionIndex}.items.${itemIndex}.serverId`,
  });
  const localId = useWatch({
    control,
    name: `sections.${sectionIndex}.items.${itemIndex}.localId`,
  });
  const itemId = serverId || localId || `${sectionIndex}-${itemIndex}`;
  const course = useCourseImage();
  const imageStudioEnabled = useImageStudioEnabled();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [showList, setShowList] = useState(false);

  const problems = useMemo(() => (content ? validateBranching(content) : []), [content]);

  if (!content) {
    return (
      <ItemEditorFrame
        sectionIndex={sectionIndex}
        itemIndex={itemIndex}
        type={TrackItemType.BRANCHING_SCENARIO}
        onDelete={onDelete}
      >
        <p className={subClass}>This scenario has no content yet.</p>
      </ItemEditorFrame>
    );
  }

  const patch = (next: Partial<BranchingScenarioContent>) =>
    setValue(base, { ...content, ...next }, { shouldDirty: true });

  const selected =
    content.nodes.find(node => node.id === selectedId) ??
    content.nodes.find(node => node.id === content.startNodeId) ??
    content.nodes[0];

  const indexOfNode = (node: BranchingNode) => content.nodes.indexOf(node);
  const sceneLabel = (node: BranchingNode) =>
    node.title?.trim() || `Scene ${indexOfNode(node) + 1}`;
  const problemNodeIds = new Set(problems.map(problem => problem.nodeId));

  const updateNode = (id: string, next: Partial<BranchingNode>) =>
    patch({ nodes: content.nodes.map(node => (node.id === id ? { ...node, ...next } : node)) });

  const addScene = () => {
    const scene = createEnding();
    patch({ nodes: [...content.nodes, scene] });
    setSelectedId(scene.id);
  };

  const removeScene = (id: string) => {
    // Choices that led here are kept but left without a destination, so the
    // trainer is told which ones to re-point rather than losing their wording.
    patch({
      nodes: content.nodes
        .filter(node => node.id !== id)
        .map(node =>
          node.choices?.some(choice => choice.nextNodeId === id)
            ? {
                ...node,
                choices: node.choices.map(choice =>
                  choice.nextNodeId === id ? { ...choice, nextNodeId: "" } : choice,
                ),
              }
            : node,
        ),
    });
    setSelectedId(content.startNodeId === id ? null : content.startNodeId);
  };

  const setSettings = (next: Partial<NonNullable<BranchingScenarioContent["settings"]>>) =>
    patch({ settings: { ...content.settings, ...next } });

  const mode = sceneMode(selected);
  const ending = mode === "ending";

  const changeMode = (next: BranchingSceneMode) => {
    const edited = setSceneMode(content, selected.id, next);
    if (!edited) return;
    patch(edited);
    const dropped = (selected.choices?.length ?? 0) - 1;
    if (next === "oneButton" && dropped > 0) {
      // The only switch that quietly throws wording away, so say what happened.
      toast.info(
        `Kept choice 1 as the button and removed the other ${dropped === 1 ? "choice" : `${dropped} choices`}.`,
      );
    }
  };

  const setExperience = (experience: BranchingExperience) => {
    // Classic is the default and is stored by leaving the field out.
    const next: BranchingScenarioContent = { ...content };
    if (experience === BranchingExperience.STORY) next.experience = experience;
    else delete next.experience;
    setValue(base, next, { shouldDirty: true });
  };

  const setChoice = (choiceId: string, next: Partial<BranchingChoice>) =>
    updateNode(selected.id, {
      choices: (selected.choices ?? []).map(choice =>
        choice.id === choiceId ? { ...choice, ...next } : choice,
      ),
    });

  const setDestination = (choiceId: string, value: string) => {
    if (value !== NEW_SCENE) {
      setChoice(choiceId, { nextNodeId: value });
      return;
    }
    // One write for both the new scene and the choice that points at it.
    const scene = createEnding();
    patch({
      nodes: [
        ...content.nodes.map(node =>
          node.id === selected.id
            ? {
                ...node,
                choices: (node.choices ?? []).map(choice =>
                  choice.id === choiceId ? { ...choice, nextNodeId: scene.id } : choice,
                ),
              }
            : node,
        ),
        scene,
      ],
    });
  };

  const addChoice = () =>
    updateNode(selected.id, {
      choices: [...(selected.choices ?? []), { id: crypto.randomUUID(), text: "", nextNodeId: "" }],
    });

  const removeChoice = (choiceId: string) =>
    updateNode(selected.id, {
      choices: (selected.choices ?? []).filter(choice => choice.id !== choiceId),
    });

  const setOutcome = (outcome: BranchingOutcomeTone) =>
    updateNode(selected.id, { outcome, score: OUTCOME_DEFAULT_SCORE[outcome] });

  const reachable = reachableNodeIds(content);
  const unreachableIds = new Set(
    content.nodes.filter(node => !reachable.has(node.id)).map(node => node.id),
  );

  // Canvas edits: each is one pure content change, or a toast when it can't be done.
  const handleAddStep = (nodeId: string) => {
    const result = addStep(content, nodeId);
    if (!result) return;
    patch(result.content);
    setSelectedId(result.newNodeId);
    setSelectedEdgeId(null);
  };

  const handleConnect = (sourceId: string, targetId: string) => {
    const next = connectChoice(content, sourceId, targetId);
    if (next) patch(next);
    else
      toast.error(
        "That connection isn't possible: scenes allow up to 6 choices, and each choice leads somewhere different.",
      );
  };

  const handleDeleteEdge = (nodeId: string, choiceId: string) => {
    const next = removeChoiceFromNode(content, nodeId, choiceId);
    if (next) patch(next);
    else
      toast.error(
        "A scene needs at least one choice. To end the scene here, switch it to an ending in the form.",
      );
    setSelectedEdgeId(null);
  };

  const selectedProblems = problems.filter(problem => problem.nodeId === selected.id);
  const generalProblems = problems.filter(problem => problem.nodeId === null);
  const passScore = content.settings?.passScore ?? 0;
  const canAddScene = content.nodes.length < MAX_BRANCHING_NODES;
  const story = isStoryExperience(content);
  const photoWarning = story ? storyPhotoWarning(content) : null;

  const renderDestination = (choice: BranchingChoice) => (
    <div className="flex flex-col gap-1">
      <span className={labelClass}>Leads to</span>
      <Combobox
        aria-label="Leads to"
        placeholder="Choose a scene…"
        value={choice.nextNodeId}
        onValueChange={value => setDestination(choice.id, value)}
        options={[
          ...content.nodes
            .filter(node => node.id !== selected.id)
            .map(node => ({
              value: node.id,
              label: `${sceneLabel(node)}${isEnding(node) ? " (ending)" : ""}`,
            })),
          ...(canAddScene ? [{ value: NEW_SCENE, label: "+ New scene" }] : []),
        ]}
      />
    </div>
  );

  return (
    <ItemEditorFrame
      sectionIndex={sectionIndex}
      itemIndex={itemIndex}
      type={TrackItemType.BRANCHING_SCENARIO}
      onDelete={onDelete}
    >
      {/* ---- Completion gate ---- */}
      <div className="rounded-md border border-border-light bg-secondary-50 px-4 py-3 flex flex-wrap items-end gap-5">
        <div className="flex flex-col gap-0.5 mr-auto">
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-typography-900">
            Completion gate
            <HelpTip label="Each ending has a score. The learner completes this component by reaching an ending that scores at least the pass mark; otherwise they can try again. Set the pass mark to 0 to complete on any ending." />
          </span>
          <span className={subClass}>
            {passScore > 0
              ? `Learners must reach an ending scoring ${passScore} or more.`
              : "No pass mark — any ending completes it."}
          </span>
        </div>
        <Field label="Pass mark (0–100)">
          <Input
            type="number"
            min={0}
            max={100}
            value={content.settings?.passScore ?? 0}
            onChange={event => setSettings({ passScore: Number(event.target.value) })}
            onWheel={event => event.currentTarget.blur()}
          />
        </Field>
        <Field label="Attempts (blank = unlimited)">
          <Input
            type="number"
            min={1}
            value={content.settings?.maxAttempts ?? ""}
            onChange={event =>
              setSettings({
                maxAttempts: event.target.value === "" ? null : Number(event.target.value),
              })
            }
            onWheel={event => event.currentTarget.blur()}
          />
        </Field>
        <Button
          variant={ButtonVariant.SECONDARY}
          className="!h-9 w-fit text-sm"
          onClick={() => setShowPreview(true)}
        >
          Preview
        </Button>
      </div>

      {/* ---- Experience ---- */}
      <div className="rounded-md border border-border-light bg-secondary-50 px-4 py-3 flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-typography-900">
            Experience
            <HelpTip label="How learners see this scenario. Classic shows text first in a card. Story makes each scene's photo fill the screen, with the text and buttons beside it. Switching doesn't change the story." />
          </span>
          <span className={subClass}>
            How learners see this scenario. You can switch at any time; the story itself
            doesn&apos;t change.
          </span>
        </div>
        <RadioGroup
          label="Experience"
          display="cards"
          value={content.experience ?? BranchingExperience.CLASSIC}
          onValueChange={value => setExperience(value as BranchingExperience)}
          options={EXPERIENCE_OPTIONS.map(option => ({
            value: option.value,
            label: (
              <span className="flex items-start gap-3">
                <ExperienceThumbnail experience={option.value} />
                <span>{option.label}</span>
              </span>
            ),
            description: option.description,
          }))}
        />
        {photoWarning && (
          <p
            role="status"
            className="rounded-md border border-warning-200 bg-warning-50 px-3 py-2 text-xs text-warning-800"
          >
            {photoWarning}
          </p>
        )}
      </div>

      {imageStudioEnabled && (
        <Suspense fallback={null}>
          <BranchingImageTools
            content={content}
            trackId={course.trackId}
            itemId={itemId}
            courseStyleId={course.courseStyleId}
            courseTitle={course.courseTitle}
            onCastChange={cast => {
              const next: BranchingScenarioContent = { ...content };
              if (cast.length > 0) next.imageCast = cast;
              else delete next.imageCast;
              setValue(base, next, { shouldDirty: true });
            }}
            onApplyImage={(nodeId, image) => updateNode(nodeId, { image })}
          />
        </Suspense>
      )}

      <TextArea
        id={`${base}.intro`}
        labelText="Introduction (optional) — shown above the first scene"
        value={content.intro ?? ""}
        onChange={event => patch({ intro: event.target.value })}
        rows={2}
        placeholder="e.g. A caller has just told you she hasn't slept in days."
        className="w-full"
      />

      {generalProblems.length > 0 && (
        <ul className="rounded-md bg-red-50 px-3 py-2 text-xs text-destructive-500 list-disc pl-6">
          {generalProblems.map(problem => (
            <li key={problem.message}>{problem.message}</li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* ---- Flow chart ---- */}
        <div className="flex flex-col gap-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1">
              <p className={headingClass}>Scenes</p>
              <HelpTip label="Click a scene to edit it. Press + on a scene to add a choice and the scene it leads to. Drag from a scene's right-hand dot onto another scene to make a choice lead there, so branches can join up again. Click an arrow and press Delete to remove that choice." />
            </span>
            <span className={subClass}>
              {content.nodes.length} of {MAX_BRANCHING_NODES} scenes
            </span>
          </div>
          <BranchingFlowCanvas
            content={content}
            selectedNodeId={selected.id}
            selectedEdgeId={selectedEdgeId}
            problemNodeIds={problemNodeIds}
            unreachableIds={unreachableIds}
            sceneLabel={nodeId => sceneLabel(content.nodes.find(node => node.id === nodeId)!)}
            onSelectNode={nodeId => {
              setSelectedId(nodeId);
              setSelectedEdgeId(null);
            }}
            onSelectEdge={setSelectedEdgeId}
            onAddStep={handleAddStep}
            onConnect={handleConnect}
            onDeleteEdge={handleDeleteEdge}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={ButtonVariant.SECONDARY}
              className="!h-9 w-fit text-sm"
              onClick={addScene}
              disabled={!canAddScene}
            >
              Add scene
            </Button>
            {selectedEdgeId && (
              <DsButton
                variant="danger"
                size="sm"
                icon={<Trash className="w-3.5 h-3.5" />}
                onClick={() => {
                  const [nodeId, choiceId] = selectedEdgeId.split("|");
                  handleDeleteEdge(nodeId, choiceId);
                }}
              >
                Remove selected choice
              </DsButton>
            )}
            <div className="ml-auto">
              <DsButton
                variant="link"
                size="sm"
                aria-expanded={showList}
                onClick={() => setShowList(open => !open)}
              >
                {showList ? "Hide list view" : "List view"}
              </DsButton>
            </div>
          </div>

          {/* ---- Scene list: the keyboard / screen-reader alternative to the chart ---- */}
          {showList && (
            <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
              {content.nodes.map(node => {
                const isStart = node.id === content.startNodeId;
                const nodeEnding = isEnding(node);
                return (
                  <div
                    key={node.id}
                    className={`rounded-ds-control border ${
                      node.id === selected.id
                        ? "border-ds-accent bg-ds-accent-soft"
                        : "border-ds-line"
                    }`}
                  >
                    <RowButton
                      onClick={() => setSelectedId(node.id)}
                      aria-current={node.id === selected.id}
                    >
                      <span className="block min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium text-ds-ink">
                            {sceneLabel(node)}
                          </span>
                          {problemNodeIds.has(node.id) && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-destructive-500"
                              role="img"
                              aria-label="Needs attention"
                            />
                          )}
                        </span>
                        <span className="block text-xs text-ds-muted">
                          {isStart ? "Start · " : ""}
                          {nodeEnding
                            ? `Ending · ${
                                node.outcome
                                  ? OUTCOME_OPTIONS.find(o => o.value === node.outcome)?.label
                                  : "No outcome"
                              } · ${endingScore(node)}`
                            : node.choices?.length === 1
                              ? "Scene · 1 button"
                              : `Scene · ${node.choices?.length ?? 0} choices`}
                        </span>
                      </span>
                    </RowButton>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ---- Selected scene ---- */}
        <div className="flex flex-col gap-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className={headingClass}>{sceneLabel(selected)}</p>
            <div className="flex items-center gap-3">
              {selected.id !== content.startNodeId && (
                <DsButton
                  variant="link"
                  size="sm"
                  onClick={() => patch({ startNodeId: selected.id })}
                >
                  Make this the first scene
                </DsButton>
              )}
              {selected.id !== content.startNodeId && (
                <DsButton
                  variant="danger"
                  size="sm"
                  icon={<Trash className="w-3.5 h-3.5" />}
                  onClick={() => removeScene(selected.id)}
                >
                  Delete scene
                </DsButton>
              )}
            </div>
          </div>

          {selectedProblems.length > 0 && (
            <ul className="rounded-md bg-red-50 px-3 py-2 text-xs text-destructive-500 list-disc pl-6">
              {selectedProblems.map(problem => (
                <li key={problem.message}>{problem.message}</li>
              ))}
            </ul>
          )}

          <Field label="Title (optional)">
            <Input
              type="text"
              maxLength={MAX_BRANCHING_TITLE}
              value={selected.title ?? ""}
              onChange={event => updateNode(selected.id, { title: event.target.value })}
              placeholder="e.g. The caller goes quiet"
            />
          </Field>

          <div className="flex flex-col gap-1">
            <TextArea
              id={`${base}.${selected.id}.text`}
              labelText="What the learner sees and hears"
              value={selected.text}
              onChange={event => updateNode(selected.id, { text: event.target.value })}
              rows={5}
              placeholder="Describe the moment. Write what the caller says, in their words."
              className="w-full"
            />
            <span
              className={
                selected.text.length > MAX_BRANCHING_NODE_TEXT
                  ? "text-xs text-destructive-500"
                  : subClass
              }
            >
              {selected.text.length} of {MAX_BRANCHING_NODE_TEXT}
            </span>
          </div>

          <SceneImageField
            node={selected}
            onChange={image => updateNode(selected.id, { image })}
            slotKey={sceneSlotKey(course.trackId, itemId, selected.id)}
            referenceOptions={sceneReferenceOptions(content, selected.id)}
            castOptions={(content.imageCast ?? []).map(member => ({
              characterId: member.characterId,
              name: member.name,
            }))}
          />

          {/* ---- Decision or ending ---- */}
          <div className="border-t border-border-light pt-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className={labelClass}>This scene</span>
                <HelpTip label="Choose: the learner picks one of 2 to 6 choices. One button: the learner taps a single button to carry on, to move the story along. Ending: the run finishes here with a score. Switching to one button keeps the first choice and removes the others." />
              </span>
              {SCENE_MODE_OPTIONS.map(option => (
                <DsButton
                  key={option.value}
                  size="sm"
                  variant={mode === option.value ? "primary" : "secondary"}
                  aria-pressed={mode === option.value}
                  onClick={() => changeMode(option.value)}
                >
                  {option.label}
                </DsButton>
              ))}
            </div>

            {ending ? (
              <>
                <div className="flex flex-col gap-1">
                  <span className="inline-flex items-center gap-1">
                    <span className={labelClass}>Outcome</span>
                    <HelpTip label="How the conversation turned out. It sets the badge the learner sees and prefills the score (Positive 100, Mixed 50, Negative 0). You can change the score." />
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {OUTCOME_OPTIONS.map(option => (
                      <DsButton
                        key={option.value}
                        size="sm"
                        variant={selected.outcome === option.value ? "primary" : "secondary"}
                        aria-pressed={selected.outcome === option.value}
                        onClick={() => setOutcome(option.value)}
                      >
                        {option.label}
                      </DsButton>
                    ))}
                  </div>
                </div>

                <Field label="Score (0–100)">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={endingScore(selected)}
                    onChange={event =>
                      updateNode(selected.id, { score: Number(event.target.value) })
                    }
                    onWheel={event => event.currentTarget.blur()}
                  />
                </Field>

                <div className="flex flex-col gap-1">
                  <TextArea
                    id={`${base}.${selected.id}.takeaway`}
                    labelText="Takeaway (optional) — why it went this way"
                    value={selected.takeaway ?? ""}
                    onChange={event => updateNode(selected.id, { takeaway: event.target.value })}
                    rows={3}
                    placeholder="Reflecting her feeling back gave her room to keep talking."
                    className="w-full"
                  />
                  <span
                    className={
                      (selected.takeaway ?? "").length > MAX_BRANCHING_TAKEAWAY
                        ? "text-xs text-destructive-500"
                        : subClass
                    }
                  >
                    {(selected.takeaway ?? "").length} of {MAX_BRANCHING_TAKEAWAY}
                  </span>
                </div>
              </>
            ) : mode === "oneButton" ? (
              (selected.choices ?? []).slice(0, 1).map(choice => (
                <div key={choice.id} className="flex flex-col gap-3">
                  <Field
                    label="Button text"
                    hint="Short and in the learner's voice, e.g. “Keep listening”."
                  >
                    <Input
                      type="text"
                      maxLength={MAX_BRANCHING_CHOICE_TEXT}
                      value={choice.text}
                      onChange={event => setChoice(choice.id, { text: event.target.value })}
                      placeholder="Continue"
                    />
                  </Field>
                  {renderDestination(choice)}
                </div>
              ))
            ) : (
              <div className="flex flex-col gap-3">
                <p className={subClass}>
                  {MIN_BRANCHING_DECISION_CHOICES} to {MAX_BRANCHING_CHOICES} choices. Each leads to
                  another scene, or back to an earlier one. For a single button, switch to
                  &ldquo;Continues with one button&rdquo;.
                </p>
                {(selected.choices ?? []).map((choice, choiceIndex) => (
                  <div
                    key={choice.id}
                    className="rounded-md border border-border-light p-3 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className={labelClass}>Choice {choiceIndex + 1}</span>
                      {(selected.choices?.length ?? 0) > MIN_BRANCHING_DECISION_CHOICES && (
                        <DsButton
                          variant="ghost"
                          size="sm"
                          iconOnly
                          icon={<Trash className="w-3.5 h-3.5" />}
                          onClick={() => removeChoice(choice.id)}
                          aria-label={`Remove choice ${choiceIndex + 1}`}
                        />
                      )}
                    </div>
                    <Input
                      type="text"
                      aria-label={`Choice ${choiceIndex + 1} text`}
                      maxLength={MAX_BRANCHING_CHOICE_TEXT}
                      value={choice.text}
                      onChange={event => setChoice(choice.id, { text: event.target.value })}
                      placeholder="What the learner says or does"
                    />
                    {renderDestination(choice)}
                  </div>
                ))}
                {(selected.choices?.length ?? 0) < MAX_BRANCHING_CHOICES && (
                  <Button
                    variant={ButtonVariant.SECONDARY}
                    className="!h-9 w-fit text-sm"
                    onClick={addChoice}
                  >
                    Add choice
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {showPreview && (
        <BranchingPreviewModal content={content} onClose={() => setShowPreview(false)} />
      )}
    </ItemEditorFrame>
  );
};

const EXPERIENCE_OPTIONS: { value: BranchingExperience; label: string; description: string }[] = [
  {
    value: BranchingExperience.CLASSIC,
    label: "Classic",
    description: "Text first, in a card. Images are optional and small.",
  },
  {
    value: BranchingExperience.STORY,
    label: "Story",
    description: "Cinematic. Each scene's photo fills the screen, with text and buttons beside it.",
  },
];

/** A tiny wireframe of each layout, drawn with divs so there are no image assets to keep in sync. */
const ExperienceThumbnail: FC<{ experience: BranchingExperience }> = ({ experience }) => (
  <span
    aria-hidden="true"
    className="flex h-14 w-20 shrink-0 gap-1 rounded-sm border border-border-light bg-white p-1.5"
  >
    {experience === BranchingExperience.STORY ? (
      <>
        <span className="h-full w-3/5 rounded-sm bg-primary-200" />
        <span className="flex flex-1 flex-col justify-center gap-1">
          <span className="h-1 w-full rounded-full bg-typography-300" />
          <span className="h-1 w-2/3 rounded-full bg-typography-300" />
          <span className="mt-0.5 h-1.5 w-full rounded-full bg-primary-500" />
        </span>
      </>
    ) : (
      <span className="flex w-full flex-col gap-1">
        <span className="h-1 w-4/5 rounded-full bg-typography-300" />
        <span className="h-1 w-1/2 rounded-full bg-typography-300" />
        <span className="mt-0.5 h-2.5 w-full rounded-sm border border-typography-300" />
        <span className="h-2.5 w-full rounded-sm border border-typography-300" />
      </span>
    )}
  </span>
);

interface SceneImageFieldProps {
  node: BranchingNode;
  onChange: (image: BranchingNode["image"]) => void;
  slotKey: string;
  /** Parent scenes (`previous`) and the scenario's other scenes (`setting`). */
  referenceOptions: ImageReferenceOptions;
  /** The scenario's cast, ticked per generation. */
  castOptions: ImageCastOption[];
}

/** One optional picture per scene, uploaded through the same track-media flow as quiz question images. */
const SceneImageField: FC<SceneImageFieldProps> = ({
  node,
  onChange,
  slotKey,
  referenceOptions,
  castOptions,
}) => {
  const { upload, isUploading } = useTrackMediaUpload();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const image = node.image;

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;
    if (!QUESTION_IMAGE_CONTENT_TYPES.includes(file.type)) {
      toast.error("Choose a JPG, PNG, WebP or GIF image.");
      return;
    }
    if (file.size > MAX_QUESTION_IMAGE_BYTES) {
      toast.error(
        `That file is ${Math.round(file.size / 1024 / 1024)} MB. Images must be under ${Math.round(MAX_QUESTION_IMAGE_BYTES / 1024 / 1024)} MB.`,
      );
      return;
    }
    const url = await upload(file, "question_image");
    if (!url) return;
    // Replacing a picture keeps its description, so a better photo does not silently drop the alt text.
    onChange({ url, ...(image?.alt ? { alt: image.alt } : {}) });
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="inline-flex items-center gap-1">
        <span className={labelClass}>Image (optional)</span>
        <HelpTip label="A picture shown with the scene — a face, a room, a screen. JPG, PNG, WebP or GIF up to 5 MB. Keep it small: the learner has to load it before they can read on." />
      </span>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
        data-testid="branching-image-file-input"
      />
      <ImageSourceField
        slotKind="scene"
        slotKey={slotKey}
        context={sceneContext(node)}
        referenceOptions={referenceOptions}
        castOptions={castOptions}
        onAccept={generated =>
          // A generated picture comes with its own description; it replaces the old one.
          onChange({
            url: generated.url,
            ...(generated.altText || image?.alt ? { alt: generated.altText || image?.alt } : {}),
          })
        }
      >
        {image ? (
          <div className="flex flex-col gap-2 border border-border-light rounded-md p-3">
            <img
              src={image.url}
              alt={image.alt || "Scene image preview"}
              className="max-h-[200px] w-auto self-start rounded-md object-contain"
            />
            <Field label="Describe the image (for screen readers)">
              <Input
                type="text"
                maxLength={MAX_QUESTION_MEDIA_ALT_LENGTH}
                value={image.alt ?? ""}
                onChange={event => onChange({ ...image, alt: event.target.value })}
                placeholder="e.g. A woman sitting alone at a kitchen table"
              />
            </Field>
            <div className="flex items-center gap-2">
              <Button
                variant={ButtonVariant.SECONDARY}
                className="!h-8 w-fit text-xs"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
              >
                {isUploading ? "Uploading…" : "Replace"}
              </Button>
              <DsButton
                variant="danger"
                size="sm"
                icon={<Trash className="w-3.5 h-3.5" />}
                onClick={() => onChange(undefined)}
              >
                Remove
              </DsButton>
            </div>
          </div>
        ) : (
          <Button
            variant={ButtonVariant.SECONDARY}
            className="!h-9 w-fit text-sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
          >
            {isUploading ? "Uploading…" : "Upload image"}
          </Button>
        )}
      </ImageSourceField>
    </div>
  );
};

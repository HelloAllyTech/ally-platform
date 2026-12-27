import { FC } from "react";

import { Controller, useFieldArray, useFormContext, useWatch } from "react-hook-form";

import {
  Button,
  Field,
  Input,
  Select,
  Textarea,
  Tooltip,
  TooltipProvider,
} from "@ally-ui-mono/design-system";
import { Plus, Trash, TooltipIcon } from "@assets";
import {
  MAX_BUCKET_SORT_BUCKETS,
  MAX_BUCKET_SORT_DESCRIPTION,
  MAX_BUCKET_SORT_EXPLANATION,
  MAX_BUCKET_SORT_ITEM_TEXT,
  MAX_BUCKET_SORT_ITEMS,
  MAX_BUCKET_SORT_LABEL,
  MIN_BUCKET_SORT_BUCKETS,
  MIN_BUCKET_SORT_ITEMS,
} from "@constants";
import { TrackFormValues, TrackItemType } from "@types";

import { ItemEditorFrame } from "./ItemEditorFrame";

interface BucketSortItemEditorProps {
  sectionIndex: number;
  itemIndex: number;
  onDelete: () => void;
}

const newId = () => crypto.randomUUID();
const UNASSIGNED = "__unassigned__";

export const BucketSortItemEditor: FC<BucketSortItemEditorProps> = ({
  sectionIndex,
  itemIndex,
  onDelete,
}) => {
  const { control, getValues, setValue } = useFormContext<TrackFormValues>();
  const base = `sections.${sectionIndex}.items.${itemIndex}.bucketSort` as const;

  const buckets = useFieldArray({ control, name: `${base}.buckets`, keyName: "fieldId" });
  const items = useFieldArray({ control, name: `${base}.items`, keyName: "fieldId" });
  const watchedBuckets = useWatch({ control, name: `${base}.buckets` }) || [];
  const passScore = useWatch({ control, name: `${base}.settings.passScore` }) ?? 0;
  const maxAttempts = useWatch({ control, name: `${base}.settings.maxAttempts` }) ?? null;

  const removeBucket = (index: number) => {
    const removedId = getValues(`${base}.buckets.${index}.id`);
    buckets.remove(index);
    // An item left pointing at a deleted bucket would silently have no home.
    (getValues(`${base}.items`) ?? []).forEach((item, itemPos) => {
      if (item.bucketId === removedId) {
        setValue(`${base}.items.${itemPos}.bucketId`, "", { shouldDirty: true });
      }
    });
  };

  return (
    <ItemEditorFrame
      sectionIndex={sectionIndex}
      itemIndex={itemIndex}
      type={TrackItemType.BUCKET_SORT}
      onDelete={onDelete}
    >
      <div className="flex flex-col gap-6">
        {/* OPP-0915: an optional pass mark, so a learner can't try once and move past it. */}
        <div className="rounded-md border border-border-light bg-secondary-50 px-4 py-3 flex flex-wrap items-end gap-5">
          <div className="flex flex-col gap-0.5 mr-auto">
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-typography-900">
              Completion gate
              <TooltipProvider>
                <Tooltip label="The score is the share of items the learner puts in the right bucket on their first try in a round. With a pass mark, only a round that reaches it completes this component; otherwise they sort again. If they use every attempt without passing, a new set opens 24 hours later. Set the pass mark to 0 to complete after any round.">
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    icon={<TooltipIcon />}
                    aria-label="About the completion gate"
                  />
                </Tooltip>
              </TooltipProvider>
            </span>
            <span className="text-xs text-typography-600">
              {passScore > 0
                ? `Learners must get ${passScore}% right on their first try to continue${
                    maxAttempts
                      ? `, in up to ${maxAttempts} ${maxAttempts === 1 ? "try" : "tries"}`
                      : ""
                  }.`
                : "No pass mark — finishing one round completes it."}
            </span>
          </div>
          <Controller
            control={control}
            name={`${base}.settings.passScore`}
            render={({ field }) => (
              <Field label="Pass mark (0–100)">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={field.value ?? 0}
                  onChange={event =>
                    field.onChange(event.target.value === "" ? 0 : Number(event.target.value))
                  }
                  onWheel={event => event.currentTarget.blur()}
                />
              </Field>
            )}
          />
          <Controller
            control={control}
            name={`${base}.settings.maxAttempts`}
            render={({ field }) => (
              <Field label="Attempts (blank = unlimited)">
                <Input
                  type="number"
                  min={1}
                  value={field.value ?? ""}
                  onChange={event =>
                    field.onChange(event.target.value === "" ? null : Number(event.target.value))
                  }
                  onWheel={event => event.currentTarget.blur()}
                />
              </Field>
            )}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-typography-800">Intro (optional)</label>
          <Controller
            control={control}
            name={`${base}.intro`}
            render={({ field }) => (
              <Textarea
                {...field}
                value={field.value ?? ""}
                rows={2}
                placeholder="e.g. Before we start, sort these into the group you think they belong in."
              />
            )}
          />
        </div>

        <section className="flex flex-col gap-3">
          <label className="text-sm font-medium text-typography-800">
            Buckets ({buckets.fields.length}/{MAX_BUCKET_SORT_BUCKETS})
          </label>
          {buckets.fields.map((field, index) => (
            <div
              key={field.fieldId}
              className="border border-border-light rounded-md p-3 flex flex-col gap-2"
            >
              <div className="flex items-center gap-2">
                <Controller
                  control={control}
                  name={`${base}.buckets.${index}.label`}
                  render={({ field: f }) => (
                    <div className="flex-1">
                      <Input
                        {...f}
                        value={f.value ?? ""}
                        maxLength={MAX_BUCKET_SORT_LABEL}
                        placeholder={`Bucket ${index + 1} name`}
                        aria-label={`Bucket ${index + 1} name`}
                      />
                    </div>
                  )}
                />
                {buckets.fields.length > MIN_BUCKET_SORT_BUCKETS && (
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    icon={<Trash className="w-4 h-4" />}
                    onClick={() => removeBucket(index)}
                    aria-label={`Remove bucket ${index + 1}`}
                  />
                )}
              </div>
              <Controller
                control={control}
                name={`${base}.buckets.${index}.description`}
                render={({ field: f }) => (
                  <Input
                    {...f}
                    value={f.value ?? ""}
                    maxLength={MAX_BUCKET_SORT_DESCRIPTION}
                    placeholder="Hint shown under the name (optional)"
                    aria-label={`Bucket ${index + 1} hint`}
                  />
                )}
              />
            </div>
          ))}
          <div className="w-fit">
            <Button
              variant="link"
              size="sm"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => buckets.append({ id: newId(), label: "", description: "" })}
              disabled={buckets.fields.length >= MAX_BUCKET_SORT_BUCKETS}
            >
              Add bucket
            </Button>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium text-typography-800">
              Items to sort ({items.fields.length}/{MAX_BUCKET_SORT_ITEMS})
            </label>
            <TooltipProvider>
              <Tooltip label="The learner sees each item's verdict right after placing it, plus the correct bucket and your explanation. Write the explanation for the wrong guess you expect, not just the right answer.">
                <Button
                  variant="ghost"
                  size="sm"
                  iconOnly
                  icon={<TooltipIcon />}
                  aria-label="About items to sort"
                />
              </Tooltip>
            </TooltipProvider>
          </div>
          {items.fields.map((field, index) => (
            <div
              key={field.fieldId}
              className="border border-border-light rounded-md p-3 flex flex-col gap-2"
            >
              <div className="flex items-center gap-2">
                <Controller
                  control={control}
                  name={`${base}.items.${index}.text`}
                  render={({ field: f }) => (
                    <div className="flex-1">
                      <Input
                        {...f}
                        value={f.value ?? ""}
                        maxLength={MAX_BUCKET_SORT_ITEM_TEXT}
                        placeholder={`Item ${index + 1}`}
                        aria-label={`Item ${index + 1} text`}
                      />
                    </div>
                  )}
                />
                {items.fields.length > MIN_BUCKET_SORT_ITEMS && (
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    icon={<Trash className="w-4 h-4" />}
                    onClick={() => items.remove(index)}
                    aria-label={`Remove item ${index + 1}`}
                  />
                )}
              </div>
              <Controller
                control={control}
                name={`${base}.items.${index}.bucketId`}
                render={({ field: f }) => (
                  <Select
                    value={f.value ? f.value : ""}
                    onValueChange={value => f.onChange(value === UNASSIGNED ? "" : value)}
                    aria-label={`Item ${index + 1} belongs in`}
                    placeholder="Belongs in…"
                    options={[
                      { value: UNASSIGNED, label: "Belongs in…" },
                      ...watchedBuckets.map((bucket, bucketIndex) => ({
                        value: bucket.id,
                        label: bucket.label.trim() || `Bucket ${bucketIndex + 1}`,
                      })),
                    ]}
                  />
                )}
              />
              <Controller
                control={control}
                name={`${base}.items.${index}.explanation`}
                render={({ field: f }) => (
                  <Textarea
                    {...f}
                    value={f.value ?? ""}
                    rows={2}
                    maxLength={MAX_BUCKET_SORT_EXPLANATION}
                    placeholder="Why it belongs there (shown as feedback)"
                    aria-label={`Item ${index + 1} explanation`}
                  />
                )}
              />
            </div>
          ))}
          <div className="w-fit">
            <Button
              variant="link"
              size="sm"
              icon={<Plus className="w-4 h-4" />}
              onClick={() =>
                items.append({
                  id: newId(),
                  text: "",
                  bucketId: watchedBuckets[0]?.id ?? "",
                  explanation: "",
                })
              }
              disabled={items.fields.length >= MAX_BUCKET_SORT_ITEMS}
            >
              Add item
            </Button>
          </div>
        </section>
      </div>
    </ItemEditorFrame>
  );
};

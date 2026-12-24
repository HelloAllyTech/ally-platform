import { FC } from "react";

import { Controller, useFieldArray, useFormContext, useWatch } from "react-hook-form";

import { Button, Input, Select, Textarea } from "@ally-ui-mono/design-system";
import { Plus, Trash, TooltipIcon } from "@assets";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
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
            <Tooltip
              label="The learner sees each item's verdict right after placing it, plus the correct bucket and your explanation. Write the explanation for the wrong guess you expect, not just the right answer."
              align="top"
            >
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                icon={<TooltipIcon />}
                aria-label="About items to sort"
              />
            </Tooltip>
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

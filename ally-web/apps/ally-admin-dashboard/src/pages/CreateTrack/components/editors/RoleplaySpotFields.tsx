import { FC, useMemo, useState } from "react";

import { Controller, useFormContext, useWatch } from "react-hook-form";

import { useGetSessionEventsQuery } from "@api";
import { TooltipIcon } from "@assets";
import { CustomDropdownField, ToggleSwitch } from "@components";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
import { TrackFormValues } from "@types";

import { findEarlierRoleplaySpot } from "../../trackFormUtils";

const inputClass =
  "w-full border border-border-light rounded-md px-3 py-2 text-sm outline-none focus:border-primary-400";

const EVENT_SEARCH_LIMIT = 100;

const Hint: FC<{ label: string }> = ({ label }) => (
  <Tooltip label={label} align="top">
    <button type="button" className="cursor-pointer inline-flex items-center">
      <TooltipIcon />
    </button>
  </Tooltip>
);

interface RoleplaySpotFieldsProps {
  sectionIndex: number;
  itemIndex: number;
}

/**
 * IDEA-0845: settings for a roleplay placed more than once in a course. Shown
 * only when the same roleplay already appears earlier in the course.
 */
export const RoleplaySpotFields: FC<RoleplaySpotFieldsProps> = ({ sectionIndex, itemIndex }) => {
  const { control, setValue } = useFormContext<TrackFormValues>();
  const base = `sections.${sectionIndex}.items.${itemIndex}` as const;
  const sections = useWatch({ control, name: "sections" });
  const earlier = useMemo(
    () => findEarlierRoleplaySpot(sections ?? [], sectionIndex, itemIndex),
    [sections, sectionIndex, itemIndex],
  );
  const endEventId = useWatch({ control, name: `${base}.roleplaySpot.endEventId` });
  const endEventName = useWatch({ control, name: `${base}.roleplaySpot.endEventName` });

  const [search, setSearch] = useState("");
  const { data: events } = useGetSessionEventsQuery(
    { offset: 0, limit: EVENT_SEARCH_LIMIT, searchName: search },
    { skip: !earlier },
  );
  const eventOptions = useMemo(
    () => [
      { value: "", label: "No session break" },
      ...(events?.data ?? []).map(e => ({ value: e.id || "", label: e.name || "" })),
    ],
    [events?.data],
  );

  if (!earlier) return null;

  return (
    <section
      className="flex flex-col gap-4 rounded-md border border-border-light bg-neutral-50 p-4"
      data-testid="roleplay-spot-fields"
    >
      <div className="flex flex-col gap-1">
        <h4 className="text-sm font-medium text-typography-900">Same client as an earlier spot</h4>
        <p className="text-xs text-typography-600">
          This roleplay is also placed earlier in the course, at &ldquo;
          {earlier.title || "Untitled"}
          &rdquo;. These settings apply to this spot only.
        </p>
      </div>

      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1 text-sm text-typography-800">
          Continue from the earlier session
          <Hint label="The client remembers the learner's last session at the earlier spot, and this session starts in the state that one ended in. If the learner hasn't played the earlier spot yet, this session starts fresh." />
        </span>
        <Controller
          control={control}
          name={`${base}.roleplaySpot.continuesEarlier`}
          render={({ field }) => (
            <ToggleSwitch
              enabled={field.value ?? false}
              onChange={(value: boolean) => field.onChange(value)}
            />
          )}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label className="inline-flex items-center gap-1 text-sm font-medium text-typography-800">
          Opening line for this spot (optional)
          <Hint label="What the client says first at this spot, instead of the roleplay's own opening lines. Empty uses the roleplay's opening lines." />
        </label>
        <Controller
          control={control}
          name={`${base}.roleplaySpot.openingLine`}
          render={({ field }) => (
            <textarea
              {...field}
              value={field.value ?? ""}
              rows={2}
              maxLength={500}
              placeholder="e.g. Hi again. I thought about what you said last week…"
              className={inputClass}
            />
          )}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label className="inline-flex items-center gap-1 text-sm font-medium text-typography-800">
          End this session when (optional)
          <Hint label="The session break: when this event is detected, the client says the closing line and the session ends, so the next spot picks up from here." />
        </label>
        <CustomDropdownField
          options={eventOptions}
          isSearchable
          handleSearchTextChange={setSearch}
          defaultOption={
            endEventId ? { value: endEventId, label: endEventName || endEventId } : undefined
          }
          placeholder="Pick an event"
          onHandleSelect={option => {
            setValue(`${base}.roleplaySpot.endEventId`, option.value, { shouldDirty: true });
            setValue(`${base}.roleplaySpot.endEventName`, option.value ? option.label : "", {
              shouldDirty: true,
            });
          }}
        />
      </div>

      {endEventId && (
        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-typography-800">Closing line (optional)</label>
          <Controller
            control={control}
            name={`${base}.roleplaySpot.endMessage`}
            render={({ field }) => (
              <textarea
                {...field}
                value={field.value ?? ""}
                rows={2}
                maxLength={500}
                placeholder="e.g. Let's pick this up next week."
                className={inputClass}
              />
            )}
          />
        </div>
      )}
    </section>
  );
};

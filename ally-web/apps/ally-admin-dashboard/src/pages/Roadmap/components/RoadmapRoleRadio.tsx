import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import { useSetRoadmapRoleForMutation } from "@api";
import { Toggle as CarbonToggle } from "@components/design-system-v2/adapters/Controls";
import { FeatureToggleKey, en } from "@constants";
import type { RoadmapRoleEntry } from "@types";

/**
 * The three toggles access writes together. While the switch shows, the Users screen hides them from
 * its toggle list, so access is always all three or none.
 */
export const ROADMAP_ROLE_TOGGLE_KEYS: string[] = [
  FeatureToggleKey.PRODUCT_ROADMAP,
  FeatureToggleKey.BUILDER,
  FeatureToggleKey.PRODUCT_ROADMAP_MANAGE,
];

interface RoadmapRoleRadioProps {
  entry: RoadmapRoleEntry;
  /** You can't change your own access (the server answers 400), so the last person keeps it. */
  isSelf: boolean;
}

/**
 * Users screen → one "Roadmap access" switch (2026-12-02: one role). On grants full access — PUT
 * `/v1/roadmap/roles/:userId` with `owner`, which writes product_roadmap, builder and
 * product_roadmap_manage together and busts that person's permission cache, so it applies at once.
 * Off writes `none`. Optimistic, with rollback. (The name stays for its callers.)
 */
export const RoadmapRoleRadio: React.FC<RoadmapRoleRadioProps> = ({ entry, isSelf }) => {
  const copy = en.roadmapV2Tools.roles;
  const [setRole, { isLoading }] = useSetRoadmapRoleForMutation();
  const [on, setOn] = useState(entry.setting !== "none");
  useEffect(() => setOn(entry.setting !== "none"), [entry.setting]);

  const change = async (next: boolean) => {
    if (next === on || isSelf) return;
    setOn(next);
    try {
      await setRole({ userId: entry.userId, role: next ? "owner" : "none" }).unwrap();
      toast.success(next ? copy.grantedTo(entry.name) : copy.removedFrom(entry.name));
    } catch (error) {
      setOn(!next);
      const message = (error as { data?: { message?: unknown } })?.data?.message;
      toast.error(typeof message === "string" && message ? message : copy.failed);
    }
  };

  return (
    <section className="flex flex-col gap-1" data-testid="admin-roadmap-role">
      <h3 className="mb-2 font-secondary text-base text-typography-900">{copy.title}</h3>
      <p className="m-0 mb-2 text-sm text-typography-600">{copy.help}</p>
      <CarbonToggle
        id={`roadmap-access-${entry.userId}`}
        size="sm"
        labelText={copy.switchLabel}
        hideLabel
        labelA={copy.off}
        labelB={copy.on}
        toggled={on}
        disabled={isSelf || isLoading}
        onToggle={(next: boolean) => void change(next)}
      />
      {entry.restricted && (
        <p className="m-0 mt-1 text-sm text-typography-800">{copy.restricted}</p>
      )}
      {isSelf && <p className="m-0 mt-1 text-sm text-typography-600">{copy.yourself}</p>}
    </section>
  );
};

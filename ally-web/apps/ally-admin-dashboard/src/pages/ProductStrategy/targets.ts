import type {
  StrategyTargetFocus,
  StrategyTargetOrgType,
  StrategyTargetRegion,
  StrategyTargetTrains,
} from "@types";

import { copy } from "./copy";

const t = copy.targets;

/** The summary is polled this often while a target run is active (api.md). */
export const TARGETS_POLL_MS = 30_000;

/** The server's upload limit (api.md: at most 5 MB). */
export const MAX_CSV_BYTES = 5 * 1024 * 1024;

/** Why a picked file can't be uploaded, or null when it can. Checked before the server sees it. */
export const csvFileProblem = (file: File): string | null => {
  const named = /\.csv$/i.test(file.name);
  const typed = !file.type || /csv|text\/plain|vnd\.ms-excel/i.test(file.type);
  if (!named && !typed) return t.notCsv;
  if (file.size > MAX_CSV_BYTES) return t.tooBig;
  return null;
};

/** The focus picker's values: "" means Any. */
export interface FocusForm {
  orgType: "" | StrategyTargetOrgType;
  region: "" | StrategyTargetRegion;
  trainsCounsellors: "" | StrategyTargetTrains;
}

export const focusFormOf = (focus: StrategyTargetFocus | null | undefined): FocusForm => ({
  orgType: focus?.orgType ?? "",
  region: focus?.region ?? "",
  trainsCounsellors: focus?.trainsCounsellors ?? "",
});

/** The picker as a focus: fields left on Any are left out (they match every organisation). */
export const focusOfForm = (form: FocusForm): StrategyTargetFocus => ({
  ...(form.orgType ? { orgType: form.orgType } : {}),
  ...(form.region ? { region: form.region } : {}),
  ...(form.trainsCounsellors ? { trainsCounsellors: form.trainsCounsellors } : {}),
});

export const sameFocus = (
  a: StrategyTargetFocus | null | undefined,
  b: StrategyTargetFocus | null | undefined,
): boolean => {
  if (!a || !b) return !a && !b;
  return (
    (a.orgType ?? "") === (b.orgType ?? "") &&
    (a.region ?? "") === (b.region ?? "") &&
    (a.trainsCounsellors ?? "") === (b.trainsCounsellors ?? "")
  );
};

/** "Crisis lines and helplines in South Asia that train counsellors or volunteers". */
export const focusLabel = (focus: StrategyTargetFocus | null | undefined): string => {
  if (!focus || (!focus.orgType && !focus.region && !focus.trainsCounsellors)) return t.focusAll;
  const parts: string[] = [];
  if (focus.orgType) parts.push(t.orgType[focus.orgType] ?? focus.orgType);
  if (focus.region) parts.push(t.region[focus.region] ?? focus.region);
  if (focus.trainsCounsellors) {
    parts.push(
      focus.trainsCounsellors === "yes"
        ? t.trainsYes
        : focus.trainsCounsellors === "no"
          ? t.trainsNo
          : t.trainsUnknown,
    );
  }
  return parts.join(" · ");
};

/** "51 to 100 of 312" for a 1-based page. */
export const pageRange = (
  page: number,
  pageSize: number,
  total: number,
): { from: number; to: number; pages: number } => {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  if (total <= 0) return { from: 0, to: 0, pages };
  const from = (page - 1) * pageSize + 1;
  return { from, to: Math.min(total, page * pageSize), pages };
};

import type {
  HandbookFileType,
  HandbookOverview,
  HandbookSource,
  HandbookSourceStatus,
  HandbookState,
} from "@api";
import { en } from "@constants";

/**
 * Pure rules for the Handbook screen: what a document's status is called, what its failure says,
 * which file types are accepted, and which state the Overview is in. No React here, so the words
 * and the rules can be tested on their own.
 *
 * Nothing in this file touches a filename except `fileTypeOf`, which reads the extension and
 * returns only `pdf`, `epub` or null. The name itself never leaves the caller.
 */

/** The book this screen manages. The server addresses a handbook by slug; `ai` is the first. */
export const HANDBOOK_SLUG = "ai";

/** The server's own limit is read from each presign answer; this is what we expect before one. */
export const DEFAULT_MAX_FILE_BYTES = 50 * 1024 * 1024;

/** Part 1 is read by `reading` while any document is on its way in or being read. */
export const isInFlight = (status: HandbookSourceStatus): boolean =>
  status === "uploading" || status === "queued" || status === "reading";

/** The words a person sees for a status (PLAN §11): Waiting · Reading · Ready · Couldn't read. */
export type StatusWord = "waiting" | "reading" | "ready" | "failed" | "duplicate";

export const statusWordOf = (status: HandbookSourceStatus): StatusWord => {
  switch (status) {
    case "uploading":
    case "queued":
      return "waiting";
    case "reading":
      return "reading";
    case "ready":
      return "ready";
    case "duplicate":
      return "duplicate";
    default:
      return "failed";
  }
};

export const statusLabel = (word: StatusWord): string => en.handbook.status[word];

export const statusTip = (word: StatusWord): string => {
  const s = en.handbook.status;
  return {
    waiting: s.waitingTip,
    reading: s.readingTip,
    ready: s.readyTip,
    failed: s.failedTip,
    duplicate: s.duplicateTip,
  }[word];
};

const ERROR_CODES = [
  "scanned_pdf",
  "protected_file",
  "unreadable",
  "too_long",
  "no_key_points",
  "upload_incomplete",
  "processing_failed",
] as const;

/**
 * The plain-language line under a document that could not be read, or null when there is nothing
 * to say. A duplicate says which document it repeats. An unknown code still gets a calm line, never
 * the raw code.
 */
export const problemLine = (source: HandbookSource): string | null => {
  const copy = en.handbook.errors;
  if (source.status === "duplicate") {
    return source.duplicateOfLabel
      ? copy.duplicate(source.duplicateOfLabel)
      : copy.duplicateUnknown;
  }
  if (source.status !== "failed") return null;
  const code = (ERROR_CODES as readonly string[]).includes(source.errorCode ?? "")
    ? (source.errorCode as (typeof ERROR_CODES)[number])
    : null;
  return code ? copy[code] : copy.fallback;
};

/** `pdf` or `epub` from the extension, or null for anything else. Never returns the name. */
export const fileTypeOf = (fileName: string): HandbookFileType | null => {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".epub")) return "epub";
  return null;
};

/** The Overview's state, as far as this release can tell. */
export type OverviewView = HandbookState | "none_ready";

/**
 * Which state the Overview is in. The server's own `state` wins once it sends one (later parts);
 * until then it is worked out from the counts with the same rules as the contract: nothing added →
 * empty; anything on its way in → reading; ready documents none of which is in a version yet →
 * ready_first; some are → pending; every ready document is in a version → up_to_date.
 *
 * `none_ready` is this screen's own: documents exist but none could be read, which must not read as
 * "up to date".
 */
export const overviewView = (overview: HandbookOverview): OverviewView => {
  if (overview.state) return overview.state;
  if (overview.documents === 0) return "empty";
  if (overview.reading > 0) return "reading";
  if (overview.ready === 0) return "none_ready";
  if (overview.pending === 0) return "up_to_date";
  return overview.pending === overview.ready ? "ready_first" : "pending";
};

/** Documents in a state a person has to act on: the attention list on the Overview. */
export const needAttention = (overview: HandbookOverview): number => overview.failed;

export const formatAdded = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

export const formatSize = (bytes: number): string => {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

import { ACCEPT_ATTRIBUTES, DOCUMENT_UPLOAD_FORMATS } from "../../constants/file";

export type KnowledgeFileFormat = keyof typeof DOCUMENT_UPLOAD_FORMATS;

/** The documents a good bot can learn from: PDF, Word and EPUB. */
export const KNOWLEDGE_FILE_ACCEPT = [
  ACCEPT_ATTRIBUTES.PDF,
  ACCEPT_ATTRIBUTES.DOCX,
  ACCEPT_ATTRIBUTES.EPUB,
].join(",");

/** Which format a file is, by its type or extension (browsers report .epub loosely). */
export const knowledgeFormatOf = (file: File): KnowledgeFileFormat | null => {
  const name = file.name.toLowerCase();
  return (
    (Object.keys(DOCUMENT_UPLOAD_FORMATS) as KnowledgeFileFormat[]).find(
      key =>
        file.type === DOCUMENT_UPLOAD_FORMATS[key].mime ||
        DOCUMENT_UPLOAD_FORMATS[key].extensions.some(ext => name.endsWith(ext)),
    ) ?? null
  );
};

/** A website's title before it is read: its address without the scheme, www or a closing slash. */
export const websiteTitle = (address: string): string =>
  address.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");

// ---------------------------------------------------------------- RX1 F2: one upload flow

/** Where an upload failed: getting the address, sending the file, or adding the document. */
export type UploadStep = "url" | "storage" | "save";

/** An upload's failure at one step, with the reason if anyone gave one. */
export interface UploadStepFailure {
  step: UploadStep;
  reason: string | null;
}

export const isUploadFailure = (error: unknown): error is UploadStepFailure =>
  typeof error === "object" &&
  error !== null &&
  ["url", "storage", "save"].includes((error as { step?: string }).step ?? "");

/** What the server said (RTK's `data.message`), if it said. */
const serverWords = (error: unknown): string | null => {
  const message = (error as { data?: { message?: unknown } } | undefined)?.data?.message;
  if (typeof message === "string" && message.trim()) return message.trim();
  if (Array.isArray(message)) {
    const joined = message.filter(m => typeof m === "string").join(" ");
    return joined || null;
  }
  return null;
};

/** Why storage refused the file: S3's error code, or the browser blocking it before any answer. */
const storageReason = (error: unknown): string => {
  const response = (error as { response?: { status?: number; data?: unknown } }).response;
  if (!response) return "blocked by the browser";
  const code =
    typeof response.data === "string" ? /<Code>([^<]+)<\/Code>/.exec(response.data)?.[1] : null;
  return code ?? `error ${response.status ?? "unknown"}`;
};

/** Runs `work` as one step: a failure says which step, and why. */
export const uploadStep = async <T>(step: UploadStep, work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    const failure: UploadStepFailure = {
      step,
      reason: step === "storage" ? storageReason(error) : serverWords(error),
    };
    throw failure;
  }
};

/**
 * The first two steps of adding a file: an upload address from ally-be, then the file sent there.
 * Returns the stored file's address for the caller's own save step (wrap it in `uploadStep("save")`).
 */
export const uploadKnowledgeFile = async (
  file: File,
  contentType: string,
  steps: {
    createUrl: () => Promise<{ presignedUrl: string; fileUrl: string }>;
    put: (url: string, file: File, contentType: string) => Promise<unknown>;
  },
): Promise<string> => {
  const { presignedUrl, fileUrl } = await uploadStep("url", steps.createUrl);
  try {
    await uploadStep("storage", () => steps.put(presignedUrl, file, contentType));
  } catch (error) {
    // Dev only: a stack whose ally-be presigns for a host the browser can't reach fails here
    // with no request the app's own calls show. The host says which storage it tried.
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.warn("Upload refused by storage at", new URL(presignedUrl).host);
    }
    throw error;
  }
  return fileUrl;
};

// COPY: needs approval (RX1 F2).
const STEP_TEXT: Record<UploadStep, (reason: string | null) => string> = {
  url: reason =>
    reason ? `Couldn't prepare the upload: ${reason}` : "Couldn't prepare the upload.",
  storage: reason => `The file didn't reach storage (${reason ?? "no answer"}).`,
  save: reason =>
    reason
      ? `Saved the file, but couldn't add it: ${reason}`
      : "Saved the file, but couldn't add it.",
};

/**
 * The line an owner reads for a failed add: the step and its reason, the server's own words, or
 * `fallback`. "Check your connection" belongs only to a browser that is offline.
 */
export const uploadErrorText = (error: unknown, fallback: string): string => {
  if (isUploadFailure(error)) return STEP_TEXT[error.step](error.reason);
  return serverWords(error) ?? fallback;
};

/**
 * MM1: the assistant's media library, "What it knows → What it can send". Mirrors ally-be's
 * `ChatbotMediaView` (`chatbot/media/media-library.service.ts`).
 */
export type MediaKind = "image" | "video" | "audio" | "document";
export type MediaStatus = "live" | "new" | "changed" | "removed";

export interface MediaItemView {
  id: string;
  chatbotId: string;
  kind: MediaKind;
  title: string;
  sendWhen: string;
  caption: string | null;
  altText: string | null;
  /** Empty: every language. */
  languages: string[];
  active: boolean;
  file: {
    name: string;
    mimeType: string;
    sizeBytes: number;
    durationSec: number | null;
    width: number | null;
    height: number | null;
  };
  sourceDocumentId: string | null;
  /** Sent when it may not have fitted its line (decision 4). */
  mismatchCount: number;
  mismatchExamples: string[];
  status: MediaStatus;
  /** A 15-minute signed thumbnail (photos, videos). */
  thumbUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MediaLibraryView {
  items: MediaItemView[];
  usedBytes: number;
  capBytes: number;
}

export interface MediaLinks {
  main: string;
  page: string | null;
  poster: string | null;
  thumb: string | null;
}

export type MediaPatch = Partial<
  Pick<MediaItemView, "title" | "sendWhen" | "caption" | "altText" | "languages" | "active">
>;

/** Why an upload was refused (TEXTS-MM1 §2b): the server's code, heading and line. */
export interface MediaRefusal {
  code: string;
  heading: string;
  message: string;
}

export interface MediaTryResult {
  attached: boolean;
  title: string;
  /** Another item it attached instead, if any. */
  other: string | null;
  reply: string;
}

/** One of the assistant's documents, for "Choose from your documents". */
export interface MediaDocumentChoice {
  id: string;
  title: string;
  fileName: string | null;
  sizeBytes: number | null;
  isPdf: boolean;
  alreadyAdded: boolean;
}

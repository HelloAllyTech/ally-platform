import type { BookChapter, BookChunk, BookSource } from "@api";

export const BOT = "bot-1";

export const chapter = (over: Partial<BookChapter> = {}): BookChapter => ({
  id: "ch-1",
  title: "Volunteering",
  description: "how to sign up for shifts and what to bring",
  language: "en",
  readOnly: false,
  sharedFrom: null,
  chunks: 3,
  indexed: 3,
  waiting: 0,
  ...over,
});

export const chunk = (over: Partial<BookChunk> = {}): BookChunk => ({
  id: "ck-1",
  documentId: "doc-1",
  sourceDocumentId: "doc-1",
  chapterId: "ch-1",
  chunkIndex: 0,
  text: "Shifts are four hours long.",
  origin: "system",
  indexing: "indexed",
  editedBy: null,
  updatedAt: "2026-11-29T10:00:00Z",
  ...over,
});

export const source = (over: Partial<BookSource> = {}): BookSource => ({
  id: "doc-1",
  title: "Volunteer guide",
  sourceType: "pdf",
  sourceUrl: null,
  fileName: "guide.pdf",
  status: "indexed",
  step: "ready",
  statusMessage: null,
  lastSyncedAt: "2026-11-29T09:00:00Z",
  chunks: 12,
  shared: false,
  archived: false,
  summary: null,
  actions: { resync: true, archive: true, remove: true },
  ...over,
});

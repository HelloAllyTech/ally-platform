import {
  HandbookReaderNoteKind,
  HandbookReaderNoteStatus,
} from '../enum/handbook.enum';

/** The reader's display settings (CONTRACT `BookLocalState.prefs`). Any subset may be stored. */
export interface ReaderPrefs {
  theme?: 'system' | 'light' | 'sepia' | 'dark';
  size?: 16 | 18 | 20 | 22 | 24;
  font?: 'serif' | 'sans' | 'hyperlegible' | 'dyslexic';
  depth?: 'essentials' | 'full';
  width?: 'narrow' | 'comfortable' | 'wide';
  spacing?: 'compact' | 'comfortable' | 'airy';
  navCollapsed?: boolean;
}

export interface ReaderProgressView {
  /** 0 = opened, not finished. */
  readRevision: number;
  readAt: string;
}

/** `GET` and `PUT /v1/books/:slug/me/state`. Only the caller's own data, only visible chapters. */
export interface ReaderStateView {
  prefs: ReaderPrefs;
  /** Keyed by chapter id (the tree node id). */
  progress: Record<string, ReaderProgressView>;
  /** Chapter ids, oldest bookmark first. */
  bookmarks: string[];
  last?: { chapterId: string; at: string };
}

export interface ReaderNoteView {
  id: string;
  chapterId: string;
  revision: number;
  kind: HandbookReaderNoteKind;
  status: HandbookReaderNoteStatus;
  anchor: { exact: string; prefix: string; suffix: string };
  /** The reader's own words; null for a plain highlight. */
  body: string | null;
  createdAt: string;
  updatedAt: string;
}

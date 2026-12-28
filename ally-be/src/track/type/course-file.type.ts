import { TrackItemType } from './track.type';
import { TrackLandingPage } from './track-landing-page.type';
import { GuideNotesTension } from './track-guide-notes.type';

/**
 * A course as one file (Course Lab): everything an author writes, nothing a
 * database assigns. Exported from a course and imported as a new draft, so a
 * course can live in a repository, be reviewed as a diff and be written by an
 * agent. English source only: languages are chosen, translated and reviewed in
 * the platform afterwards, as for any course.
 *
 * Ids that differ between environments never appear. Sections and items carry
 * a `key` the author picks (unique within the file); the landing page and the
 * guide notes point at those keys. Roleplays, cases and competencies are named.
 */
export const COURSE_FILE_FORMAT = 'ally-course/1';

/** A released Roleplay Lab roleplay by its code, or a classic roleplay. */
export type CourseFileRoleplayRef =
  | { lab: string }
  | { scenarioId?: number; title: string };

export interface CourseFileItem {
  key: string;
  type: TrackItemType;
  title: string;
  description?: string | null;
  /** ROLEPLAY items only. */
  roleplay?: CourseFileRoleplayRef;
  /** CASE items only. */
  case?: { id?: string; title: string };
  content?: Record<string, any> | any[] | null;
  completionCriteria?: Record<string, any> | null;
  hasDiscussion?: boolean;
}

export interface CourseFileSection {
  key: string;
  title: string;
  description?: string | null;
  items: CourseFileItem[];
}

export interface CourseFile {
  format: typeof COURSE_FILE_FORMAT;
  title: string;
  description?: string | null;
  coverImageUrl?: string | null;
  isGlobal?: boolean;
  estimatedDurationMinutes?: number | null;
  /** Shared competency names, as the course builder lists them. */
  competencies?: string[];
  /** Chapters and the hard call name section keys instead of section ids. */
  landingPage?: TrackLandingPage | null;
  /** Tension is keyed by item key instead of item id. */
  guideNotes?: {
    notes?: string | null;
    tension?: Record<string, GuideNotesTension>;
  } | null;
  sections: CourseFileSection[];
}

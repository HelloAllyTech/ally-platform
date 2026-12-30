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

/**
 * Course Lab's own notes on an item. The platform never stores them; they live
 * in the repository's file and feed the checks.
 */
export interface CourseFileItemLab {
  /** What the item is for in the learning sequence. */
  purpose?: 'teach' | 'practise' | 'check' | 'reflect';
  /** Micro-skill codes the item works on, e.g. `MS-02`. */
  skills?: string[];
}

/** Course Lab's notes on the whole course; never stored by the platform. */
export interface CourseFileLab {
  /** The skills the course must build, with their A/B target, e.g. `A2-B1`. */
  skills?: { code: string; target?: string }[];
  /** The time the brief allows; falls back to estimatedDurationMinutes. */
  timeBudgetMinutes?: number;
  /** Who signed off sensitive content, and when. */
  clinicalSignOff?: { by: string; on: string } | null;
}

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
  lab?: CourseFileItemLab;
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
  /** The course's visual style for generated images, e.g. `documentary_photo`. */
  imageStyle?: string | null;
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
  lab?: CourseFileLab;
}

export type CourseCheckStatus = 'pass' | 'fail' | 'not_run';

/** One check's result, as the Course Lab report lists it. */
export interface CourseCheckResult {
  id: number;
  name: string;
  status: CourseCheckStatus;
  /** A failing blocking check keeps the course from review. */
  blocking: boolean;
  problems: string[];
  note?: string;
}

export interface CourseCheckReport {
  /** True when no blocking check failed. */
  ready: boolean;
  /** Minutes the course takes by the guide's estimate, when it could be read. */
  estimatedMinutes: number | null;
  checks: CourseCheckResult[];
  /**
   * The file this report was made from, by hash. The Course Lab builder's
   * answer-key check (4) counts only while the file is unchanged. Absent on
   * code-only reports.
   */
  fileHash?: string;
  /**
   * Set once the builder's design review (check 9) has run: the hash of the
   * file it read. The review runs once per build, so its findings stay on
   * the report after later edits.
   */
  reviewedFileHash?: string;
}

/** What a course loaded from a file keeps on `tracks.courseLab`. */
export interface TrackCourseLab {
  /** ISO time the file was loaded. */
  loadedAt: string;
  loadedBy: number | null;
  lab: CourseFileLab | null;
  /** Item notes by the course's item id. */
  items: Record<string, CourseFileItemLab>;
}

/** One row of the Course Lab page. */
export interface CourseLabListEntry {
  id: string;
  title: string;
  status: string;
  updatedAt: Date;
  loadedAt: string;
  totalItems: number;
  report: CourseCheckReport;
}

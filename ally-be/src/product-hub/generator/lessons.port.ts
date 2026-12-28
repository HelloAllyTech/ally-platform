import type { LessonCare, LessonFrom, LessonView } from './ask.constants';

/** A lesson as a run learned it. `replaces`: active lessons it merges or stands in for. */
export interface NewLesson {
  text: string;
  from: LessonFrom;
  draftId?: string | null;
  replaces?: string[];
}

/** A change the agent asks for after looking at the list: other words, or (no `text`) none. */
export interface LessonCareChange {
  ids: string[];
  kind: LessonCare;
  text: string | null;
  count: number;
  of: number;
}

/**
 * The Hub agent's lessons. The runs read `active` and hand in `learn`; Settings lists and removes.
 * `learn` keeps the list to ASK_LIMITS.LESSONS_MAX: a person's lesson is never replaced by a
 * check's, and one like a lesson somebody removed is not saved.
 */
export interface LessonsPort {
  active(): Promise<LessonView[]>;
  /** The words of removed lessons, so the agent does not learn them again. */
  removedTexts(): Promise<string[]>;
  /** Returns how many it saved. */
  learn(lessons: NewLesson[]): Promise<number>;
  /**
   * What a run that read the list at `at` made of it. A lesson a person removed, changed or put
   * back meanwhile stays as they left it. Returns how many changes it saved.
   */
  care(
    changes: LessonCareChange[],
    lookedAt: string[],
    at: Date,
  ): Promise<number>;
}
export const HUB_LESSONS = Symbol('HUB_LESSONS');

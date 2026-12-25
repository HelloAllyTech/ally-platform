import type { LessonFrom, LessonView } from './ask.constants';

/** A lesson as a run learned it. `replaces`: active lessons it merges or stands in for. */
export interface NewLesson {
  text: string;
  from: LessonFrom;
  draftId?: string | null;
  replaces?: string[];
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
}
export const HUB_LESSONS = Symbol('HUB_LESSONS');

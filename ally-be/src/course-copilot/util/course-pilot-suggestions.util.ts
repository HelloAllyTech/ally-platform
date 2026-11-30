import { CoursePilotStageId } from './course-pilot-stages.util';

export interface CoursePilotSuggestion {
  label: string;
  message: string;
}

/**
 * Ready replies for the trainer, by interview stage: shown as chips under a reply that left them
 * nothing to click (no question card), so the next step is one tap rather than a blank box. A
 * trainer once reached the final check with only "Ready for a final confirmation" on screen.
 * Plain words the trainer would say; the stage's own rules still decide what happens.
 */
const BY_STAGE: Partial<Record<CoursePilotStageId, CoursePilotSuggestion[]>> = {
  intake: [
    {
      label: 'Help me decide what to cover',
      message:
        'Help me decide what this course should cover. Suggest a few options.',
    },
    {
      label: 'It is for new volunteers',
      message: 'It is for new volunteers who have little or no experience yet.',
    },
  ],
  'brief.learners': [
    {
      label: 'Pick the closest learner type',
      message:
        'Pick the closest kind of learner for me and tell me which you chose.',
    },
    {
      label: 'They are complete beginners',
      message: 'They are complete beginners with no formal training.',
    },
  ],
  'brief.outcomes': [
    {
      label: 'Suggest the skills for me',
      message:
        'Suggest the skills and goals that fit these learners, and recommend one set.',
    },
    {
      label: 'Keep it to one main skill',
      message: 'Keep the course focused on one main skill.',
    },
  ],
  'brief.assessment': [
    {
      label: 'End with a practice call',
      message: 'End the course with a practice conversation as the final test.',
    },
    {
      label: 'End with a short quiz',
      message: 'End the course with a short quiz as the final test.',
    },
  ],
  'brief.constraints': [
    {
      label: '30 minutes, English',
      message: 'Make it 30 minutes, in English.',
    },
    {
      label: '60 minutes, English',
      message: 'Make it 60 minutes, in English.',
    },
  ],
  'brief.final': [
    {
      label: 'Show me the summary to confirm',
      message: 'Show me the course summary so I can confirm it.',
    },
    {
      label: 'Change the length',
      message: 'I want to change how long the course is.',
    },
  ],
};

export function coursePilotSuggestions(
  stageId: CoursePilotStageId | string | null | undefined,
): CoursePilotSuggestion[] {
  return stageId ? (BY_STAGE[stageId as CoursePilotStageId] ?? []) : [];
}

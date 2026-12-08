/**
 * The Idea agent's role answer shapes (chunk 06). ally-be owns them and sends them with each run,
 * as the Strategy Agent's engine does, so the shared parts in ally-ai stay generic.
 */

const FORMATS = [
  'open',
  'pick_one',
  'pick_several',
  'rank',
  'this_vs_that',
  'scale',
  'allocate',
  'yes_no',
];

/** The question engine's drafter: candidates with the ranker's factor scores. */
export const QUESTIONS_SCHEMA = {
  name: 'submit_question_candidates',
  schema: {
    type: 'object',
    properties: {
      candidates: {
        type: 'array',
        maxItems: 8,
        items: {
          type: 'object',
          properties: {
            criterionKeys: { type: 'array', items: { type: 'string' } },
            topic: {
              type: 'string',
              description: 'The main criterion key this question serves.',
            },
            text: {
              type: 'string',
              description: 'The question, at most 200 characters.',
            },
            why: {
              type: 'string',
              description:
                'Why it is asked: the check it serves, in plain words.',
            },
            researchQuery: {
              type: 'string',
              description:
                'If code, the wiki or the product could answer it, what to look up. Empty when only the owner knows.',
            },
            confirms: {
              type: 'boolean',
              description:
                'True only for a card that shows what research found (in researchNote) and asks the owner to confirm it.',
            },
            researchNote: {
              type: 'string',
              description:
                'What research found that this card builds on, in one sentence.',
            },
            format: { type: 'string', enum: FORMATS },
            options: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  consequence: { type: 'string' },
                },
                required: ['label'],
              },
            },
            impact: { type: 'number' },
            ownerOnly: { type: 'number' },
            readiness: { type: 'number' },
            effort: { type: 'number' },
          },
          required: [
            'criterionKeys',
            'topic',
            'text',
            'why',
            'format',
            'impact',
            'ownerOnly',
            'readiness',
            'effort',
          ],
        },
      },
    },
    required: ['candidates'],
  },
} as const;

/** The researcher's closing submission: findings with sources, and what it couldn't find. */
export const RESEARCH_SCHEMA = {
  name: 'submit_findings',
  description:
    'Submit what you found, once. Each finding names the criterion it bears on, says what was found in plain words with the exact facts, and names its source.',
  schema: {
    type: 'object',
    properties: {
      findings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            criterionKey: { type: 'string' },
            text: { type: 'string' },
            sourceLabel: { type: 'string' },
            sourceRef: { type: 'string' },
            outcome: { type: 'string', enum: ['answered', 'partly'] },
          },
          required: ['criterionKey', 'text', 'sourceLabel', 'outcome'],
        },
      },
      notFound: { type: 'array', items: { type: 'string' } },
    },
    required: ['findings'],
  },
} as const;

/**
 * Chunk 09, Strategy fit: the researcher's findings, plus statements the idea seems to contradict.
 * Code decides what a conflict is (only a decided statement; ally-be refuses the rest).
 */
export const STRATEGY_RESEARCH_SCHEMA = {
  name: RESEARCH_SCHEMA.name,
  description:
    'Submit what you found, once. Findings as for any research; conflicts lists strategy statements (by id) this idea seems to go against, with the check it affects and why, in one or two sentences.',
  schema: {
    type: 'object',
    properties: {
      ...RESEARCH_SCHEMA.schema.properties,
      conflicts: {
        type: 'array',
        maxItems: 3,
        items: {
          type: 'object',
          properties: {
            elementId: {
              type: 'string',
              description:
                'The id of the statement, as the strategy read returned it.',
            },
            criterionKey: { type: 'string' },
            reason: {
              type: 'string',
              description:
                'How the idea goes against it, in plain words the strategy owner will read.',
            },
          },
          required: ['elementId', 'criterionKey', 'reason'],
        },
      },
    },
    required: ['findings'],
  },
} as const;

/** The grading judge (the shared critic): chunk 03's verdict shape. */
export const GRADE_SCHEMA = {
  name: 'submit_grades',
  schema: {
    type: 'object',
    properties: {
      verdicts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            criterion: { type: 'string' },
            verdict: { type: 'string', enum: ['met', 'partly_met', 'missing'] },
            evidence: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  source: { type: 'string' },
                  quote: { type: 'string' },
                },
                required: ['source', 'quote'],
              },
            },
            reason: { type: 'string' },
          },
          required: ['criterion', 'verdict', 'evidence', 'reason'],
        },
      },
    },
    required: ['verdicts'],
  },
} as const;

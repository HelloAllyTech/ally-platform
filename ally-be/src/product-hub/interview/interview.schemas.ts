/**
 * The Idea agent's role answer shapes (chunk 06). ally-be owns them and sends them with each run,
 * as the Strategy Agent's engine does, so the shared parts in ally-ai stay generic.
 */
import { WEB_FACT_ABOUT } from './web-need.rules';

/**
 * Chunk 10q: the Hub's card formats. Every card proposes answers (pick one / pick several), or
 * states one to confirm; `open` only with a reason nothing can be proposed (`noOptionsReason`).
 */
const FORMATS = ['pick_one', 'pick_several', 'confirm', 'open'];

/** The question engine's drafter: candidates with the ranker's factor scores. */
export const QUESTIONS_SCHEMA = {
  name: 'submit_question_candidates',
  schema: {
    type: 'object',
    properties: {
      // No maxItems and every field required (empty when unused): Gemini's constrained decoding
      // refuses a schema whose optional fields multiply into "too many states" (chunk 10q e2e).
      // Code caps the counts (MAX_ROUND_TRIES candidates, cleanOptions keeps 5).
      candidates: {
        type: 'array',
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
              description:
                'The question, at most 200 characters. Never state as a fact something the owner has not said and no source shows: ask whether it is so.',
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
                'True for a confirm card: it states a proposed answer (researchNote) with its sources and asks only whether it is right. Use it for every check the plan marks "confirm".',
            },
            researchNote: {
              type: 'string',
              description:
                'On a confirm card, the proposed answer as one sentence the owner can accept as their own. Otherwise what research found that the card builds on.',
            },
            sources: {
              type: 'array',
              items: { type: 'string' },
              description:
                'On a confirm card: short source chips for the statement, e.g. "Your idea", "Analytics", "Strategy page", "Code".',
            },
            format: { type: 'string', enum: FORMATS },
            multi: {
              type: 'boolean',
              description:
                'True when several options can be true at once (user groups, things out of scope): the owner picks all that fit.',
            },
            options: {
              type: 'array',
              description:
                '2 to 5 proposed answers, exactly one recommended. Required unless noOptionsReason says why nothing can be proposed.',
              items: {
                type: 'object',
                properties: {
                  label: {
                    type: 'string',
                    description: 'The answer, at most 80 characters.',
                  },
                  description: {
                    type: 'string',
                    description:
                      'One line: what picking it means, or an example.',
                  },
                  recommended: {
                    type: 'boolean',
                    description: 'True on exactly one option: your best guess.',
                  },
                  reason: {
                    type: 'string',
                    description:
                      'On the recommended option: why, in one sentence, quoting the idea or the source.',
                  },
                  sources: {
                    type: 'array',
                    items: { type: 'string' },
                    description:
                      'Where the option comes from: "Your idea", "Strategy page", "Ally roles", "Analytics", "Code", "Roadmap search".',
                  },
                },
                required: [
                  'label',
                  'description',
                  'recommended',
                  'reason',
                  'sources',
                ],
              },
            },
            noOptionsReason: {
              type: 'string',
              description:
                'Only when nothing can be proposed (no system list, no data, no reasonable hypothesis, e.g. a personal story): why, in one sentence the owner reads.',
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
            'researchQuery',
            'confirms',
            'researchNote',
            'sources',
            'format',
            'multi',
            'options',
            'noOptionsReason',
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
            confidence: {
              type: 'number',
              description:
                'How sure you are this answers the check for this idea, 0 to 1. 0.8 or more: the source says it plainly. 0.55 to 0.8: a likely answer the owner should confirm. Below: context only.',
            },
          },
          required: [
            'criterionKey',
            'text',
            'sourceLabel',
            'outcome',
            'confidence',
          ],
        },
      },
      notFound: { type: 'array', items: { type: 'string' } },
      // 12-23: the only reason the web is searched; `web-need.rules` decides on each.
      outsideFacts: {
        type: 'array',
        description:
          "At most two facts from OUTSIDE Ally that this idea rests on and no lookup here gave. Decide it from the idea itself: does building it right depend on what a law, rule or standard asks for, how another named product works, what something costs elsewhere, or what an outside tool, vendor or service allows? Then list what you don't know of it, even if you think you know the answer: it needs a page to cite. When the idea is only about Ally's own screens, content or data, send an empty list. Never list whether people need it, how Ally works today, or general good practice.",
        items: {
          type: 'object',
          properties: {
            fact: {
              type: 'string',
              description:
                'The fact, in 3 to 12 words that finish "Searched the web for …". No names of people.',
            },
            about: {
              type: 'string',
              enum: [...WEB_FACT_ABOUT],
            },
            criterionKey: {
              type: 'string',
              description: 'The check it bears on.',
            },
          },
          required: ['fact', 'about', 'criterionKey'],
        },
      },
    },
    required: ['findings', 'outsideFacts'],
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
            verdict: {
              type: 'string',
              enum: ['met', 'partly_met', 'missing'],
              // 12-23: "so they stop opening Ally" was read as the change we want.
              description:
                'What hurts people today, or what they lose or stop doing because of it, is the pain. It never meets a criterion about what changes for them or gets better: that needs words about what they could do, keep or gain once this is solved. When the words only describe the hurt, that criterion is missing.',
            },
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

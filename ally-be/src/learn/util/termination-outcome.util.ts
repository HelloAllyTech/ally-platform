import {
  SessionEventDetectionCondition,
  SessionEventDetectionType,
} from 'src/session-event/enum/session-event-detection.enum';

/**
 * Why an auto-termination event ended a roleplay call, in terms a learner can
 * be told (OPP-1051). Event names are written for trainers ("score <=60",
 * "time >= 8 mins and score >=120") and are never shown; the rule the event
 * checks is what decides the outcome.
 *
 * - GOAL: a score at or above a positive target (the learner did well).
 * - TIME: a time rule.
 * - CLIENT: a score at or below a target, or a negative one (the conversation
 *   went badly enough that the client ended it).
 * - RULE: anything else (a behaviour the roleplay listens for).
 */
export enum TerminationOutcome {
  GOAL = 'GOAL',
  TIME = 'TIME',
  CLIENT = 'CLIENT',
  RULE = 'RULE',
}

export interface TerminationEventRule {
  id: string;
  detectionType: SessionEventDetectionType | string;
  detectionData?: unknown;
}

type ExpressionNode = {
  type?: string;
  id?: string;
  left?: ExpressionNode;
  right?: ExpressionNode;
};

/** Ids of the events a COMBINATION reads, NOT branches excluded (they invert meaning). */
export function combinationLeafIds(detectionData: unknown): string[] {
  const root = (detectionData as { expression?: ExpressionNode } | undefined)
    ?.expression;
  const ids: string[] = [];
  const walk = (node?: ExpressionNode) => {
    if (!node || node.type === 'NOT') return;
    if (node.left || node.right) {
      walk(node.left);
      walk(node.right);
      return;
    }
    if (node.id) ids.push(node.id);
  };
  walk(root);
  return ids;
}

function scoreOutcome(detectionData: unknown): TerminationOutcome {
  const { score, condition } = (detectionData ?? {}) as {
    score?: number;
    condition?: string;
  };
  const atOrAbove =
    condition === SessionEventDetectionCondition.GTE ||
    condition === SessionEventDetectionCondition.GT;
  if (atOrAbove && typeof score === 'number' && score > 0) {
    return TerminationOutcome.GOAL;
  }
  return TerminationOutcome.CLIENT;
}

/**
 * The outcome of [event]; `children` are the events a COMBINATION reads (one
 * level, as the editor builds them). A goal anywhere in a combination wins,
 * then a low score, then time.
 */
export function terminationOutcome(
  event: TerminationEventRule | undefined,
  children: TerminationEventRule[] = [],
): TerminationOutcome {
  if (!event) return TerminationOutcome.RULE;
  switch (event.detectionType) {
    case SessionEventDetectionType.TIME:
      return TerminationOutcome.TIME;
    case SessionEventDetectionType.SCORE:
      return scoreOutcome(event.detectionData);
    case SessionEventDetectionType.COMBINATION: {
      const outcomes = children.map((child) => terminationOutcome(child));
      for (const wanted of [
        TerminationOutcome.GOAL,
        TerminationOutcome.CLIENT,
        TerminationOutcome.TIME,
      ]) {
        if (outcomes.includes(wanted)) return wanted;
      }
      return TerminationOutcome.RULE;
    }
    default:
      return TerminationOutcome.RULE;
  }
}

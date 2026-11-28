import { NotFoundException } from '@nestjs/common';
import {
  ANSWERS_TURN_MESSAGE,
  answerStartsTurn,
  BuilderPlanConversationService,
} from '../builder-plan-conversation.service';
import {
  BuilderDecisionService,
  TURN_REFUSED_CODES,
  turnNoteText,
} from '../builder-decision.service';

describe('a turn that did not run leaves a note (US-24)', () => {
  it('says the ceiling stopped it, who can raise it, and keeps the planner’s words', () => {
    const note = turnNoteText(
      {
        code: 'plan_ceiling_reached',
        message: 'this idea has spent $100.00 of its $100.00 ceiling.',
      },
      'Look at the  export path',
    );
    expect(note).toBe(
      'The agent did not run: this idea has spent $100.00 of its $100.00 ceiling. An Owner can raise the ceiling. Your message: "Look at the export path"',
    );
  });

  it('covers the refusals the orchestrator raises before writing anything', () => {
    expect(TURN_REFUSED_CODES).toEqual([
      'plan_ceiling_reached',
      'interview_misconfigured',
    ]);
    expect(turnNoteText({ code: 'turn_failed', message: '' })).toContain(
      'stopped before it could answer',
    );
  });

  it('also tells whoever sent the turn, in the Roadmap notices Needs you reads (US-40)', async () => {
    const service = Object.create(BuilderDecisionService.prototype) as any;
    service.logger = { warn: jest.fn() };
    service.messageRepository = { appendMessage: jest.fn(async () => ({})) };
    service.inbox = { deliver: jest.fn(async () => [4]) };
    await service.writeTurnNote(
      's1',
      4,
      { message: 'hi' },
      {
        code: 'turn_failed',
        message: '',
      },
    );
    expect(service.messageRepository.appendMessage).toHaveBeenCalled();
    expect(service.inbox.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'activity',
        sessionId: 's1',
        directRecipientIds: [4],
        onlyDirect: true,
        payload: expect.objectContaining({
          sourceKind: 'turn_not_run',
          code: 'turn_failed',
        }),
      }),
    );
  });
});

describe('answering moves the plan on (US-26)', () => {
  const q = (id: string, answers: number, conflict = false) => ({
    questionId: id,
    answers: Array.from({ length: answers }, () => ({}) as never),
    conflict,
    chosenPostId: null,
  });

  it('starts a turn when the holder answers', () => {
    expect(
      answerStartsTurn({
        answererId: 7,
        holderId: 7,
        planning: true,
        latestQuestionIds: ['a', 'b'],
        states: [q('a', 1), q('b', 0)],
      }),
    ).toBe(true);
  });

  it('starts a turn for anyone once every question of the latest turn is answered', () => {
    const base = {
      answererId: 3,
      holderId: 7,
      planning: true,
      latestQuestionIds: ['a', 'b'],
    };
    expect(answerStartsTurn({ ...base, states: [q('a', 1), q('b', 0)] })).toBe(
      false,
    );
    expect(answerStartsTurn({ ...base, states: [q('a', 1), q('b', 2)] })).toBe(
      true,
    );
    // Answers that differ wait for the settler first.
    expect(
      answerStartsTurn({ ...base, states: [q('a', 1), q('b', 2, true)] }),
    ).toBe(false);
  });

  it('never starts one while the plan is not being planned', () => {
    expect(
      answerStartsTurn({
        answererId: 7,
        holderId: 7,
        planning: false,
        latestQuestionIds: [],
        states: [],
      }),
    ).toBe(false);
  });
});

describe('the answers panel on an idea planned in a Builder interview (US-21)', () => {
  const service = (row: Record<string, unknown>) =>
    new BuilderPlanConversationService(
      { query: jest.fn(async () => [row]) } as never,
      { listBySession: jest.fn(async () => []) } as never,
      { assertRoadmapV2: jest.fn() } as never,
      { roleOf: jest.fn(async () => 'idea') } as never,
      {} as never,
      {} as never,
      {} as never,
    );
  const base = {
    id: 'b1',
    createdBy: 2,
    leadUserId: null,
    visibility: 'shared',
    archivedAt: null,
    planStage: null,
    reviewState: 'accepted',
  };

  it('lists questions for a linked Builder interview instead of 404', async () => {
    await expect(
      service({ ...base, kind: 'build', itemId: 'o1', code: 'OPP-1' }).list(
        'b1',
        5,
      ),
    ).resolves.toEqual({ questions: [], comments: [] });
  });

  it('still 404s for a Builder session no idea links to', async () => {
    await expect(
      service({ ...base, kind: 'build', itemId: null, code: null }).list(
        'b1',
        5,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('names the message an answer turn starts with', () => {
    expect(ANSWERS_TURN_MESSAGE).toMatch(/answers/i);
  });
});

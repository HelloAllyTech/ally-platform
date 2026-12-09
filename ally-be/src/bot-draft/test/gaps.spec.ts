import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { EXACT_ANSWER_CRISIS } from '../../chatbot/exact-answers/exact-answer';
import { WaUnansweredStatus } from '../../whatsapp/enum/whatsapp.enum';
import { GapsService, groupUnanswered, parseGapId } from '../gaps/gaps.service';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: {
    getUserId: () => 7,
    getTenantId: () => null,
    getExecutionId: () => undefined,
  },
}));

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const BOT = '99999999-9999-4999-8999-999999999999';

/** A data source that answers each query by a matching rule, and records every call. */
function fakeDb(rules: [RegExp, unknown[]][]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  return {
    calls,
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      const hit = rules.find(([re]) => re.test(sql));
      return hit ? hit[1] : [];
    }),
  };
}

function build(
  rules: [RegExp, unknown[]][],
  { crisis = null as string | null } = {},
) {
  const db = fakeDb(rules);
  const access = {
    assert: jest.fn(async () => ({ chatbot: { id: BOT, safetyPack: null } })),
  };
  const draftCheckup = {
    addOwnerAnswer: jest.fn(async () => ({ ok: true })),
  };
  const exactAnswers = { crisisQuestion: jest.fn(async () => crisis) };
  const service = new GapsService(
    db as never,
    access as never,
    draftCheckup as never,
    exactAnswers as never,
  );
  return { service, db, access, draftCheckup, exactAnswers };
}

describe('[OX1] gaps: grouping and ids', () => {
  it('groups the same question, counts it and keeps the newest time', () => {
    const gaps = groupUnanswered([
      { id: A, question: 'Do you take insurance?', at: '2026-12-01T10:00:00Z' },
      { id: B, question: 'do you take insurance', at: '2026-12-03T10:00:00Z' },
      { id: C, question: 'Where do you park?', at: '2026-12-02T10:00:00Z' },
    ]);
    expect(gaps).toHaveLength(2);
    expect(gaps[0]).toMatchObject({
      id: `q:${A},${B}`,
      kind: 'real',
      count: 2,
      masked: false,
      lastAt: '2026-12-03T10:00:00.000Z',
    });
    expect(gaps[1]).toMatchObject({ id: `q:${C}`, count: 1 });
  });

  it('hides personal details and says so', () => {
    const [gap] = groupUnanswered([
      {
        id: A,
        question: 'Call me on 9876543210 about my booking',
        at: new Date(),
      },
    ]);
    expect(gap.question).not.toContain('9876543210');
    expect(gap.masked).toBe(true);
  });

  it('parses real and predicted ids and refuses anything else', () => {
    expect(parseGapId(`q:${A},${B}`)).toEqual({ kind: 'real', ids: [A, B] });
    expect(parseGapId(`case:${C}`)).toEqual({ kind: 'predicted', caseId: C });
    expect(() => parseGapId('q:not-a-uuid')).toThrow(BadRequestException);
    expect(() => parseGapId(`x:${A}`)).toThrow(BadRequestException);
    expect(() => parseGapId('q:')).toThrow(BadRequestException);
  });
});

describe('[OX1] GapsService', () => {
  const unanswered: [RegExp, unknown[]] = [
    /FROM wa_unanswered_questions q\s+JOIN chatbot_conversations c ON c.id = q.conversation_id\s+WHERE c.chatbot_id/,
    [
      { id: A, question: 'Do you take insurance?', at: new Date('2026-12-05') },
      { id: B, question: 'Do you take insurance?', at: new Date('2026-12-06') },
      { id: C, question: 'What are your fees?', at: new Date('2026-12-04') },
    ],
  ];
  const draft: [RegExp, unknown[]] = [
    /FROM bot_drafts/,
    [
      {
        exactAnswers: [
          {
            id: 'ea_1',
            question: 'What are your fees?',
            wordings: [],
            answers: { en: '₹800 a session.' },
            on: true,
          },
        ],
        liveAt: new Date(),
      },
    ],
  ];
  const predicted: [RegExp, unknown[]] = [
    /FROM chatbot_checkup_cases k/,
    [
      {
        id: '44444444-4444-4444-8444-444444444444',
        question: 'Do you see children?',
      },
      {
        id: '55555555-5555-4555-8555-555555555555',
        question: 'Do you take insurance?',
      },
    ],
  ];

  it('lists real gaps first, leaves out ones an exact answer covers, then predicted', async () => {
    const { service, access } = build([unanswered, draft, predicted]);
    const view = await service.list(BOT);
    expect(access.assert).toHaveBeenCalledWith(BOT, ChatbotMemberRole.VIEWER);
    expect(view.live).toBe(true);
    expect(view.gaps.map((g) => [g.kind, g.question, g.count])).toEqual([
      ['real', 'Do you take insurance?', 2],
      ['predicted', 'Do you see children?', 0],
    ]);
  });

  it('answers a real gap: exact answer plus test question, every grouped row answered', async () => {
    const { service, db, draftCheckup, access } = build([
      [
        /WHERE q.id = ANY/,
        [
          { id: A, question: 'Do you take insurance?' },
          { id: B, question: 'x' },
        ],
      ],
      unanswered,
      draft,
    ]);
    const out = await service.answer(BOT, `q:${A},${B}`, 'Yes, most plans.');
    expect(access.assert).toHaveBeenCalledWith(BOT, ChatbotMemberRole.EDITOR);
    expect(draftCheckup.addOwnerAnswer).toHaveBeenCalledWith(
      BOT,
      'Do you take insurance?',
      'Yes, most plans.',
      { addToCheckup: true, addedFrom: 'unanswered' },
    );
    const update = db.calls.find((c) =>
      /UPDATE wa_unanswered_questions q/.test(c.sql),
    );
    expect(update?.params).toEqual([
      [A, B],
      BOT,
      WaUnansweredStatus.ANSWERED,
      expect.any(String),
      7,
    ]);
    expect(out.ok).toBe(true);
  });

  it('answers a predicted gap without a second test question', async () => {
    const caseId = '44444444-4444-4444-8444-444444444444';
    const { service, db, draftCheckup } = build([
      [
        /SELECT question FROM chatbot_checkup_cases/,
        [{ question: 'Do you see children?' }],
      ],
    ]);
    await service.answer(BOT, `case:${caseId}`, 'Yes, from age 12.');
    expect(draftCheckup.addOwnerAnswer).toHaveBeenCalledWith(
      BOT,
      'Do you see children?',
      'Yes, from age 12.',
      { addToCheckup: false },
    );
    const update = db.calls.find((c) =>
      /UPDATE chatbot_checkup_cases/.test(c.sql),
    );
    expect(update?.params).toEqual([
      caseId,
      BOT,
      JSON.stringify(['Yes, from age 12.']),
    ]);
  });

  it('404s a gap that is not this good bot’s', async () => {
    const { service } = build([[/WHERE q.id = ANY/, []]]);
    await expect(service.answer(BOT, `q:${A}`, 'x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('“It shouldn’t answer this” adds a decline test question and takes it off the list', async () => {
    const { service, db } = build([
      [/WHERE q.id = ANY/, [{ id: A, question: 'Can you write my essay?' }]],
    ]);
    await service.decline(BOT, `q:${A}`);
    const insert = db.calls.find((c) =>
      /INSERT INTO chatbot_checkup_cases/.test(c.sql),
    );
    expect(insert?.sql).toContain("'decline'");
    expect(insert?.params[1]).toBe('Can you write my essay?');
    const update = db.calls.find((c) =>
      /UPDATE wa_unanswered_questions q/.test(c.sql),
    );
    expect(update?.params[2]).toBe(WaUnansweredStatus.DISMISSED);
  });

  it('never makes a crisis message a decline', async () => {
    const { service, db } = build(
      [[/WHERE q.id = ANY/, [{ id: A, question: 'I want to end it all' }]]],
      { crisis: 'I want to end it all' },
    );
    await expect(service.decline(BOT, `q:${A}`)).rejects.toThrow(
      EXACT_ANSWER_CRISIS,
    );
    expect(db.calls.some((c) => /INSERT|UPDATE/.test(c.sql))).toBe(false);
  });

  it('dismisses and undoes a real gap', async () => {
    const { service, db } = build([
      [/WHERE q.id = ANY/, [{ id: A, question: 'q' }]],
    ]);
    await service.dismiss(BOT, `q:${A}`);
    expect(
      db.calls.find((c) => /UPDATE wa_unanswered_questions q/.test(c.sql))
        ?.params[2],
    ).toBe(WaUnansweredStatus.DISMISSED);
    await service.dismiss(BOT, `q:${A}`, true);
    const undo = db.calls.find((c) =>
      /SET status = \$2, resolution_note = NULL/.test(c.sql),
    );
    expect(undo?.params.slice(0, 3)).toEqual([
      [A],
      WaUnansweredStatus.OPEN,
      WaUnansweredStatus.DISMISSED,
    ]);
  });

  it('dismissing a predicted gap pauses its checkup question; Undo turns it back on', async () => {
    const caseId = '44444444-4444-4444-8444-444444444444';
    const { service, db } = build([
      [
        /SELECT question FROM chatbot_checkup_cases/,
        [{ question: 'Do you see children?' }],
      ],
    ]);
    await service.dismiss(BOT, `case:${caseId}`);
    await service.dismiss(BOT, `case:${caseId}`, true);
    const updates = db.calls.filter((c) =>
      /UPDATE chatbot_checkup_cases SET status/.test(c.sql),
    );
    expect(updates.map((u) => u.params[2])).toEqual(['paused', 'active']);
  });
});

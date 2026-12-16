import { AssistantCopilotInterviewService } from '../service/assistant-copilot-interview.service';
import { INTERVIEW_OPENING } from '../config/interview.config';

/** An in-memory session, registry and knowledge for the interview service. */
function harness(values: Record<string, unknown> = {}, sources = 0) {
  const session: {
    id: string;
    metadata: Record<string, any>;
    lastMessageSeq: number;
  } = {
    id: 's1',
    metadata: {},
    lastMessageSeq: 0,
  };
  const appended: Record<string, any>[] = [];
  const fields = {
    name: 'Your new Ally Chatbot 2911261',
    purposeNote: '',
    purpose: null,
    audience: '',
    languages: ['en'],
    tone: 'warm',
    ...values,
  };
  const service = new AssistantCopilotInterviewService(
    {
      assertMember: jest.fn(async () => ({ chatbot: { createdBy: 1 } })),
    } as never,
    {
      ensure: jest.fn(async () => session),
      patchMetadata: jest.fn(
        async (_id: string, patch: Record<string, unknown>) => {
          session.metadata = { ...session.metadata, ...patch };
        },
      ),
    } as never,
    {
      appendMessage: jest.fn(async (_id: string, row: Record<string, any>) => {
        appended.push(row);
        session.lastMessageSeq += 1;
        return row;
      }),
    } as never,
    {
      snapshot: jest.fn(async () => ({
        fields: Object.entries(fields).map(([name, value]) => ({
          name,
          value,
        })),
      })),
    } as never,
    {
      outline: jest.fn(async () => Array.from({ length: sources }, () => ({}))),
    } as never,
    { findOne: jest.fn(async () => null) } as never,
  );
  return { service, session, appended, fields };
}

describe('AssistantCopilotInterviewService', () => {
  it('a scratch start opens on its first question at once, written by code', async () => {
    const { service, appended, session } = harness();
    const state = await service.start('bot', 7, 'scratch');
    expect(state.started).toBe(true);
    expect(state.unlocked).toBe(false);
    expect(appended).toHaveLength(1);
    expect(appended[0].metadata.questions[0]).toMatchObject({
      prompt: INTERVIEW_OPENING.prompt,
      kind: 'freeText',
      interview: { topic: 'purpose', position: 1, total: 5 },
    });
    // Stored as the copilot's own call and its result, so the model sees it asked.
    expect(appended[0].toolCalls[0].name).toBe('ask_author');
    expect(appended[0].toolResults[0].toolUseId).toBe(
      appended[0].toolCalls[0].id,
    );
    expect(session.metadata.interview.asked.essentials).toBe(1);

    // Starting again resumes: no second opening.
    await service.start('bot', 7, 'scratch');
    expect(appended).toHaveLength(1);
  });

  it('a template start unlocks at once and writes no opening', async () => {
    const { service, appended } = harness();
    const state = await service.start('bot', 7, 'template');
    expect(state.unlocked).toBe(true);
    expect(state.unlockReason).toBe('template');
    expect(appended).toHaveLength(0);
  });

  it('"add later" on knowledge settles it; a skip on a deeper topic goes to the to-do list', async () => {
    const { service, session } = harness({
      purposeNote: 'Helps volunteers',
      audience: 'Volunteers',
      name: 'Shift Buddy',
    });
    await service.start('bot', 7, 'scratch');
    await service.markAnswered('bot', 7, 'language');
    await service.applyTurnInput('bot', 7, { skip: 'knowledge' });
    expect(session.metadata.interview.later).toEqual(['knowledge']);
    let state = await service.state('bot', 7);
    expect(state.unlocked).toBe(true);
    expect(session.metadata.interview.unlockedAt).toBeTruthy();
    await service.applyTurnInput('bot', 7, { skip: 'tone' });
    state = await service.state('bot', 7);
    expect(state.todo.map((t) => t.id)).toEqual(['knowledge', 'tone']);
  });

  // RX1 C8b reverses this: a phone saved as an exact answer ticked "Something it knows", and the
  // knowledge question was skipped. Only a real source or "add later" settles it now.
  it('does not count answers given word for word as something it knows', async () => {
    const none = harness({}, 0);
    await none.service.start('bot', 7, 'scratch');
    const before = await none.service.state('bot', 7);
    expect(before.essentials.find((e) => e.id === 'knowledge')?.done).toBe(
      false,
    );
    const some = harness(
      {
        exactAnswers: [
          {
            id: 'ea_1',
            on: true,
            question: 'What are your timings?',
            answers: { en: '4 to 6 pm' },
          },
        ],
      },
      0,
    );
    await some.service.start('bot', 7, 'scratch');
    const after = await some.service.state('bot', 7);
    expect(after.essentials.find((e) => e.id === 'knowledge')?.done).toBe(
      false,
    );
  });

  it('refuses a question about an answered essential, and counts one it allows', async () => {
    const { service, session } = harness({ purposeNote: 'Helps volunteers' });
    await service.start('bot', 7, 'scratch');
    expect(await service.recordQuestion('bot', 7, 'purpose')).toMatchObject({
      ok: false,
    });
    expect(await service.recordQuestion('bot', 7, 'tone')).toMatchObject({
      ok: false,
    });
    // FX15 B-C15: the purpose was set before the start, so it isn't a step: audience is 1 of 4.
    expect(await service.recordQuestion('bot', 7, 'audience')).toMatchObject({
      ok: true,
      position: 1,
      total: 4,
    });
    expect(session.metadata.interview.asked.essentials).toBe(2);
  });

  it('revisit lets an answered essential be asked again', async () => {
    const { service } = harness({ purposeNote: 'Helps volunteers' });
    await service.start('bot', 7, 'scratch');
    await service.applyTurnInput('bot', 7, { revisit: 'purpose' });
    expect(await service.recordQuestion('bot', 7, 'purpose')).toMatchObject({
      ok: true,
    });
  });

  it('cannot mark an essential answered without a saved value', async () => {
    const { service } = harness();
    await service.start('bot', 7, 'scratch');
    expect(await service.markAnswered('bot', 7, 'name')).toMatchObject({
      ok: false,
    });
    expect(await service.markAnswered('bot', 7, 'language')).toMatchObject({
      ok: true,
    });
  });

  it('the emergency exit unlocks with its reason; an unknown reason is refused', async () => {
    const { service } = harness();
    await service.start('bot', 7, 'scratch');
    const state = await service.emergencyExit('bot', 7, 'ai_unavailable');
    expect(state.unlocked).toBe(true);
    expect(state.emergency).toBe(true);
    await expect(
      service.emergencyExit('bot', 7, 'essentials' as never),
    ).rejects.toThrow();
  });

  it('a field the copilot changed covers its topic', async () => {
    const { service, session } = harness();
    await service.start('bot', 7, 'scratch');
    await service.noteFieldChanged('bot', 7, 'languages');
    expect(session.metadata.interview.covered).toContain('language');
  });
});

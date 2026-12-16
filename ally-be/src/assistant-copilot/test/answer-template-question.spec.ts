import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';

/**
 * RX1 H1: in the copilot's interview, an answer to a template question goes where the template
 * says (TemplateService.applySetupAnswer), as the setup steps put it, and the topic is marked
 * answered. Before, the interview had no such tool: answers went "where they fit".
 */
function setup(withTemplates = true) {
  const interview = { markAnswered: jest.fn(async () => undefined) };
  const templates = {
    applySetupAnswer: jest.fn(async () => ({
      facts: 0,
      lists: ['Free times', 'Booked sessions'],
      entries: 0,
      helpline: false,
      hours: false,
      exact_answers: 0,
      staged: false,
    })),
    setupQuestionOf: jest.fn(async () => ({
      ask: 'Can people book a session with you?',
      yes: "I'll add Free times and Booked sessions.",
    })),
  };
  const none = {} as never;
  const service = new AssistantCopilotToolsService(
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    none,
    undefined,
    interview as never,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    (withTemplates ? templates : undefined) as never,
  );
  return { service, interview, templates };
}

const ctx = {
  chatbotId: 'bot',
  sessionId: 's1',
  userId: 5,
  creatorUserId: 5,
  messageId: 'm1',
  sideCalls: 0,
  interview: true,
  personWords: 'Yes, people can book a session. Call us on 0731-4091122.',
};

describe('answer_template_question', () => {
  it('is offered in the interview only', () => {
    const { service } = setup();
    const names = (interview: boolean) =>
      service.definitions({ interview }).map((d) => d.name);
    expect(names(true)).toContain('answer_template_question');
    expect(names(false)).not.toContain('answer_template_question');
    expect(
      setup(false)
        .service.definitions({ interview: true })
        .map((d) => d.name),
    ).not.toContain('answer_template_question');
  });

  it('applies the answer as setup does, with the author’s words, and marks the topic answered', async () => {
    const { service, interview, templates } = setup();
    const out = await service.execute(
      'answer_template_question',
      { key: 'template:books', answer: true },
      ctx,
    );
    expect(templates.applySetupAnswer).toHaveBeenCalledWith(
      'bot',
      'books',
      true,
      { userId: 5, personWords: ctx.personWords },
    );
    expect(interview.markAnswered).toHaveBeenCalledWith(
      'bot',
      5,
      'template:books',
    );
    expect(out.modelResult).toMatchObject({
      ok: true,
      key: 'books',
      lists: ['Free times', 'Booked sessions'],
    });
  });

  it('saves nothing without an answer, or outside the interview', async () => {
    const { service, templates } = setup();
    expect(
      (
        await service.execute(
          'answer_template_question',
          { key: 'hours', answer: '' },
          ctx,
        )
      ).modelResult,
    ).toMatchObject({ ok: false, error: 'no_answer' });
    expect(
      (
        await service.execute(
          'answer_template_question',
          { key: 'hours', answer: 'Mon–Sat 10am–7pm' },
          { ...ctx, interview: false },
        )
      ).modelResult,
    ).toMatchObject({ ok: false, error: 'no_interview' });
    expect(templates.applySetupAnswer).not.toHaveBeenCalled();
  });

  it('hands a refusal back in its own words, and leaves the topic open', async () => {
    const { service, interview, templates } = setup();
    templates.applySetupAnswer.mockRejectedValueOnce(
      Object.assign(new Error('x'), {
        response: { message: 'Only an Editor can.' },
      }),
    );
    const out = await service.execute(
      'answer_template_question',
      { key: 'books', answer: true },
      ctx,
    );
    expect(out.modelResult).toEqual({
      ok: false,
      error: 'not_saved',
      message: 'Only an Editor can.',
    });
    expect(interview.markAnswered).not.toHaveBeenCalled();
  });

  // FIX-14DEC (UI10): the answer gets a card in the panel, like a changed setting.
  it('shows the saved answer as a card: the question, the answer, what a yes adds, no Undo', async () => {
    const { service } = setup();
    const out = await service.execute(
      'answer_template_question',
      { key: 'books', answer: true },
      ctx,
    );
    expect(out.events).toEqual([
      {
        event: 'change',
        data: expect.objectContaining({
          field: 'template:books',
          label: 'Can people book a session with you?',
          after: 'Yes',
          area: 'answer',
          summary: 'Saved your answer: Can people book a session with you?',
          note: "I'll add Free times and Booked sessions.",
          undoable: false,
        }),
      },
    ]);
    const text = await service.execute(
      'answer_template_question',
      { key: 'books', answer: ['Mon', 'Wed'] },
      ctx,
    );
    expect(text.events?.[0].data).toMatchObject({ after: 'Mon, Wed' });
    expect(text.events?.[0].data).not.toHaveProperty('note');
  });
});

describe('answer_template_question: a key the example does not have (FX15 F8)', () => {
  it('is the model’s mistake, and says to save other answers with change_setting', async () => {
    const { service, templates } = setup();
    // Seen in the donors run: the own-rules answer sent as key "rules", five times.
    templates.applySetupAnswer.mockRejectedValueOnce({
      response: {
        errorCode: 'unknown_question',
        message: 'That question isn’t in this example.',
      },
    } as never);
    const out = await service.execute(
      'answer_template_question',
      { key: 'rules', answer: 'Never accept cash.' },
      ctx,
    );
    expect(out.modelResult).toMatchObject({
      ok: false,
      error: 'unknown_question',
    });
    expect(String(out.modelResult.message)).toContain('change_setting');
  });
});

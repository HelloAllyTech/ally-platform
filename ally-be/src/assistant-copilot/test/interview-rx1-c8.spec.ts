/**
 * RX1 C8: the copilot interview re-asked answers, skipped essentials, jumped between topics,
 * stalled after an upload, recommended English only, dropped the template's instruction lines and
 * duplicated exact answers. Each block below is one finding.
 */
import { AssistantCopilotInterviewService } from '../service/assistant-copilot-interview.service';
import {
  AssistantCopilotToolsService,
  sameExactAnswer,
  withKeptLines,
} from '../service/assistant-copilot-tools.service';
import { exactAnswersLine } from '../service/assistant-copilot-orchestrator.service';
import { ConfirmRequired } from '../service/config-registry.service';
import { configField } from '../config/config-fields';
import {
  FIRST_DRAFT_LINE,
  computeInterviewState,
  emptyInterviewMeta,
  InterviewMeta,
  questionProblem,
  renderInterviewBlock,
  templateAnswerFound,
} from '../util/interview-state.util';
import { withConfirmationWrites } from './session-writes.fixture';

const blank = {
  name: 'Your new Ally Chatbot 2911261',
  purposeNote: '',
  purpose: null,
  audience: '',
  languages: ['en'],
  tone: 'warm',
  introduction: '',
};

const scratch = (patch: Partial<InterviewMeta> = {}): InterviewMeta => ({
  ...emptyInterviewMeta('scratch', new Date('2026-12-01T00:00:00Z')),
  ...patch,
});

const helplineQuestions = [
  {
    key: 'helpline',
    ask: 'What’s your helpline phone number?',
    kind: 'phone',
    fills: [{ to: 'helpline' }, { to: 'fact' }],
  },
  {
    key: 'hours',
    ask: 'When is it open?',
    kind: 'text',
    fills: [{ to: 'fact' }],
  },
  {
    key: 'not_covered',
    ask: 'Is there anything your helpline doesn’t cover?',
    kind: 'long_text',
    fills: [{ to: 'fact' }],
  },
  {
    key: 'languages',
    ask: 'Which languages do the people you serve write in?',
    kind: 'choices',
    fills: [{ to: 'languages' }],
  },
];

describe('RX1 C8a: answers already given are not asked again', () => {
  it('a topic on the waiting first-draft card is not NEXT, and asking it is refused', () => {
    const values = { ...blank, purposeNote: 'Support for students' };
    const state = computeInterviewState({
      values,
      hasSources: false,
      meta: scratch(),
      proposed: { audience: 'College students', name: 'Sahara' },
    });
    expect(state.essentials.find((e) => e.id === 'name')).toMatchObject({
      done: false,
      proposed: true,
    });
    expect(state.next?.id).toBe('language');
    expect(questionProblem(state, 'name')).toContain('change card');
    const block = renderInterviewBlock(state, values, { draftWaiting: true });
    expect(block).toContain('name (Name): on the waiting card');
    expect(block).toContain('NEXT: ask about "language"');
  });

  it('when everything open is on the card, it asks for the Approve instead of a question', () => {
    const values = { ...blank, purposeNote: 'Support for students' };
    const state = computeInterviewState({
      values,
      hasSources: true,
      meta: scratch(),
      proposed: {
        audience: 'College students',
        name: 'Sahara',
        languages: ['en', 'hi'],
      },
    });
    expect(state.next).toBeNull();
    expect(state.waitingOnCard).toBe(true);
    expect(renderInterviewBlock(state, values)).toContain(
      'everything still open is on the change card',
    );
  });

  // FX15 B-C5: the centre's details as an exact answer marked the helpline asked, and the
  // number never reached the crisis replies.
  it('answers a helpline question only when the helpline is set', () => {
    const [phone] = helplineQuestions;
    const details = {
      exactAnswers: [
        {
          id: 'ea_1',
          question: 'What are your centre details?',
          answers: { en: 'Open 10 to 7. Call +91 22 2600 4455.' },
        },
      ],
    };
    expect(
      templateAnswerFound(phone, details, {
        languageAnswered: false,
        helplineSet: false,
      }),
    ).toBe(false);
    expect(
      templateAnswerFound(phone, details, {
        languageAnswered: false,
        helplineSet: true,
      }),
    ).toBe(true);
  });

  it('finds a template answer in the notes, the exact answers or how people reach a person', () => {
    const [phone, hours, notCovered, languages] = helplineQuestions;
    const none = { languageAnswered: false };
    expect(templateAnswerFound(phone, blank, none)).toBe(false);
    expect(
      templateAnswerFound(
        phone,
        {
          exactAnswers: [
            {
              id: 'ea_1',
              question: 'What is your helpline number?',
              answers: { en: 'Call +91 20 4860 2525.' },
            },
          ],
        },
        none,
      ),
    ).toBe(true);
    expect(
      templateAnswerFound(
        hours,
        { ownerNotes: 'We are open Monday to Saturday, 10am to 6pm.' },
        none,
      ),
    ).toBe(true);
    expect(
      templateAnswerFound(hours, { ownerNotes: 'We help students.' }, none),
    ).toBe(false);
    expect(
      templateAnswerFound(
        notCovered,
        {
          ownerNotes:
            'Is there anything your helpline doesn’t cover? Legal advice.',
        },
        none,
      ),
    ).toBe(true);
    expect(templateAnswerFound(languages, blank, none)).toBe(false);
    expect(
      templateAnswerFound(languages, blank, { languageAnswered: true }),
    ).toBe(true);
  });
});

describe('RX1 C8c: the questions go in order', () => {
  it('refuses an open Going-deeper topic that is not NEXT', () => {
    const values = {
      ...blank,
      purposeNote: 'x',
      audience: 'y',
      name: 'Sahara',
    };
    const state = computeInterviewState({
      values,
      hasSources: true,
      meta: scratch({ covered: ['language'] }),
    });
    expect(state.next?.id).toBe('tone');
    expect(questionProblem(state, 'tone')).toBeNull();
    expect(questionProblem(state, 'greeting')).toContain('in order');
    // The author asked to change it: then it is NEXT, and allowed.
    const revisit = computeInterviewState({
      values,
      hasSources: true,
      meta: scratch({ covered: ['language'], revisit: 'greeting' }),
    });
    expect(questionProblem(revisit, 'greeting')).toBeNull();
  });
});

describe('RX1 C8d: a document being read never stops the interview', () => {
  it('the block says so and asks NEXT in the same turn', () => {
    const values = { ...blank, purposeNote: 'x', audience: 'y', name: 'Z' };
    const state = computeInterviewState({
      values,
      hasSources: true,
      meta: scratch({ covered: ['language'] }),
      sourcesReading: 1,
    });
    expect(state.sourcesReading).toBe(1);
    const block = renderInterviewBlock(state, values);
    expect(block).toContain('1 document is still being read');
    expect(block).toContain('ask NEXT in the same turn');
  });
});

describe('RX1 C8f: the language recommendation follows who it serves', () => {
  it('the language NEXT line says to recommend every language their people write in', () => {
    const values = {
      ...blank,
      purposeNote: 'x',
      audience: 'Youth who write in Hindi, Hinglish and English',
      name: 'Z',
    };
    const state = computeInterviewState({
      values,
      hasSources: false,
      meta: scratch(),
    });
    expect(state.next?.id).toBe('language');
    const block = renderInterviewBlock(state, values);
    expect(block).toContain('every language they said their people write in');
  });
});

describe('RX1 C8g: the first draft keeps the instructions it has', () => {
  it('the first-draft line says to keep every line', () => {
    expect(FIRST_DRAFT_LINE).toContain('keep every line it already has');
  });

  it('puts back the lines a proposed instructions left out', () => {
    const current =
      'Reply in the language the person writes in: English, Hindi or Hinglish.\nBe brief.';
    expect(withKeptLines(current, 'Help students with exam stress.')).toBe(
      'Reply in the language the person writes in: English, Hindi or Hinglish.\nBe brief.\nHelp students with exam stress.',
    );
    expect(
      withKeptLines(current, '- be brief\nHelp students with exam stress.'),
    ).toBe(
      'Reply in the language the person writes in: English, Hindi or Hinglish.\n- be brief\nHelp students with exam stress.',
    );
    expect(withKeptLines('', 'New line.')).toBe('New line.');
  });
});

// ── the interview service ──

function interviewHarness(
  values: Record<string, unknown> = {},
  outline: { status: string }[] = [],
  extra: {
    install?: Record<string, unknown> | null;
    confirmations?: Record<string, unknown>;
  } = {},
) {
  const session = {
    id: 's1',
    metadata: { confirmations: extra.confirmations ?? {} } as Record<
      string,
      any
    >,
    lastMessageSeq: 0,
  };
  const fields = { ...blank, ...values };
  const templates = {
    byId: jest.fn(async () => ({
      template: { setup: helplineQuestions },
    })),
  };
  const service = new AssistantCopilotInterviewService(
    { assertMember: jest.fn(async () => ({})) } as never,
    {
      ensure: jest.fn(async () => session),
      ...withConfirmationWrites(
        jest.fn(async (_id: string, patch: object) => {
          session.metadata = { ...session.metadata, ...patch };
        }),
      ),
    } as never,
    { appendMessage: jest.fn() } as never,
    {
      snapshot: jest.fn(async () => ({
        fields: Object.entries(fields).map(([name, value]) => ({
          name,
          value,
        })),
      })),
    } as never,
    { outline: jest.fn(async () => outline) } as never,
    {
      findOne: jest.fn(async () =>
        extra.install === undefined
          ? { templateId: 'helpline', setupAnswers: {} }
          : extra.install,
      ),
    } as never,
    templates as never,
  );
  return { service, session };
}

describe('RX1 C8b: exact answers are not "something it knows"', () => {
  it('a phone saved as an exact answer leaves the knowledge essential open', async () => {
    const { service } = interviewHarness(
      {
        exactAnswers: [
          {
            id: 'ea_1',
            on: true,
            question: 'What is your number?',
            answers: { en: '+91 20 4860 2525' },
          },
        ],
      },
      [],
      { install: null },
    );
    await service.start('bot', 7, 'scratch');
    const state = await service.state('bot', 7);
    expect(state.essentials.find((e) => e.id === 'knowledge')?.done).toBe(
      false,
    );
  });

  it('a document being read counts as a source, and is reported as being read', async () => {
    const { service } = interviewHarness({}, [{ status: 'indexing' }], {
      install: null,
    });
    await service.start('bot', 7, 'scratch');
    const state = await service.state('bot', 7);
    expect(state.essentials.find((e) => e.id === 'knowledge')?.done).toBe(true);
    expect(state.sourcesReading).toBe(1);
  });
});

describe('RX1 C8a: a template start reads the answers the bot already holds', () => {
  it('the number and hours in its settings, and those on a waiting card, are not asked', async () => {
    const { service } = interviewHarness(
      {
        purposeNote: 'A helpline for students',
        audience: 'Students',
        name: 'Sahara',
        ownerNotes: 'Open Monday to Saturday, 10am to 6pm.',
      },
      [{ status: 'indexed' }],
      {
        confirmations: {
          c1: {
            id: 'c1',
            field: 'exactAnswers',
            after: [
              {
                id: 'ea_1',
                on: true,
                question: 'Helpline number?',
                answers: { en: '+91 20 4860 2525' },
              },
            ],
          },
        },
      },
    );
    await service.start('bot', 7, 'template');
    await service.markAnswered('bot', 7, 'language');
    const state = await service.state('bot', 7);
    const byKey = Object.fromEntries(
      state.templateQuestions.map((q) => [q.id, q]),
    );
    expect(byKey['template:hours'].done).toBe(true);
    // FX15 B-C5: an exact answer with the number, on a card or saved, never sets the helpline
    // every crisis reply gives, so the helpline question is still asked.
    expect(byKey['template:helpline'].done).toBe(false);
    expect(byKey['template:helpline'].proposed).toBeFalsy();
    expect(byKey['template:languages'].done).toBe(true);
    expect(state.next?.id).toBe('template:helpline');
  });
});

// ── the tools ──

function toolsHarness(
  list: unknown[],
  opts: {
    languages?: string[];
    passages?: { text: string; sourceTitle: string }[];
    draft?: jest.Mock;
    interview?: unknown;
  } = {},
) {
  const registry = {
    write: jest.fn(async (_bot: string, _field: string, value: unknown) => {
      throw new ConfirmRequired(
        configField('exactAnswers')!,
        list,
        value,
        true,
        'change',
      );
    }),
    read: jest.fn(async (_bot: string, field: string) =>
      field === 'exactAnswers'
        ? { value: list }
        : field === 'languages'
          ? { value: opts.languages ?? ['en'] }
          : { value: null },
    ),
    snapshot: jest.fn(),
  };
  const search = jest.fn(async () =>
    (opts.passages ?? []).map((p, n) => ({
      id: `c${n}`,
      sourceId: 'd1',
      chapter: null,
      chapterId: null,
      section: null,
      ...p,
    })),
  );
  const draft =
    opts.draft ??
    jest.fn(async () => ({
      wordings: [],
      answers: {
        hi: 'हेल्पलाइन 10 से 6 बजे तक।',
        'hi-latn': 'Helpline 10 se 6.',
      },
      dropped: 0,
    }));
  const service = new AssistantCopilotToolsService(
    registry as never,
    { history: jest.fn(async () => []) } as never,
    { outline: jest.fn(async () => []), search } as never,
    { notes: jest.fn(async () => []), addNote: jest.fn() } as never,
    {
      findOne: jest.fn(async () => ({ metadata: {} })),
      ...withConfirmationWrites(jest.fn()),
    } as never,
    {} as never,
    {} as never,
    { record: jest.fn() } as never,
    { complete: jest.fn() } as never,
    { getPromptByCode: jest.fn() } as never,
    undefined,
    opts.interview as never,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined, // templates (RX1 H1)
    { draft } as never,
  );
  const written = () => registry.write.mock.calls[0]?.[2] as any[];
  return { service, registry, written, draft, search };
}

const ctx = (personWords?: string) => ({
  chatbotId: 'bot',
  sessionId: 's1',
  userId: 5,
  creatorUserId: 1,
  messageId: 'm2',
  sideCalls: 0,
  ...(personWords !== undefined ? { personWords } : {}),
});

const hours = {
  id: 'ea_hours',
  question: 'What are your timings?',
  wordings: ['When are you open?'],
  answers: { en: 'Open 10 to 6.' },
  on: true,
};

describe('RX1 C8h: an exact answer it already has is changed, not copied', () => {
  it('finds the same or a near-same question', () => {
    expect(sameExactAnswer('what are your timings', [hours])?.id).toBe(
      'ea_hours',
    );
    expect(sameExactAnswer('When are you open?', [hours])?.id).toBe('ea_hours');
    expect(sameExactAnswer('What are your fees?', [hours])).toBeNull();
  });

  it('"add" of a question it has changes that one, with Hindi and Hinglish drafted', async () => {
    const t = toolsHarness([hours], { languages: ['en', 'hi', 'hi-Latn'] });
    await t.service.execute(
      'set_exact_answer',
      {
        action: 'add',
        question: 'What are your timings?',
        answer: 'Open 10 to 6, Monday to Saturday.',
      },
      ctx(),
    );
    const next = t.written();
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({
      id: 'ea_hours',
      question: 'What are your timings?',
      answers: {
        en: 'Open 10 to 6, Monday to Saturday.',
        hi: expect.any(String),
        'hi-latn': expect.any(String),
      },
    });
    expect(t.draft).toHaveBeenCalledWith(
      'bot',
      5,
      expect.objectContaining({ need: ['hi', 'hinglish'] }),
    );
  });

  it('an English-only bot gets no drafts', async () => {
    const t = toolsHarness([], { languages: ['en'] });
    await t.service.execute(
      'set_exact_answer',
      { action: 'add', question: 'Is there parking?', answer: 'Yes, free.' },
      ctx(),
    );
    expect(t.written()[0].answers).toEqual({ en: 'Yes, free.' });
    expect(t.draft).not.toHaveBeenCalled();
  });

  it('the live turn lists exact answers by id and question', () => {
    expect(exactAnswersLine([hours])).toBe(
      '[ea_hours] What are your timings? (en)',
    );
    expect(exactAnswersLine([])).toBe('(none)');
  });
});

describe('RX1 C8e: an answer taken from its own documents, quoted', () => {
  it('takes numbers one of its documents has, and quotes it on the card', async () => {
    const t = toolsHarness([], {
      passages: [
        {
          sourceTitle: 'Clinic leaflet',
          text: 'Welcome. We are open 10 to 6 on weekdays. Walk in any time.',
        },
      ],
    });
    const out = await t.service.execute(
      'set_exact_answer',
      {
        action: 'add',
        question: 'What are your timings?',
        answer: 'Open 10 to 6 on weekdays.',
      },
      ctx("It's all in the PDF, read it."),
    );
    expect(out.modelResult.error).toBeUndefined();
    expect(t.registry.write).toHaveBeenCalled();
    const card = (out.events ?? []).find((e: any) => e.event === 'confirm');
    expect(JSON.stringify(card?.data ?? out)).toContain(
      'From “Clinic leaflet”: “We are open 10 to 6 on weekdays.”',
    );
  });

  it('still refuses numbers neither the person nor its documents gave', async () => {
    const t = toolsHarness([], { passages: [] });
    const out = await t.service.execute(
      'set_exact_answer',
      {
        action: 'add',
        question: 'What are your fees?',
        answer: 'Rs 1,200 for 50 minutes.',
      },
      ctx('Add the fees.'),
    );
    expect(out.modelResult).toMatchObject({
      ok: false,
      error: 'facts_not_given',
    });
    expect(t.registry.write).not.toHaveBeenCalled();
  });
});

describe('RX1 C8g: propose_changes in the first draft keeps the template lines', () => {
  const build = (stage: string) => {
    const registry = {
      write: jest.fn(async (_bot: string, field: string, value: unknown) => {
        throw new ConfirmRequired(
          configField(field)!,
          null,
          value,
          false,
          'change',
        );
      }),
      read: jest.fn(async (_bot: string, field: string) => ({
        value:
          field === 'instructions'
            ? 'Reply in the language the person writes in: English, Hindi or Hinglish.'
            : null,
      })),
      snapshot: jest.fn(),
    };
    const service = new AssistantCopilotToolsService(
      registry as never,
      { history: jest.fn(async () => []) } as never,
      { outline: jest.fn(async () => []) } as never,
      { notes: jest.fn(async () => []), addNote: jest.fn() } as never,
      {
        findOne: jest.fn(async () => ({ metadata: {} })),
        ...withConfirmationWrites(jest.fn()),
      } as never,
      {} as never,
      {} as never,
      { record: jest.fn() } as never,
      { complete: jest.fn() } as never,
      { getPromptByCode: jest.fn() } as never,
      undefined,
      { snapshot: jest.fn(async () => ({ state: { stage } })) } as never,
    );
    return { service, registry };
  };
  const propose = (service: AssistantCopilotToolsService) =>
    service.execute(
      'propose_changes',
      {
        title: 'First draft',
        changes: [
          { field: 'instructions', value: 'Help students with exam stress.' },
        ],
      },
      { ...ctx(), interview: true },
    );

  it('while the essentials are asked, the current lines stay on the card', async () => {
    const t = build('essentials');
    await propose(t.service);
    expect(t.registry.write.mock.calls[0][2]).toBe(
      'Reply in the language the person writes in: English, Hindi or Hinglish.\nHelp students with exam stress.',
    );
  });

  it('after the first draft, an instructions change stands as proposed', async () => {
    const t = build('deeper');
    await propose(t.service);
    expect(t.registry.write.mock.calls[0][2]).toBe(
      'Help students with exam stress.',
    );
  });
});

// FIX-14DEC (P11): in the 14 Dec test the interview saved the helpline number as an exact answer,
// so crisis replies never gave it; the template's own question puts it there.
describe('a helpline number in a template interview', () => {
  const interview = (done: boolean) => ({
    state: jest.fn(async () => ({
      templateQuestions: [
        {
          id: 'template:helpline',
          label: 'Helpline',
          stage: 'template',
          done,
          later: false,
          skipped: false,
        },
      ],
    })),
  });
  const run = (t: ReturnType<typeof toolsHarness>, answer: string) =>
    t.service.execute(
      'set_exact_answer',
      { action: 'add', question: 'What is your helpline number?', answer },
      { ...ctx(), interview: true } as never,
    );

  // FX15 B-C5: refusing the whole answer lost the rest of the owner's details.
  it('saves the answer, and says the number also goes in the template’s question', async () => {
    const t = toolsHarness([], { interview: interview(false) });
    const out = await run(t, 'Call +91 361 245 7800, Mon-Sat 9am-7pm.');
    expect(t.registry.write).toHaveBeenCalled();
    expect(out.modelResult.ok).not.toBe(false);
    expect(String(out.modelResult.also)).toContain('answer_template_question');
  });

  it('once that question is answered, an exact answer says nothing more', async () => {
    const t = toolsHarness([], { interview: interview(true) });
    const out = await run(t, 'Call +91 361 245 7800.');
    expect(t.registry.write).toHaveBeenCalled();
    expect(out.modelResult.also).toBeUndefined();
  });

  it('an answer without a number is never sent back', async () => {
    const t = toolsHarness([], { interview: interview(false) });
    await run(t, 'Open 10 to 6, Monday to Saturday.');
    expect(t.registry.write).toHaveBeenCalled();
  });
});

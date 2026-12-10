import { ExecutionManager } from '../../common/execution/execution-manager';
import { templateById } from '../../chatbot/templates/templates';
import { TEMPLATE_KNOWLEDGE_TAG } from '../../knowledge-base/constants/template-knowledge';
import { BotDraftService } from '../service/bot-draft.service';
import {
  LIBRARY_TEMPLATES,
  libraryTemplateById,
} from '../templates/library-templates';
import {
  chosenLanguages,
  LibraryTemplateService,
} from '../templates/library-template.service';

function blankDraft(over: Record<string, unknown> = {}) {
  return {
    id: 'draft-1',
    chatbotId: 'bot-1',
    blank: true,
    source: {},
    events: [],
    industry: null,
    draftConfig: BotDraftService.defaultDraft('Your assistant'),
    ...over,
  } as never;
}

function harness(row: { installed?: boolean; documents?: boolean } = {}) {
  let current = blankDraft() as Record<string, unknown>;
  const drafts = {
    touch: jest.fn(async () => undefined),
    update: jest.fn(async (d: object, patch: object) => {
      current = { ...d, ...patch };
      return current;
    }),
    setSafety: jest.fn(async (d: object) => d),
    addKnowledgeDocument: jest.fn(async () => undefined),
    attachDocument: jest.fn(async () => undefined),
    findById: jest.fn(async () => current),
  };
  const templates = {
    installOnDraft: jest.fn(async (d: object) => ({
      draft: d,
      result: { added: ['Callback requests'], skipped: [] },
    })),
  };
  let n = 0;
  const knowledge = {
    createForChatbot: jest.fn(async () => ({ id: `doc-${++n}` })),
  };
  const saved: unknown[] = [];
  const repo = {
    create: (v: unknown) => v,
    save: jest.fn(async (v: unknown) => saved.push(v)),
  };
  const dataSource = {
    query: jest.fn(async (sql: string) =>
      sql.includes('EXISTS')
        ? [{ installed: !!row.installed, documents: !!row.documents }]
        : [{ pending: 3 }],
    ),
    getRepository: () => repo,
  };
  const service = new LibraryTemplateService(
    drafts as never,
    templates as never,
    knowledge as never,
    dataSource as never,
  );
  const ctx = (over: Record<string, unknown> = {}) => ({
    draft: blankDraft(over),
    chatbot: { id: 'bot-1' } as never,
    live: false,
  });
  return { service, drafts, templates, knowledge, saved, ctx };
}

describe('Ally template chatbots', () => {
  beforeEach(() =>
    jest.spyOn(ExecutionManager, 'getUserId').mockReturnValue('7' as never),
  );
  afterEach(() => jest.restoreAllMocks());

  it('has sixteen templates, each built on a real use-case template and with knowledge', () => {
    // Clinic front desk went with the business templates (Dec 2026).
    expect(LIBRARY_TEMPLATES.map((t) => t.id)).toEqual([
      'lib-helpline-front-door',
      'lib-community-information',
      'lib-wellbeing-pulse',
      // NP1
      'lib-support-groups',
      'lib-family-carers',
      'lib-waiting-list',
      'lib-workshops-events',
      'lib-partners-funders',
      // The single-session templates (SSI).
      'lib-ssi-small-steps',
      'lib-ssi-you-can-change',
      'lib-ssi-be-kind',
      'lib-ssi-worried-child',
      'lib-ssi-session-prep',
      'lib-ssi-stress-can-help',
      'lib-ssi-values',
      'lib-ssi-reaching-out',
    ]);
    for (const t of LIBRARY_TEMPLATES) {
      expect(templateById(t.base)).toBeDefined();
      expect(t.documents.length).toBeGreaterThan(0);
      expect(t.rules.length).toBeLessThanOrEqual(20);
      // No country's helpline numbers in the defaults (R6).
      const all = JSON.stringify(t);
      expect(all).not.toMatch(/\b(112|988|999|911|14416|Tele-?MANAS)\b/i);
    }
  });

  it('a card carries its base’s note as served (a published version counts), and its own documents', async () => {
    const h = harness();
    const about = { what: 'What it is.', evidence: 'guidance' };
    const helpline = templateById('helpline')!;
    (h.templates as unknown as { served: jest.Mock }).served = jest
      .fn()
      .mockResolvedValue([{ ...helpline, about }]);
    const { templates } = await h.service.catalogue();
    const card = templates.find((t) => t.id === 'lib-helpline-front-door')!;
    expect(card.about).toEqual(about);
    expect(card.documents.length).toBeGreaterThan(0);
    expect(card.documents.every((d) => Object.keys(d).join() === 'title')).toBe(
      true,
    );
    // A base with no note sends none.
    expect(
      templates.find((t) => t.id === 'lib-community-information')!.about,
    ).toBeNull();
  });

  it('offers setup questions as form fields, with the name first', () => {
    const h = harness();
    const card = h.service.card(
      libraryTemplateById('lib-helpline-front-door')!,
    );
    expect(card.fields[0]).toMatchObject({ key: 'name', required: true });
    expect(card.fields.map((f) => f.key)).toEqual(
      expect.arrayContaining(['helpline']),
    );
  });

  it('applies to a blank chatbot: persona, rules and knowledge copied, indexing reported', async () => {
    const h = harness();
    const result = await h.service.apply(h.ctx(), 'lib-helpline-front-door', {
      name: 'Calm Line',
      helpline: '0123 456 789, 24 hours',
    });
    expect(result.applied).toBe(true);
    expect(result.sourcesIndexing).toBe(3);
    expect(h.templates.installOnDraft).toHaveBeenCalledWith(
      expect.anything(),
      'helpline',
      { helpline: '0123 456 789, 24 hours' },
      { starterDocuments: false },
    );
    const config = (
      result.draft as unknown as { draftConfig: Record<string, unknown> }
    ).draftConfig;
    expect(config.name).toBe('Calm Line');
    expect(String(config.instructions)).toContain('Calm Line');
    expect(config.extraNever).toEqual(
      expect.arrayContaining([
        "Don't give advice about medicines, diagnoses or treatment.",
      ]),
    );
    // Each document is the chatbot's own, tagged so its first indexing is Ally's cost.
    expect(h.knowledge.createForChatbot).toHaveBeenCalledTimes(3);
    for (const call of h.knowledge.createForChatbot.mock.calls as unknown[][]) {
      expect(call[0]).toBe('bot-1');
      expect((call[1] as { tags: string[] }).tags).toContain(
        TEMPLATE_KNOWLEDGE_TAG,
      );
    }
    expect(h.drafts.attachDocument).toHaveBeenCalledTimes(3);
    expect(h.saved).toEqual([
      expect.objectContaining({
        templateId: 'lib-helpline-front-door',
        templateVersion: 1,
        templateKind: 'library',
      }),
    ]);
    expect(h.drafts.touch).toHaveBeenCalledWith('draft-1');
  });

  it.each([
    ['a chatbot not created blank', { blank: false }, {}],
    [
      'one already set up from a template',
      { source: { template: { id: 'x' } } },
      {},
    ],
    ['one with an edit', { events: [{ kind: 'patch' }] }, {}],
    ['one with documents', {}, { documents: true }],
    ['one with a template installed', {}, { installed: true }],
  ])('refuses %s with not_blank', async (_label, over, row) => {
    const h = harness(row);
    await expect(
      h.service.apply(h.ctx(over), 'lib-helpline-front-door', {}),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'not_blank' }),
    });
    expect(h.knowledge.createForChatbot).not.toHaveBeenCalled();
    expect(h.templates.installOnDraft).not.toHaveBeenCalled();
  });

  it('refuses a live chatbot with not_blank', async () => {
    const h = harness();
    await expect(
      h.service.apply(
        { ...h.ctx(), live: true },
        'lib-helpline-front-door',
        {},
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'not_blank' }),
    });
  });

  it('refuses an unknown template', async () => {
    const h = harness();
    await expect(h.service.apply(h.ctx(), 'nope', {})).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'unknown_template' }),
    });
  });

  it('WP1: sets up Team wellbeing pulse with its tips, privacy note and help, in English and Hindi', async () => {
    const h = harness();
    const t = libraryTemplateById('lib-wellbeing-pulse')!;
    expect(t.pack).toBe(templateById('wellbeing_pulse')!.pack);
    expect(t.documents.map((d) => d.title)).toEqual([
      'Self-help tips',
      'How check-ins work',
      'Privacy: who sees your answers',
      'Getting help',
    ]);
    // Every tip is one small action: a short line, never a medicine or a diagnosis.
    const tips = t.documents[0].text
      .split('\n')
      .filter((line) => line.startsWith('- '));
    expect(tips.length).toBeGreaterThanOrEqual(15);
    for (const tip of tips) {
      expect(tip.split(/\s+/).length).toBeLessThanOrEqual(60);
      expect(tip).not.toMatch(/\b(tablet|pill|medicine|dose|mg|diagnos)/i);
    }

    const result = await h.service.apply(h.ctx(), 'lib-wellbeing-pulse', {
      name: 'Sahyog Field Team',
      helpline: '1800 123 4567',
    });
    expect(result.applied).toBe(true);
    expect(h.templates.installOnDraft).toHaveBeenCalledWith(
      expect.anything(),
      'wellbeing_pulse',
      { helpline: '1800 123 4567' },
      { starterDocuments: false },
    );
    const config = (
      result.draft as unknown as { draftConfig: Record<string, unknown> }
    ).draftConfig;
    expect(String(config.instructions)).toContain('Sahyog Field Team');
    expect(String(config.instructions)).toMatch(/not a counsellor/);
    expect(config.languages).toEqual(['en', 'hi']);
    expect(config.extraNever).toEqual(
      expect.arrayContaining([
        "Don't discuss, judge or label a colleague, a manager or anyone else by name.",
      ]),
    );
    expect(h.knowledge.createForChatbot).toHaveBeenCalledTimes(4);
    const texts = (h.knowledge.createForChatbot.mock.calls as unknown[][]).map(
      (call) => (call[1] as { text: string }).text,
    );
    // The organisation's name goes in; no other organisation's name or number is left behind.
    expect(texts.join('\n')).toContain('Sahyog Field Team');
    expect(texts.join('\n')).not.toContain('[Organisation name]');
  });

  describe('NP1: five more starting points for non-profits', () => {
    const NP1: [string, string, string[]][] = [
      [
        'lib-support-groups',
        'support_groups',
        [
          'Our support groups',
          'Your first meeting',
          'Group agreements and privacy',
          'Getting help between meetings',
        ],
      ],
      [
        'lib-family-carers',
        'carers',
        [
          'Supporting someone you care about',
          'When you are worried about their safety',
          'Looking after yourself as a carer',
          'Our support for families and carers',
        ],
      ],
      [
        'lib-waiting-list',
        'waitlist',
        [
          'Getting a first appointment',
          'The waiting list',
          'Support while you wait',
        ],
      ],
      [
        'lib-workshops-events',
        'workshops',
        [
          'About our events',
          'Registering and cancelling',
          'Getting there and accessibility',
        ],
      ],
      [
        'lib-partners-funders',
        'partners',
        [
          'About us and our impact',
          'Ways to partner with us',
          'Registrations and reports',
        ],
      ],
    ];

    it.each(NP1)(
      '%s sits on %s, with its documents and a pack never weaker than its base',
      (id, base, titles) => {
        const t = libraryTemplateById(id)!;
        expect(t.base).toBe(base);
        expect(t.documents.map((d) => d.title)).toEqual(titles);
        const basePack = templateById(base)!.pack;
        if (basePack) expect(t.pack).toBe(basePack);
        expect(t.persona.instructions).toContain('{name}');
        expect(t.persona.greeting).toContain('{name}');
        expect(t.suggestedQuestions.length).toBeGreaterThanOrEqual(3);
      },
    );

    it.each(NP1)(
      '%s applies to a blank chatbot with its name in every document',
      async (id, base, titles) => {
        const h = harness();
        const result = await h.service.apply(h.ctx(), id, {
          name: 'Saathi Trust',
        });
        expect(result.applied).toBe(true);
        expect(h.templates.installOnDraft).toHaveBeenCalledWith(
          expect.anything(),
          base,
          {},
          { starterDocuments: false },
        );
        const config = (
          result.draft as unknown as { draftConfig: Record<string, unknown> }
        ).draftConfig;
        expect(String(config.instructions)).toContain('Saathi Trust');
        expect(String(config.introduction)).toContain('Saathi Trust');
        expect(h.knowledge.createForChatbot).toHaveBeenCalledTimes(
          titles.length,
        );
        const texts = (
          h.knowledge.createForChatbot.mock.calls as unknown[][]
        ).map((call) => (call[1] as { text: string }).text);
        expect(texts.join('\n')).not.toContain('[Organisation name]');
      },
    );

    it('the mental-health ones never ask why, diagnose or advise on medicines', () => {
      for (const id of [
        'lib-support-groups',
        'lib-family-carers',
        'lib-waiting-list',
      ]) {
        const t = libraryTemplateById(id)!;
        expect(t.pack).toBe('mental_health');
        const rules = t.rules.join('\n');
        expect(rules).toMatch(/diagnos/i);
        expect(rules).toMatch(/medicines/);
        // Their safety pages point to findahelpline.com, never a country's number (R6).
        expect(t.documents.map((d) => d.text).join('\n')).toContain(
          'findahelpline.com',
        );
      }
      expect(
        libraryTemplateById('lib-support-groups')!.rules.join(' '),
      ).toMatch(/why they want to join/);
      expect(libraryTemplateById('lib-waiting-list')!.rules.join(' ')).toMatch(
        /why they want help/,
      );
    });

    it('Partners and funders never invent figures, bank details or a commitment', () => {
      const t = libraryTemplateById('lib-partners-funders')!;
      expect(t.persona.instructions).toMatch(/Never invent a figure/);
      expect(t.rules.join(' ')).toMatch(/bank details/);
      expect(t.rules.join(' ')).toMatch(/the team decides/);
    });
  });

  describe('single-session templates (SSI)', () => {
    const SSI = LIBRARY_TEMPLATES.filter((t) => t.id.startsWith('lib-ssi-'));
    /** A guide's steps, in order: "Step 1. Welcome" … */
    const stepsOf = (text: string) =>
      text.split('\n').filter((line) => /^Step \d+\./.test(line));

    it('keep the pack of their base, and say first that they are an automated assistant', () => {
      expect(SSI).toHaveLength(8);
      for (const t of SSI) {
        expect(t.base.startsWith('ssi_')).toBe(true);
        expect(t.pack).toBe(templateById(t.base)!.pack);
        expect(t.persona.greeting).toMatch(/automated bot/);
        expect(t.persona.instructions).toMatch(/automated bot/);
        expect(t.persona.instructions).toMatch(/one step at a time/);
        expect(t.persona.greeting.length).toBeLessThanOrEqual(600);
        expect(t.rules).toEqual(
          expect.arrayContaining([
            "Don't diagnose, or say someone has a condition.",
            "Don't give a step, an idea or a fact that isn't in the session guide.",
          ]),
        );
      }
    });

    it('each has one guide: numbered steps in order, a welcome first and a safety step last', () => {
      for (const t of SSI) {
        const guides = t.documents.filter((d) => /guide/i.test(d.title));
        expect(guides).toHaveLength(1);
        const steps = stepsOf(guides[0].text);
        expect(steps.length).toBeGreaterThanOrEqual(7);
        expect(steps.length).toBeLessThanOrEqual(10);
        steps.forEach((step, i) => expect(step).toMatch(`Step ${i + 1}.`));
        expect(steps[0]).toMatch(/Welcome/);
        expect(steps[steps.length - 1]).toMatch(/\(safety step\)/);
        // Clinical sign-off is asked for at the top of every guide.
        expect(guides[0].text).toMatch(/clinical reviewer/);
        // The guide's last step closes the session: no open-ended chatting on.
        expect(guides[0].text.trim()).toMatch(/Then end( the session)?\.$/);
      }
    });

    it('rate before and after, and spend the most time on the plan (the part with the most evidence)', () => {
      for (const t of SSI.filter((x) => x.id !== 'lib-ssi-session-prep')) {
        const guide = t.documents.find((d) => /guide/i.test(d.title))!.text;
        const steps = stepsOf(guide);
        expect(steps[1]).toMatch(/Where you are now/);
        expect(steps[steps.length - 2]).toMatch(/Where you are now/);
        expect(guide).toMatch(/\(the most important step: take your time\)/);
        // Example stories are marked as examples, for the owner to replace with real ones.
        expect(guide).toMatch(/These are examples:/);
        expect(guide).toMatch(/with their permission\.\]/);
      }
    });

    it('never name a medicine, a diagnosis or a country’s number, and never call it therapy', () => {
      for (const t of SSI) {
        // Every document: no country's number. The guides: no medicine, diagnosis or condition
        // (the About note may say the assistant doesn't diagnose or advise on medicines).
        for (const d of t.documents) {
          expect(d.text).not.toMatch(
            /\b(112|988|999|911|14416|Tele-?MANAS)\b/i,
          );
        }
        for (const d of t.documents.filter((x) => /guide/i.test(x.title))) {
          expect(d.text).not.toMatch(
            /\b(tablet|pill|medicine|medication|dose|mg|diagnos(is|e|ed))\b/i,
          );
          expect(d.text).not.toMatch(
            /\b(depression|anxiety disorder|disorder)\b/i,
          );
        }
        const about = t.documents.find((d) => d.title === 'About this session');
        if (about)
          expect(about.text).toMatch(/It is not therapy or counselling/);
      }
    });

    it('never asks a student for their number, name or school', () => {
      const t = libraryTemplateById('lib-ssi-you-can-change')!;
      expect(t.persona.greeting).toMatch(
        /don't share your full name, phone number/,
      );
      expect(t.rules).toContain(
        "Don't ask for, or keep, a student's full name, phone number, address or school.",
      );
      expect(templateById(t.base)!.lists.map((l) => l.key)).toEqual([
        'support_contacts',
      ]);
    });

    it('keeps the stress session to stress that helps: long or overwhelming stress goes to a person', () => {
      const t = libraryTemplateById('lib-ssi-stress-can-help')!;
      const guide = t.documents.find((d) => /guide/i.test(d.title))!.text;
      expect(guide).toMatch(
        /Stress that goes on for weeks, or that feels like too much, is different/,
      );
      expect(t.rules).toContain(
        "Don't ask for, or keep, a student's full name, phone number, address or school.",
      );
      // In the trials the two ideas helped together, not alone: the guide teaches both.
      expect(guide).toMatch(/Put the two ideas together/);
    });

    it('offers the help-seeking session a first message to send, and a call only on request', () => {
      const t = libraryTemplateById('lib-ssi-reaching-out')!;
      const guide = t.documents.find((d) => /guide/i.test(d.title))!.text;
      expect(guide).toMatch(/What will you say first\?/);
      expect(templateById(t.base)!.lists.map((l) => l.key)).toContain(
        'callback_requests',
      );
      expect(t.rules).toContain("Don't ask why someone wants help.");
    });

    it('sets up Small steps as a guided session: its about note and help, over its base', async () => {
      const h = harness();
      const result = await h.service.apply(h.ctx(), 'lib-ssi-small-steps', {
        name: 'Saathi Collective',
        helpline: '1800 123 4567',
      });
      expect(result.applied).toBe(true);
      expect(h.templates.installOnDraft).toHaveBeenCalledWith(
        expect.anything(),
        'ssi_small_steps',
        { helpline: '1800 123 4567' },
        { starterDocuments: false },
      );
      const config = (
        result.draft as unknown as { draftConfig: Record<string, unknown> }
      ).draftConfig;
      expect(String(config.instructions)).toContain('Saathi Collective');
      expect(String(config.introduction)).toMatch(/automated bot/);
      // SS1 (live): the session script is the guide, so the step-guide document is not created.
      expect(h.knowledge.createForChatbot).toHaveBeenCalledTimes(2);
      const calls = h.knowledge.createForChatbot.mock.calls as unknown[][];
      const titles = calls.map((call) => (call[1] as { title: string }).title);
      expect(titles.some((t) => /^Session guide\b/.test(t))).toBe(false);
      const texts = calls.map((call) => (call[1] as { text: string }).text);
      expect(texts.join('\n')).toContain('Saathi Collective');
      expect(texts.join('\n')).not.toContain('[Organisation name]');
    });
  });

  it('keeps languages a setup answer chose, else uses the template’s', () => {
    expect(chosenLanguages(['en'], ['en', 'hi'])).toEqual(['en', 'hi']);
    expect(chosenLanguages(['ta', 'en'], ['en'])).toEqual(['ta', 'en']);
  });
});

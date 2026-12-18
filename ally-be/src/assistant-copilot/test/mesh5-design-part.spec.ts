import { AssistantCopilotActionsService } from '../service/assistant-copilot-actions.service';

const LIST_PART = {
  kind: 'list',
  title: 'Waitlist',
  description: 'People waiting for a place in the Saturday group.',
  body: {
    lists: [
      {
        key: 'waitlist',
        name: 'Waitlist',
        fields: [{ key: 'name', label: 'Name', type: 'text' }],
      },
    ],
  },
};

function setup(opts: { clash?: boolean; live?: boolean } = {}) {
  const access = { assert: jest.fn(async () => undefined) };
  const ctx = {
    live: opts.live ?? true,
    chatbot: { id: 'bot', persona: { languages: ['en', 'hi'] } },
    draft: { draftConfig: {} },
  };
  const workingCopy = { forChatbot: jest.fn(async () => ctx) };
  const shelfAdd = {
    botHas: jest.fn(async () => ({
      lists: new Set(opts.clash ? ['waitlist'] : []),
      rules: new Set<string>(),
      session: false,
      questions: new Set<string>(),
    })),
    addPart: jest.fn(async () => ({
      status: opts.live === false ? 'added' : 'waiting',
      title: 'Waitlist',
      useId: null,
    })),
  };
  const u = undefined;
  const actions = new AssistantCopilotActionsService(
    access as never,
    u,
    u,
    u,
    u,
    u,
    workingCopy as never,
    u,
    u,
    u,
    u,
    u,
    shelfAdd as never,
  );
  return { actions, shelfAdd, access, ctx };
}

describe('MESH5: the designer’s card (design_part)', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    Object.assign(process.env, {
      MESH_SHELF_ENABLED: 'true',
      MESH_RECIPE_ENABLED: 'true',
      MESH_WALLET_ENABLED: 'true',
      MESH_COPILOT_MODELS_ENABLED: 'true',
      MESH_DESIGNER_ENABLED: 'true',
    });
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it('is offered only while the designer is on', () => {
    expect(
      setup()
        .actions.definitions()
        .map((d) => d.name),
    ).toContain('design_part');
    process.env.MESH_DESIGNER_ENABLED = 'false';
    expect(
      setup()
        .actions.definitions()
        .map((d) => d.name),
    ).not.toContain('design_part');
  });

  it('a good part becomes one change card, in the bot’s languages; nothing is written', async () => {
    const t = setup();
    const out = await t.actions.propose(
      'design_part',
      LIST_PART,
      'bot',
      1,
      'Make me a waitlist',
    );
    expect(out).toMatchObject({
      ok: true,
      card: {
        field: 'shelfPart',
        kind: 'change',
        action: {
          tool: 'design_part',
          op: 'add',
          args: { part: { languages: ['en', 'hi'] } },
        },
      },
    });
    expect(t.shelfAdd.addPart).not.toHaveBeenCalled();
  });

  it.each([
    ['en', 'Change the crisis reply to say call us', 'designer_crisis_text'],
    ['hi', 'हर बुकिंग पर मैनेजर को मैसेज भेजो', 'designer_sends'],
    [
      'hi-latn',
      'hamari website call karke price lao, api se',
      'designer_outside',
    ],
  ])(
    '%s: a forbidden ask gets the fixed line in that language, never a card',
    async (_l, words, reason) => {
      const out = await setup().actions.propose(
        'design_part',
        LIST_PART,
        'bot',
        1,
        words,
      );
      expect(out).toMatchObject({ ok: false, refuseLine: { reason } });
    },
  );

  it('a part that breaks the schema goes back to the Copilot, never a card', async () => {
    const out = await setup().actions.propose(
      'design_part',
      { ...LIST_PART, body: { lists: [{ key: 'w', name: 'W', fields: [] }] } },
      'bot',
      1,
      'Make me a list',
    );
    expect(out).toMatchObject({ ok: false, error: 'invalid_part' });
  });

  it('a name already on the bot is shown, not merged', async () => {
    const out = await setup({ clash: true }).actions.propose(
      'design_part',
      LIST_PART,
      'bot',
      1,
      'list',
    );
    expect(out).toMatchObject({ ok: false, error: 'name_taken' });
  });

  it('Approve adds it through the shelf’s path: on a live bot it waits for Publish', async () => {
    const t = setup();
    const proposal = await t.actions.propose(
      'design_part',
      LIST_PART,
      'bot',
      1,
      'Make me a waitlist',
    );
    if (!proposal.ok) throw new Error('expected a card');
    const done = await t.actions.apply('bot', proposal.card.action, 1);
    expect(t.shelfAdd.addPart).toHaveBeenCalledWith(
      t.ctx,
      expect.objectContaining({ title: 'Waitlist' }),
      [],
      {},
      { partId: null, version: null, userId: 1 },
    );
    expect(done).toEqual({
      summary: 'Added the part "Waitlist"',
      staged: true,
    });
  });

  it('Approve refuses once the designer is switched off', async () => {
    const t = setup();
    const proposal = await t.actions.propose(
      'design_part',
      LIST_PART,
      'bot',
      1,
      'Make me a waitlist',
    );
    if (!proposal.ok) throw new Error('expected a card');
    process.env.MESH_DESIGNER_ENABLED = 'false';
    await expect(
      t.actions.apply('bot', proposal.card.action, 1),
    ).rejects.toThrow();
    expect(t.shelfAdd.addPart).not.toHaveBeenCalled();
  });
});

import { ExecutionManager } from '../../../common/execution/execution-manager';
import { TEMPLATES } from '../../../chatbot/templates/templates';
import { BotDraftService } from '../../service/bot-draft.service';
import { LIBRARY_TEMPLATES } from '../library-templates';
import { LibraryTemplateService } from '../library-template.service';
import { libraryVersionOf } from '../start-template';
import { TemplateController } from '../template.controller';

/**
 * FX17 B4 (T16-3, T17-9): one template resolver. A gallery card names a use case; a new bot
 * started from it gets the library template built on that use case (greeting, documents,
 * `aboutChildren`), and the welcome counts what the install made.
 */

/** The use cases with no library version: they install as themselves. */
const BASE_ONLY = [
  'supporters',
  'training',
  'updates',
  'mh_directory',
  'care_team',
];

describe('one template resolver (FX17 B4)', () => {
  it.each(TEMPLATES.map((t) => t.id))(
    '%s resolves to its library template, or to itself when it has none',
    (id) => {
      const library = libraryVersionOf(id);
      if (BASE_ONLY.includes(id)) {
        expect(library).toBeNull();
        return;
      }
      expect(library).not.toBeNull();
      expect(library!.base).toBe(id);
      expect(library!.persona.greeting.trim()).not.toBe('');
    },
  );

  it('a library id resolves to itself', () => {
    for (const t of LIBRARY_TEMPLATES)
      expect(libraryVersionOf(t.id)?.id).toBe(t.id);
  });

  it('the worried-child card reaches the template about children (Childline in its support box)', () => {
    expect(libraryVersionOf('ssi_worried_child')?.aboutChildren).toBe(true);
  });
});

function libraryHarness() {
  let current: Record<string, unknown> = {
    id: 'draft-1',
    chatbotId: 'bot-1',
    blank: true,
    source: {},
    events: [],
    industry: null,
    draftConfig: BotDraftService.defaultDraft('Your assistant'),
  };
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
      // One list made, one already there: the welcome counts both, nothing the card could add.
      result: { added: ['Callback requests'], skipped: ['Waiting list'] },
    })),
  };
  let n = 0;
  const knowledge = {
    createForChatbot: jest.fn(async () => ({ id: `doc-${++n}` })),
  };
  const dataSource = {
    query: jest.fn(async (sql: string) =>
      sql.includes('EXISTS')
        ? [{ installed: false, documents: false }]
        : [{ pending: 0 }],
    ),
    getRepository: () => ({
      create: (v: unknown) => v,
      save: jest.fn(async () => undefined),
    }),
  };
  const service = new LibraryTemplateService(
    drafts as never,
    templates as never,
    knowledge as never,
    dataSource as never,
  );
  return {
    service,
    dataSource,
    ctx: () => ({
      draft: current as never,
      chatbot: { id: 'bot-1' } as never,
      live: false,
    }),
  };
}

describe('a library template applied from the gallery records what it made (FX17 B4)', () => {
  beforeEach(() =>
    jest.spyOn(ExecutionManager, 'getUserId').mockReturnValue('7' as never),
  );
  afterEach(() => jest.restoreAllMocks());

  it.each(LIBRARY_TEMPLATES.map((t) => t.id))('%s', async (id) => {
    const h = libraryHarness();
    // As served (a session version while guided sessions are on).
    const template = libraryVersionOf(id)!;
    const result = await h.service.apply(h.ctx(), id, { name: 'Calm Line' });
    const draft = result.draft as unknown as {
      source: { template: Record<string, unknown> };
      draftConfig: { introduction?: string };
    };
    expect(draft.source.template).toMatchObject({
      id,
      base: template.base,
      lists: ['Callback requests', 'Waiting list'],
      documents: template.documents.length,
    });
    // Its greeting is the bot's.
    expect(String(draft.draftConfig.introduction ?? '').trim()).not.toBe('');
    // About children: written to the bot's safety settings, so the box names Childline.
    const childrenWrite = (h.dataSource.query.mock.calls as unknown[][]).some(
      ([sql]) => String(sql).includes('aboutChildren'),
    );
    expect(childrenWrite).toBe(Boolean(template.aboutChildren));
  });
});

describe('POST bot-drafts/:id/use-case picks the library template for a new bot (FX17 B4)', () => {
  const setup = (blank: boolean) => {
    const draft = { id: 'draft-1', chatbotId: 'bot-1' };
    const saved = {
      ...draft,
      source: {},
      events: [],
      draftConfig: BotDraftService.defaultDraft('Calm Line'),
    };
    const templates = {
      installOnDraft: jest.fn(async () => ({
        result: { added: [] },
        draft: saved,
      })),
    };
    const library = {
      isBlank: jest.fn(async () => blank),
      apply: jest.fn(async () => ({
        install: { added: ['Callback requests'] },
        template: {
          id: 'lib-helpline-front-door',
          version: 1,
          name: 'Helpline',
        },
        draft: saved,
      })),
    };
    const workingCopy = { forDraft: jest.fn(async () => ({ draft })) };
    const controller = new TemplateController(
      templates as never,
      { get: jest.fn(async () => draft) } as never,
      {} as never,
      {} as never,
      library as never,
      workingCopy as never,
    );
    return { controller, templates, library };
  };

  it('a new, empty bot: the library template built on the card', async () => {
    const h = setup(true);
    const out = await h.controller.installOnDraft('draft-1', {
      template: 'helpline',
    } as never);
    expect(h.library.apply).toHaveBeenCalledWith(
      expect.anything(),
      'lib-helpline-front-door',
      {},
    );
    expect(h.templates.installOnDraft).not.toHaveBeenCalled();
    expect(out).toMatchObject({ library: { id: 'lib-helpline-front-door' } });
  });

  it('a bot with content: the use case alone (no greeting or documents over its own)', async () => {
    const h = setup(false);
    await h.controller.installOnDraft('draft-1', {
      template: 'helpline',
    } as never);
    expect(h.library.apply).not.toHaveBeenCalled();
    expect(h.templates.installOnDraft).toHaveBeenCalledWith(
      expect.anything(),
      'helpline',
      {},
    );
  });

  it('a use case with no library version installs as itself', async () => {
    const h = setup(true);
    await h.controller.installOnDraft('draft-1', {
      template: 'training',
    } as never);
    expect(h.library.apply).not.toHaveBeenCalled();
    expect(h.templates.installOnDraft).toHaveBeenCalled();
  });
});

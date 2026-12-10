import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { ListDefinitionsService } from '../../../chatbot/lists/list-definitions.service';
import { LIST_ENTITIES } from '../../../chatbot/lists/list-entities';
import { ListOwnerService } from '../../../chatbot/lists/list-owner.service';
import { ListRecordsService } from '../../../chatbot/lists/list-records.service';
import { ListConsentService } from '../../../chatbot/agent-tools/list-consent.service';
import { ListToolsService } from '../../../chatbot/agent-tools/list-tools.service';
import { memoryRedis } from '../../../chatbot/agent-tools/test/agent-tools.fakes';
import {
  TEMPLATES,
  type UseCaseTemplate,
} from '../../../chatbot/templates/templates';
import { ChatbotCheckupCase } from '../../entity/chatbot-checkup.entity';
import { ChatbotTemplateInstall } from '../../entity/chatbot-template-install.entity';
import { SafetyPackId } from '../../enum/bot-draft.enum';
import { TemplateService } from '../template.service';

/**
 * Installing a use-case template on real Postgres (T1): one transaction, existing lists kept,
 * the pack never weaker, nothing published, and the starter checkup's questions in place.
 */
describePg('Use-case templates: install (Postgres)', () => {
  let ds: DataSource;
  let owner: ListOwnerService;
  let records: ListRecordsService;
  let service: TemplateService;
  let bot: string;
  const managed = new Map<
    string,
    { template: UseCaseTemplate; version: number }
  >();

  const settings = {
    getForChatbot: async (chatbot: { settings?: Record<string, unknown> }) =>
      chatbot.settings ?? {},
  };
  const access = {
    assert: jest.fn(async () => ({ chatbot: {}, role: 'owner' })),
  };
  const drafts = {
    findById: jest.fn(),
    update: jest.fn(),
    setSafety: jest.fn(),
  };
  const publish = { ownerNotes: jest.fn() };

  const row = async (id = bot) => {
    const [r] = await ds.query(
      `SELECT status, settings, safety_pack AS "safetyPack", rules FROM chatbots WHERE id = $1`,
      [id],
    );
    return r;
  };
  const keys = async (id = bot) =>
    (
      await ds.query(
        `SELECT key FROM collections WHERE chatbot_id = $1 AND deleted_at IS NULL ORDER BY key`,
        [id],
      )
    ).map((r: { key: string }) => r.key);

  beforeAll(async () => {
    ds = await openTestDataSource([
      ...LIST_ENTITIES,
      ChatbotCheckupCase,
      ChatbotTemplateInstall,
    ]);
    const definitions = new ListDefinitionsService(ds);
    records = new ListRecordsService(ds);
    owner = new ListOwnerService(ds, definitions, records, settings as never);
    service = new TemplateService(
      ds,
      access as never,
      owner,
      records,
      drafts as never,
      publish as never,
      // The built-in templates, with `managed` laid over them as a published version would be.
      {
        all: async () => TEMPLATES.map((t) => managed.get(t.id)?.template ?? t),
        byId: async (id: string) => {
          const over = managed.get(id);
          const template = over?.template ?? TEMPLATES.find((t) => t.id === id);
          return template
            ? {
                template,
                source: over ? 'managed' : 'code',
                version: over?.version ?? null,
                overrides: Boolean(over),
              }
            : undefined;
        },
      } as never,
    );
  });
  afterAll(async () => closeTestDataSource(ds));
  beforeEach(async () => {
    managed.clear();
    await resetTables(ds);
    await ds.query(
      `TRUNCATE chatbot_template_installs, chatbot_checkup_cases, bot_drafts CASCADE`,
    );
    bot = await seedChatbot(ds, 'T1 bot');
    await ds.query(`UPDATE chatbots SET status = 'draft' WHERE id = $1`, [bot]);
  });

  it('installs a staff-published version, and records which version it started from', async () => {
    const supporters = TEMPLATES.find((t) => t.id === 'supporters')!;
    // The published version adds nothing but a smaller set of lists.
    const edited: UseCaseTemplate = {
      ...supporters,
      lists: supporters.lists.slice(0, 1),
    };
    managed.set('supporters', { template: edited, version: 7 });

    await service.installOnAssistant(bot, 'supporters', {});
    expect(await keys()).toEqual([supporters.lists[0].key]);

    const [install] = await ds.query(
      `SELECT template_id, template_version, template_kind FROM chatbot_template_installs WHERE chatbot_id = $1`,
      [bot],
    );
    expect(install).toEqual({
      template_id: 'supporters',
      template_version: 7,
      template_kind: 'code',
    });
  });

  it('records no version for a built-in', async () => {
    await service.installOnAssistant(bot, 'supporters', {});
    const [install] = await ds.query(
      `SELECT template_version FROM chatbot_template_installs WHERE chatbot_id = $1`,
      [bot],
    );
    expect(install.template_version).toBeNull();
  });

  it.each(TEMPLATES.map((t) => [t.id] as const))(
    '%s installs on a fresh assistant, with its starter checkup',
    async (id) => {
      const t = TEMPLATES.find((x) => x.id === id)!;
      const answers = Object.fromEntries(
        t.setup.map((q) => [q.key, q.kind === 'yes_no' ? true : undefined]),
      );
      const result = await service.installOnAssistant(bot, id, answers);
      const expectedLists = t.lists.filter(
        (l) => !l.only_if || answers[l.only_if] === true,
      );
      expect(await keys()).toEqual(expectedLists.map((l) => l.key).sort());
      expect(result.skipped).toEqual([]);

      const stored = await row();
      // Never publishes: the plan's published-assistant limit never moves (CR1).
      expect(stored.status).toBe('draft');
      for (const use of expectedLists) {
        expect(stored.settings.abilities[`find_${use.key}`]).toBe(use.find);
        expect(stored.settings.abilities[`create_${use.key}`]).toBe(use.create);
        expect(stored.settings.abilities[`update_${use.key}`]).toBe(use.update);
        const [list] = await ds.query(
          `SELECT settings FROM collections WHERE chatbot_id = $1 AND key = $2`,
          [bot, use.key],
        );
        expect(list.settings.instruction).toBe(use.line);
      }
      if (t.hand_over)
        expect(stored.settings.abilities.hand_over).toBe('do_it');
      if (t.pack) expect(stored.safetyPack).toBe(t.pack);

      const cases = await ds.query(
        `SELECT question, origin, confirmed, external_id FROM chatbot_checkup_cases WHERE chatbot_id = $1`,
        [bot],
      );
      expect(cases.length).toBeGreaterThanOrEqual(5);
      expect(cases.every((c: { confirmed: boolean }) => c.confirmed)).toBe(
        true,
      );
      expect(result.checkups).toBe(cases.length);

      const [install] = await ds.query(
        `SELECT template_id FROM chatbot_template_installs WHERE chatbot_id = $1`,
        [bot],
      );
      expect(install.template_id).toBe(id);
      expect(await service.originOf(bot)).toEqual({ id, name: t.name });
    },
  );

  it('writes the owner’s answers as entries, and examples only for what was skipped', async () => {
    await service.installOnAssistant(bot, 'supporters', {
      give: 'UPI - scan the code at the office\nCheque - posted to the office',
    });
    const rows = await ds.query(
      `SELECT r.data, r.created_by FROM collection_records r JOIN collections c ON c.id = r.collection_id
        WHERE c.chatbot_id = $1 AND c.key = 'ways_to_give' ORDER BY r.data->>'method'`,
      [bot],
    );
    expect(
      rows.map((r: { data: { method: string } }) => r.data.method),
    ).toEqual(['Cheque', 'UPI']);
    expect(
      rows.every(
        (r: { created_by: { example?: boolean } }) => !r.created_by.example,
      ),
    ).toBe(true);
    // Only the shift it wasn't told about is an example.
    expect((await service.examplesLeft(bot)).lists.map((l) => l.key)).toEqual([
      'volunteer_shifts',
    ]);

    const other = await seedChatbot(ds, 'Skipped');
    await service.installOnAssistant(other, 'supporters', {});
    expect((await service.examplesLeft(other)).lists).toContainEqual({
      key: 'ways_to_give',
      name: 'Ways to give',
      count: 3,
    });
  });

  // TF1 F6: the template's example shift was live and bookable.
  it('the assistant never sees an example entry; the owner does', async () => {
    await service.installOnAssistant(bot, 'supporters', {});
    const agent = await records.query(bot, 'ways_to_give', {
      kind: 'agent',
      runId: 'run-1',
    });
    expect(agent.total).toBe(0);
    const owner = await records.query(bot, 'ways_to_give', {
      kind: 'user',
      userId: 1,
    });
    expect(owner.total).toBe(3);
  });

  it('an example the owner changes is theirs, and stops counting', async () => {
    await service.installOnAssistant(bot, 'supporters', {});
    const before = (await service.examplesLeft(bot)).total;
    const [first] = await ds.query(
      `SELECT r.id, r.version FROM collection_records r JOIN collections c ON c.id = r.collection_id
        WHERE c.chatbot_id = $1 AND c.key = 'ways_to_give' LIMIT 1`,
      [bot],
    );
    await records.update(
      bot,
      'ways_to_give',
      { kind: 'user', userId: 1 },
      first.id,
      { how: 'At the office, any weekday.' },
      first.version,
    );
    expect((await service.examplesLeft(bot)).total).toBe(before - 1);
  });

  it('on an existing assistant, keeps its lists exactly as they are and names them', async () => {
    await owner.install({ id: bot, settings: {} }, 'callback_requests');
    await owner.setAbilities(
      bot,
      'callback_requests',
      { create: 'never' },
      'My own line',
    );
    const result = await service.installOnAssistant(bot, 'mh_directory', {});
    expect(result.skipped).toEqual(['Callback requests']);
    expect(result.added).toEqual(['Mental health resources']);
    const stored = await row();
    expect(stored.settings.abilities.create_callback_requests).toBe('never');
    const [list] = await ds.query(
      `SELECT settings FROM collections WHERE chatbot_id = $1 AND key = 'callback_requests'`,
      [bot],
    );
    expect(list.settings.instruction).toBe('My own line');
  });

  it('never weakens the pack: a stricter one stays, and the owner is told', async () => {
    await ds.query(
      `UPDATE chatbots SET safety_pack = 'mental_health' WHERE id = $1`,
      [bot],
    );
    // No built-in asks for a weaker pack since the business templates went (Dec 2026); a
    // staff-published version can.
    const workshops = TEMPLATES.find((t) => t.id === 'workshops')!;
    managed.set('workshops', {
      template: { ...workshops, pack: SafetyPackId.STANDARD },
      version: 2,
    });
    const result = await service.installOnAssistant(bot, 'workshops', {});
    expect(result.pack).toMatchObject({ outcome: 'kept' });
    expect((await row()).safetyPack).toBe('mental_health');
  });

  it('never swaps one care pack for another', async () => {
    await ds.query(`UPDATE chatbots SET safety_pack = 'minors' WHERE id = $1`, [
      bot,
    ]);
    const result = await service.installOnAssistant(bot, 'carers', {});
    expect(result.pack.outcome).toBe('cant_combine');
    expect((await row()).safetyPack).toBe('minors');
  });

  it('raises a less strict pack, and records the change', async () => {
    await ds.query(
      `UPDATE chatbots SET safety_pack = 'standard' WHERE id = $1`,
      [bot],
    );
    const result = await service.installOnAssistant(bot, 'helpline', {
      helpline: '1800-123-4567, open 24 hours',
    });
    expect(result.pack).toMatchObject({ outcome: 'raised' });
    const stored = await row();
    expect(stored.safetyPack).toBe(SafetyPackId.MENTAL_HEALTH);
    expect(stored.rules.packChange).toMatchObject({
      from: 'standard',
      to: 'mental_health',
      lessStrict: false,
    });
    // The crisis reply reads this.
    expect(stored.settings.helplineNumbers).toBe(
      '1800-123-4567, open 24 hours',
    );
  });

  // TF1 S3: publishing writes the working copy's pack; the raised one was lost at Go live.
  it('a raised pack reaches the working copy too, so publishing keeps it', async () => {
    await ds.query(
      `UPDATE chatbots SET safety_pack = 'standard' WHERE id = $1`,
      [bot],
    );
    await ds.query(
      `INSERT INTO bot_drafts (owner_user_id, chatbot_id, draft_config)
       VALUES (1, $1, '{"safetyPackId": "standard"}'::jsonb)`,
      [bot],
    );
    await service.installOnAssistant(bot, 'helpline', {
      helpline: '1800-123-4567, open 24 hours',
    });
    const [draft] = await ds.query(
      `SELECT draft_config FROM bot_drafts WHERE chatbot_id = $1`,
      [bot],
    );
    expect(draft.draft_config.safetyPackId).toBe(SafetyPackId.MENTAL_HEALTH);
    expect(draft.draft_config.packChange).toMatchObject({
      from: 'standard',
      to: 'mental_health',
    });
  });

  it('keeps an existing assistant’s own helpline number and memory', async () => {
    await ds.query(
      `UPDATE chatbots SET settings = '{"helplineNumbers":"Ours: 1800-000-0000","memory":{"on":true}}' WHERE id = $1`,
      [bot],
    );
    await service.installOnAssistant(bot, 'helpline', {
      helpline: '1800-123-4567',
    });
    const stored = await row();
    expect(stored.settings.helplineNumbers).toBe('Ours: 1800-000-0000');
    expect(stored.settings.memory.on).toBe(true);
  });

  it('is all or nothing: a failure part-way leaves no lists, entries or questions', async () => {
    const spy = jest
      .spyOn(records, 'create')
      .mockRejectedValueOnce(new Error('boom'));
    await expect(
      service.installOnAssistant(bot, 'supporters', {}),
    ).rejects.toThrow('boom');
    spy.mockRestore();
    expect(await keys()).toEqual([]);
    const [{ count }] = await ds.query(
      `SELECT count(*)::int AS count FROM chatbot_checkup_cases WHERE chatbot_id = $1`,
      [bot],
    );
    expect(count).toBe(0);
    expect((await row()).settings?.abilities?.hand_over).toBeUndefined();
  });

  it('installing twice adds no duplicate questions or lists', async () => {
    await service.installOnAssistant(bot, 'workshops', {});
    const again = await service.installOnAssistant(bot, 'workshops', {});
    expect(again.added).toEqual([]);
    expect(again.checkups).toBe(0);
  });

  it('keeps H1’s rule: a template’s Do it still needs the person’s yes before anything is saved', async () => {
    await service.installOnAssistant(bot, 'helpline', {});
    expect((await row()).settings.abilities.create_callback_requests).toBe(
      'do_it',
    );
    const contactId = (
      await ds.query(
        `INSERT INTO chatbot_contacts (chatbot_id, display_name) VALUES ($1, 'Asha') RETURNING id`,
        [bot],
      )
    )[0].id;
    const tools = new ListToolsService(
      ds,
      new ListDefinitionsService(ds),
      records,
      new ListConsentService(memoryRedis() as never),
    );
    const tool = (await tools.resolve(bot, 'create_callback_requests'))!;
    const outcome = await tool.run(
      { chatbotId: bot, conversationId: 'conv-t1', runId: 'run-t1', contactId },
      tool.parse({ phone: '9876543210', preferred_time: 'evening' }),
    );
    expect(outcome).toMatchObject({ ok: false, error: 'needs_confirmation' });
    const [{ count }] = await ds.query(
      `SELECT count(*)::int AS count FROM collection_records r JOIN collections c ON c.id = r.collection_id
        WHERE c.chatbot_id = $1 AND c.key = 'callback_requests'`,
      [bot],
    );
    expect(count).toBe(0);
  });

  describe('starter documents', () => {
    const DOCUMENTS = [
      {
        title: 'About us',
        text: 'Welcome to {name}. [Organisation name] fills in what it offers.',
      },
      { title: 'Opening hours', text: 'Fill in when you are open.' },
    ];
    const knowledge = {
      createForChatbot: jest.fn(
        async (chatbotId: string, dto: { title: string; text: string }) => {
          const [doc] = await ds.query(
            `INSERT INTO kb_documents (title, raw_text, tags, owner_chatbot_id, created_by)
             VALUES ($1, $2, $3, $4, 1) RETURNING id`,
            [
              dto.title,
              dto.text,
              (dto as never as { tags: string[] }).tags,
              chatbotId,
            ],
          );
          return { id: doc.id as string };
        },
      ),
    };
    const docDrafts = {
      findById: jest.fn(),
      update: jest.fn(),
      setSafety: jest.fn(),
      addKnowledgeDocument: jest.fn(async () => undefined),
      addPendingDocument: jest.fn(async () => undefined),
      attachDocument: jest.fn(
        async (d: { chatbotId: string }, documentId: string) =>
          ds.query(
            `INSERT INTO chatbot_documents (chatbot_id, document_id, created_by)
             VALUES ($1, $2, 1) ON CONFLICT DO NOTHING`,
            [d.chatbotId, documentId],
          ),
      ),
    };
    const withDocuments = () =>
      new TemplateService(
        ds,
        access as never,
        owner,
        records,
        docDrafts as never,
        { saveOwnerNotes: jest.fn(async () => ({ staged: false })) } as never,
        {
          all: async () => [],
          byId: async (id: string) => {
            const over = managed.get(id);
            const template =
              over?.template ?? TEMPLATES.find((t) => t.id === id);
            return template
              ? { template, version: over?.version ?? null }
              : undefined;
          },
        } as never,
        undefined,
        knowledge as never,
      );
    const titles = async () =>
      (await ds.query(
        `SELECT d.title, d.raw_text, d.tags, (cd.document_id IS NOT NULL) AS attached
             FROM kb_documents d
             LEFT JOIN chatbot_documents cd ON cd.document_id = d.id AND cd.chatbot_id = $1
            WHERE d.owner_chatbot_id = $1 ORDER BY d.title`,
        [bot],
      )) as {
        title: string;
        raw_text: string;
        tags: string[];
        attached: boolean;
      }[];

    beforeEach(async () => {
      jest.clearAllMocks();
      const helpline = TEMPLATES.find((t) => t.id === 'helpline')!;
      managed.set('helpline', {
        template: { ...helpline, documents: DOCUMENTS },
        version: 3,
      });
      const [draft] = await ds.query(
        `INSERT INTO bot_drafts (owner_user_id, chatbot_id, draft_config)
         VALUES (1, $1, '{"name": "Kind Org", "ownerNotes": ""}'::jsonb) RETURNING id`,
        [bot],
      );
      docDrafts.findById.mockResolvedValue({
        id: draft.id,
        chatbotId: bot,
        ownerUserId: 1,
        status: 'draft',
        liveAt: null,
        draftConfig: { name: 'Kind Org', ownerNotes: '' },
      });
    });

    it('copies a published version’s documents as the good bot’s own, once, with its name in', async () => {
      const service = withDocuments();
      const result = await service.installOnAssistant(bot, 'helpline', {});
      expect(result.documents).toEqual(['About us', 'Opening hours']);
      const docs = await titles();
      expect(docs.map((d) => d.title)).toEqual(['About us', 'Opening hours']);
      expect(docs[0].raw_text).toBe(
        'Welcome to Kind Org. Kind Org fills in what it offers.',
      );
      expect(docs.every((d) => d.attached)).toBe(true);
      expect(docs.every((d) => d.tags.includes('ally-template'))).toBe(true);
      expect(docDrafts.addKnowledgeDocument).toHaveBeenCalledTimes(2);

      // Again: nothing new.
      const again = await service.installOnAssistant(bot, 'helpline', {});
      expect(again.documents).toEqual([]);
      expect(await titles()).toHaveLength(2);
    });

    it('skips a title the good bot already has, whatever its case', async () => {
      await ds.query(
        `INSERT INTO kb_documents (title, raw_text, owner_chatbot_id, created_by)
         VALUES ('OPENING  hours', 'Ours.', $1, 1)`,
        [bot],
      );
      const result = await withDocuments().installOnAssistant(
        bot,
        'helpline',
        {},
      );
      expect(result.documents).toEqual(['About us']);
    });

    it('two installs at once still add each document once', async () => {
      const service = withDocuments();
      await Promise.all([
        service.installOnAssistant(bot, 'helpline', {}),
        service.installOnAssistant(bot, 'helpline', {}),
      ]);
      expect((await titles()).map((d) => d.title)).toEqual([
        'About us',
        'Opening hours',
      ]);
    });

    it('on a live good bot, the documents wait for Publish changes', async () => {
      await ds.query(`UPDATE chatbots SET status = 'live' WHERE id = $1`, [
        bot,
      ]);
      const result = await withDocuments().installOnAssistant(
        bot,
        'helpline',
        {},
      );
      expect(result.documents).toHaveLength(2);
      expect(docDrafts.addPendingDocument).toHaveBeenCalledTimes(2);
      expect((await titles()).some((d) => d.attached)).toBe(false);
    });

    it('a template without documents adds none', async () => {
      managed.clear();
      const result = await withDocuments().installOnAssistant(
        bot,
        'helpline',
        {},
      );
      expect(result.documents).toEqual([]);
      expect(await titles()).toEqual([]);
      expect(knowledge.createForChatbot).not.toHaveBeenCalled();
    });
  });
});

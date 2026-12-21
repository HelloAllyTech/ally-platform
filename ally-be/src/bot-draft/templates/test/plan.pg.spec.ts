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
import { TEMPLATES } from '../../../chatbot/templates/templates';
import { ChatbotCheckupCase } from '../../entity/chatbot-checkup.entity';
import { ChatbotTemplateInstall } from '../../entity/chatbot-template-install.entity';
import { PlanService } from '../plan.service';
import { TemplateService } from '../template.service';

/**
 * RX1 H5: "Here's what I'll do" read back from a real install. The unit spec mocks the SQL and
 * hands in the provenance and the live pack, so it passed while `/outline` returned 500 (a
 * `created_at` typo), no list carried `settings.from` (only a one-off migration wrote it) and a
 * draft's pack read as null. This one installs through TemplateService on Postgres.
 */
describePg('Plan card after a real install (Postgres)', () => {
  let ds: DataSource;
  let templates: TemplateService;
  let plans: PlanService;
  let bot: string;
  let draftId: string;

  const registry = {
    all: async () => TEMPLATES,
    byId: async (id: string) => {
      const template = TEMPLATES.find((t) => t.id === id);
      return template ? { template, version: null } : undefined;
    },
  };
  const readDraft = async () => {
    const [d] = await ds.query(
      `SELECT id, chatbot_id AS "chatbotId", status, draft_config AS "draftConfig", industry,
              source, blank, touched_at AS "touchedAt"
         FROM bot_drafts WHERE id = $1`,
      [draftId],
    );
    return { ...d, safetyPack: d.draftConfig.safetyPackId ?? null };
  };
  const drafts = {
    findById: jest.fn(async () => readDraft()),
    // As BotDraftService.update does: only the fields given change.
    update: jest.fn(
      async (
        d: { id: string },
        patch: {
          draftConfig?: object;
          source?: object;
          blank?: boolean;
          touchedAt?: Date;
        },
      ) => {
        await ds.query(
          `UPDATE bot_drafts SET
             draft_config = COALESCE($2::jsonb, draft_config),
             source = COALESCE($3::jsonb, source),
             blank = COALESCE($4, blank),
             touched_at = COALESCE($5, touched_at)
           WHERE id = $1`,
          [
            d.id,
            patch.draftConfig ? JSON.stringify(patch.draftConfig) : null,
            patch.source ? JSON.stringify(patch.source) : null,
            patch.blank ?? null,
            patch.touchedAt ?? null,
          ],
        );
        return readDraft();
      },
    ),
    // As BotDraftService.setSafety does: the pack goes on the draft only.
    setSafety: jest.fn(async (d: { id: string }, _i: unknown, pack: string) => {
      await ds.query(
        `UPDATE bot_drafts SET draft_config = draft_config || jsonb_build_object('safetyPackId', $2::text) WHERE id = $1`,
        [d.id, pack],
      );
      return readDraft();
    }),
  };

  beforeAll(async () => {
    ds = await openTestDataSource([
      ...LIST_ENTITIES,
      ChatbotCheckupCase,
      ChatbotTemplateInstall,
    ]);
    const definitions = new ListDefinitionsService(ds);
    const records = new ListRecordsService(ds);
    const owner = new ListOwnerService(ds, definitions, records, {
      getForChatbot: async (c: { settings?: Record<string, unknown> }) =>
        c.settings ?? {},
    } as never);
    const access = {
      assert: jest.fn(async (id: string) => {
        const [chatbot] = await ds.query(
          `SELECT id, settings, safety_pack AS "safetyPack" FROM chatbots WHERE id = $1`,
          [id],
        );
        return { chatbot, role: 'owner' };
      }),
    };
    templates = new TemplateService(
      ds,
      access as never,
      owner,
      records,
      drafts as never,
      { saveOwnerNotes: jest.fn() } as never,
      registry as never,
    );
    plans = new PlanService(
      ds,
      access as never,
      registry as never,
      { list: async () => [] } as never,
      owner,
      {} as never,
    );
  });
  afterAll(async () => closeTestDataSource(ds));
  beforeEach(async () => {
    await resetTables(ds);
    await ds.query(
      `TRUNCATE chatbot_template_installs, chatbot_checkup_cases, bot_drafts CASCADE`,
    );
    bot = await seedChatbot(ds, 'Untitled good bot');
    await ds.query(`UPDATE chatbots SET status = 'draft' WHERE id = $1`, [bot]);
    [{ id: draftId }] = await ds.query(
      `INSERT INTO bot_drafts (owner_user_id, chatbot_id, draft_config)
       VALUES (1, $1, $2::jsonb) RETURNING id`,
      [
        bot,
        JSON.stringify({
          name: 'Umeed',
          ownerNotes: '',
          instructions: '',
          access: { mode: 'invite', emails: [], organisationIds: [] },
        }),
      ],
    );
  });

  it('lists the helpline’s lists, with the draft’s pack, after a setup install with books = yes', async () => {
    await templates.installOnDraft(await readDraft(), 'helpline', {
      helpline: '+91 20 4860 2525',
      books: true,
    });
    const view = await plans.plan(bot);
    expect(view.template).toEqual({ id: 'helpline', name: expect.any(String) });
    expect(view.added.lists.map((l) => l.key)).toEqual([
      'callback_requests',
      'slots',
      'appointments',
    ]);
    // Not published: the live column is empty, the draft has it.
    expect(view.added.pack).toBe('Mental health safety');
    expect(view.added.answers.n).toBe(2);
  });

  // FIX-14DEC (UI4): the draft says which template it came from, so the screen shows the
  // template's welcome and questions, and a reload doesn't apply it again.
  it('marks the draft as made from the template, and no longer blank', async () => {
    await ds.query(`UPDATE bot_drafts SET blank = true WHERE id = $1`, [
      draftId,
    ]);
    await templates.installOnDraft(await readDraft(), 'helpline', {});
    const [row] = await ds.query(
      `SELECT blank, touched_at IS NOT NULL AS touched, source->'template' AS template
         FROM bot_drafts WHERE id = $1`,
      [draftId],
    );
    expect(row).toEqual({
      blank: false,
      touched: true,
      // FX17 B4: the built-in it stands for and the lists it made, for the welcome's counts.
      template: {
        id: 'helpline',
        version: 0,
        name: expect.any(String),
        base: 'helpline',
        lists: ['Callback requests'],
      },
    });
  });

  it('writes where each list came from, in the shape the migration used', async () => {
    await templates.installOnDraft(await readDraft(), 'helpline', {
      books: true,
    });
    const rows = await ds.query(
      `SELECT key, settings->'from' AS "from" FROM collections WHERE chatbot_id = $1 ORDER BY key`,
      [bot],
    );
    expect(rows).toEqual([
      {
        key: 'appointments',
        from: {
          template: 'helpline',
          version: null,
          block: 'table:appointments',
        },
      },
      {
        key: 'callback_requests',
        from: {
          template: 'helpline',
          version: null,
          block: 'table:callback_requests',
        },
      },
      {
        key: 'slots',
        from: { template: 'helpline', version: null, block: 'table:slots' },
      },
    ]);
  });
});

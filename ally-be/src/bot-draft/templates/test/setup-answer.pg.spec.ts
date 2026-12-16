import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { crisisHelplines } from '../../../chatbot/engine/crisis-helplines';
import { ListDefinitionsService } from '../../../chatbot/lists/list-definitions.service';
import { LIST_ENTITIES } from '../../../chatbot/lists/list-entities';
import { ListOwnerService } from '../../../chatbot/lists/list-owner.service';
import { ListRecordsService } from '../../../chatbot/lists/list-records.service';
import { TEMPLATES } from '../../../chatbot/templates/templates';
import { ChatbotCheckupCase } from '../../entity/chatbot-checkup.entity';
import { ChatbotTemplateInstall } from '../../entity/chatbot-template-install.entity';
import { TemplateService } from '../template.service';

/**
 * RX1 H1, H3, H4, H9 on Postgres: a bot made by the copilot's Create (installed with no answers,
 * then asked the questions in the interview) ends up as a bot made by the setup steps with the
 * same answers. Before, the interview's answers went "where they fit": `setup_answers` stayed {},
 * books = yes added no lists, and the number never reached crisis replies.
 */
describePg('Setup answers given after the install (Postgres)', () => {
  let ds: DataSource;
  let templates: TemplateService;

  const ANSWERS = {
    helpline: '0731-4091122',
    hours: 'Mon–Sat 10am–7pm',
    on_a_call: 'A trained volunteer picks up.',
    not_covered: 'We don’t give medical advice.',
    books: true,
  };

  const readDraft = async (id: string) => {
    const [d] = await ds.query(
      `SELECT id, chatbot_id AS "chatbotId", status, draft_config AS "draftConfig", industry
         FROM bot_drafts WHERE id = $1`,
      [id],
    );
    return { ...d, safetyPack: d.draftConfig.safetyPackId ?? null };
  };
  const write = async (id: string, config: object) => {
    await ds.query(
      `UPDATE bot_drafts SET draft_config = $2::jsonb WHERE id = $1`,
      [id, JSON.stringify(config)],
    );
    return readDraft(id);
  };
  const drafts = {
    findById: jest.fn(async (id: string) => readDraft(id)),
    update: jest.fn(async (d: { id: string }, p: { draftConfig: object }) =>
      write(d.id, p.draftConfig),
    ),
    setSafety: jest.fn(async (d: { id: string }) => readDraft(d.id)),
  };
  const publish = {
    saveOwnerNotes: jest.fn(
      async (d: { id: string; draftConfig: object }, notes: string) => {
        await write(d.id, { ...d.draftConfig, ownerNotes: notes });
        return { staged: false };
      },
    ),
  };

  const newBot = async (name: string) => {
    const bot = await seedChatbot(ds, name);
    await ds.query(`UPDATE chatbots SET status = 'draft' WHERE id = $1`, [bot]);
    const [{ id }] = await ds.query(
      `INSERT INTO bot_drafts (owner_user_id, chatbot_id, draft_config)
       VALUES (1, $1, $2::jsonb) RETURNING id`,
      [
        bot,
        JSON.stringify({
          name,
          ownerNotes: '',
          instructions: '',
          access: { mode: 'invite', emails: [], organisationIds: [] },
        }),
      ],
    );
    return { bot, draft: id as string };
  };
  const state = async (bot: string, draft: string) => {
    const [row] = await ds.query(
      `SELECT settings FROM chatbots WHERE id = $1`,
      [bot],
    );
    const lists = (
      await ds.query(
        `SELECT key, settings->'from'->>'template' AS "from" FROM collections
          WHERE chatbot_id = $1 AND deleted_at IS NULL ORDER BY key`,
        [bot],
      )
    ).map((r: { key: string; from: string }) => `${r.key}:${r.from}`);
    const [install] = await ds.query(
      `SELECT setup_answers FROM chatbot_template_installs WHERE chatbot_id = $1 ORDER BY installed_at LIMIT 1`,
      [bot],
    );
    const answers = Object.fromEntries(
      Object.entries(install.setup_answers).filter(([k]) => !k.startsWith('_')),
    );
    const notes = (await readDraft(draft)).draftConfig.ownerNotes as string;
    const s = row.settings;
    return {
      lists,
      answers,
      crisis: crisisHelplines(s),
      contact: s.humanContact ?? null,
      hours: s.handover?.hours ?? null,
      notes: notes.split('\n').filter(Boolean).sort(),
    };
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
    templates = new TemplateService(
      ds,
      {
        assert: jest.fn(async () => ({ chatbot: {}, role: 'owner' })),
      } as never,
      owner,
      records,
      drafts as never,
      publish as never,
      {
        all: async () => TEMPLATES,
        byId: async (id: string) => {
          const template = TEMPLATES.find((t) => t.id === id);
          return template ? { template, version: null } : undefined;
        },
      } as never,
    );
  });
  afterAll(async () => closeTestDataSource(ds));
  beforeEach(async () => {
    await resetTables(ds);
    await ds.query(
      `TRUNCATE chatbot_template_installs, chatbot_checkup_cases, bot_drafts CASCADE`,
    );
  });

  it('the interview path ends up where the setup steps do', async () => {
    const steps = await newBot('Umeed');
    await templates.installOnDraft(
      await readDraft(steps.draft),
      'helpline',
      ANSWERS,
    );

    const copilot = await newBot('Umeed');
    await templates.installOnDraft(
      await readDraft(copilot.draft),
      'helpline',
      {},
    );
    for (const [key, value] of Object.entries(ANSWERS)) {
      await templates.applySetupAnswer(copilot.bot, key, value, {
        personWords: `Our number is ${ANSWERS.helpline}. ${ANSWERS.hours}.`,
      });
    }

    const a = await state(steps.bot, steps.draft);
    const b = await state(copilot.bot, copilot.draft);
    expect(b).toEqual(a);
    expect(a.lists).toEqual([
      'appointments:helpline',
      'callback_requests:helpline',
      'slots:helpline',
    ]);
    // Typed by the owner: crisis replies give it (decision 1), and it is how people reach a person.
    expect(a.crisis).toBe('0731-4091122');
    expect(a.contact).toEqual({ phone: '0731-4091122' });
    expect(a.hours).toEqual({
      timeZone: 'Asia/Kolkata',
      days: [1, 2, 3, 4, 5, 6],
      from: '10:00',
      to: '19:00',
    });
  });

  it('applying the same answer again changes nothing', async () => {
    const { bot, draft } = await newBot('Umeed');
    await templates.installOnDraft(await readDraft(draft), 'helpline', {});
    const first = await templates.applySetupAnswer(bot, 'books', true);
    expect(first.lists).toEqual(['Free times', 'Booked sessions']);
    const again = await templates.applySetupAnswer(bot, 'books', true);
    expect(again).toMatchObject({ lists: [], entries: 0, facts: 0 });
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS n FROM collections WHERE chatbot_id = $1`,
      [bot],
    );
    expect(n).toBe(3);
  });

  it('an answer naming a giving method the list already has still saves (FX15 D-12)', async () => {
    const { bot, draft } = await newBot('Annapurna');
    await templates.installOnDraft(await readDraft(draft), 'supporters', {});
    const first = await templates.applySetupAnswer(
      bot,
      'give',
      'UPI - annapurnalko@sbi',
    );
    expect(first.entries).toBe(1);
    // "Use your recommendation" restates UPI in other words and adds a cheque.
    const again = await templates.applySetupAnswer(
      bot,
      'give',
      'UPI - scan the code at the warehouse\nCheque - to Annapurna Food Bank Trust',
    );
    expect(again.entries).toBe(1);
    const rows = (await ds.query(
      `SELECT r.data->>'method' AS method FROM collection_records r
         JOIN collections c ON c.id = r.collection_id
        WHERE c.chatbot_id = $1 AND c.key = 'ways_to_give' AND r.deleted_at IS NULL
          AND NOT coalesce((r.created_by->>'example')::boolean, false)`,
      [bot],
    )) as { method: string }[];
    expect(rows.map((r) => r.method).sort()).toEqual(['Cheque', 'UPI']);
    // The template's example "Cheque" made way for theirs; the other examples stay.
    const examples = (await ds.query(
      `SELECT r.data->>'method' AS method FROM collection_records r
         JOIN collections c ON c.id = r.collection_id
        WHERE c.chatbot_id = $1 AND c.key = 'ways_to_give' AND r.deleted_at IS NULL
          AND (r.created_by->>'example')::boolean`,
      [bot],
    )) as { method: string }[];
    expect(examples.map((r) => r.method)).not.toContain('Cheque');
    expect(examples.length).toBeGreaterThan(0);
  });

  it('a number read from their pages, not in their words, still waits for confirming', async () => {
    const setup = await newBot('Umeed');
    await templates.installOnDraft(await readDraft(setup.draft), 'helpline', {
      helpline: '+91 20 4860 2525',
      _read: ['helpline'],
    });
    expect((await state(setup.bot, setup.draft)).crisis).toBe('');
    expect((await state(setup.bot, setup.draft)).contact).toBeNull();

    const chat = await newBot('Umeed');
    await templates.installOnDraft(await readDraft(chat.draft), 'helpline', {});
    await templates.applySetupAnswer(chat.bot, 'helpline', '+91 20 4860 2525', {
      personWords: 'it is all in the PDF',
    });
    expect((await state(chat.bot, chat.draft)).crisis).toBe('');
  });

  it('Team wellbeing’s who-sees answer is an exact answer, word for word', async () => {
    const { bot, draft } = await newBot('Kind Org');
    await templates.installOnDraft(await readDraft(draft), 'wellbeing_pulse', {
      who_sees: 'No one at work sees your answers.',
    });
    const config = (await readDraft(draft)).draftConfig;
    expect(config.exactAnswers).toEqual([
      expect.objectContaining({
        question: 'Can my manager see what I tell you?',
        answers: { en: 'No one at work sees your answers.' },
        on: true,
      }),
    ]);
    void bot;
  });
});

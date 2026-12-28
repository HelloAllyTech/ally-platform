import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { CreateAssistantCopilot1990400000000 } from '../../database/migrations/1990400000000-CreateAssistantCopilot';
import { CopilotThreadPerPerson1994960000000 } from '../../database/migrations/1994960000000-CopilotThreadPerPerson';
import { CreateCopilotSchedules1996575000000 } from '../../database/migrations/1996575000000-CreateCopilotSchedules';
import { AssistantCopilotSession } from '../entity/assistant-copilot-session.entity';
import { AssistantCopilotMessage } from '../entity/assistant-copilot-message.entity';
import { AssistantCopilotDecisionNote } from '../entity/assistant-copilot-decision-note.entity';
import { AssistantCopilotAccessGrant } from '../entity/assistant-copilot-access-grant.entity';
import { AssistantCopilotVisit } from '../entity/assistant-copilot-visit.entity';
import { AssistantChangeEvent } from '../entity/assistant-change-event.entity';
import {
  AssistantCopilotMessageRepository,
  AssistantCopilotSessionRepository,
} from '../repository/assistant-copilot.repository';
import { ChangeEventService } from '../service/change-event.service';
import {
  AssistantCopilotRole,
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
} from '../enum/assistant-copilot.enum';

/**
 * The copilot's tables on real Postgres (P4): the migration up and down, one thread per
 * assistant under a race, gapless seq, the CHECK constraints, the cascade with the chatbot
 * (C1: deleting an assistant deletes its thread, notes and history), and the history's
 * retention rule.
 */
describePg('Assistant copilot tables (Postgres)', () => {
  let dataSource: DataSource;
  let bot: string;

  const migration = new CreateAssistantCopilot1990400000000();
  const perPerson = new CopilotThreadPerPerson1994960000000();
  // AF3: copilot_schedules references the sessions table, so it goes down first and back up after.
  const schedules = new CreateCopilotSchedules1996575000000();

  beforeAll(async () => {
    dataSource = await openTestDataSource([
      AssistantCopilotSession,
      AssistantCopilotMessage,
      AssistantCopilotDecisionNote,
      AssistantCopilotAccessGrant,
      AssistantCopilotVisit,
      AssistantChangeEvent,
    ]);
    const runner = dataSource.createQueryRunner();
    // Down then up: the migration must be reversible and re-runnable.
    const hasSchedules = await runner.hasTable('copilot_schedules');
    if (hasSchedules) await schedules.down(runner);
    await migration.down(runner);
    await migration.up(runner);
    await migration.down(runner);
    await migration.up(runner);
    await perPerson.down(runner);
    await perPerson.up(runner);
    await perPerson.up(runner);
    if (hasSchedules) await schedules.up(runner);
    await runner.release();
  });
  afterAll(async () => closeTestDataSource(dataSource));

  beforeEach(async () => {
    await dataSource.query(
      `TRUNCATE assistant_change_events, assistant_copilot_sessions CASCADE`,
    );
    const [row] = await dataSource.query(
      `INSERT INTO chatbots (name, created_by, status) VALUES ('Copilot test', 1, 'draft') RETURNING id`,
    );
    bot = row.id;
  });
  afterEach(async () => {
    await dataSource.query(`DELETE FROM chatbots WHERE id = $1`, [bot]);
  });

  it('keeps one thread per assistant, even when two teammates open it at once', async () => {
    const sessions = new AssistantCopilotSessionRepository(dataSource);
    const [a, b] = await Promise.all([
      sessions.ensure(bot, 1),
      sessions.ensure(bot, 2),
    ]);
    expect(a.id).toBe(b.id);
    const [{ count }] = await dataSource.query(
      `SELECT count(*)::int AS count FROM assistant_copilot_sessions WHERE "chatbotId" = $1`,
      [bot],
    );
    expect(count).toBe(1);
  });

  it('allocates a gapless seq to concurrent messages', async () => {
    const sessions = new AssistantCopilotSessionRepository(dataSource);
    const messages = new AssistantCopilotMessageRepository(dataSource);
    const session = await sessions.ensure(bot, 1);
    await Promise.all(
      [1, 2, 3, 4].map((n) =>
        messages.appendMessage(session.id, {
          role: AssistantCopilotRole.USER,
          content: `m${n}`,
          createdBy: n,
          authorName: `Person ${n}`,
        }),
      ),
    );
    const all: AssistantCopilotMessage[] = await dataSource
      .getRepository(AssistantCopilotMessage)
      .find({ where: { sessionId: session.id }, order: { seq: 'ASC' } });
    expect(all.map((r) => r.seq)).toEqual([1, 2, 3, 4]);
    const rows = await messages.listBySession(session.id, 1);
    await messages.blankMessage(rows[0].id, 1);
    const [first] = await messages.listBySession(session.id, 1);
    expect(first.content).toBeNull();
    expect(first.deletedAt).toBeTruthy();
  });

  it('OX1 D7: keeps a thread per person; rows from before D7 without a writer are shared', async () => {
    const sessions = new AssistantCopilotSessionRepository(dataSource);
    const messages = new AssistantCopilotMessageRepository(dataSource);
    const session = await sessions.ensure(bot, 1);
    await dataSource.query(
      `INSERT INTO assistant_copilot_messages ("sessionId", seq, role, content) VALUES ($1, 0, 'assistant', 'shared')`,
      [session.id],
    );
    for (const [who, text] of [
      [1, 'from Asha'],
      [2, 'from Ravi'],
      [1, 'Asha again'],
    ] as const) {
      await messages.appendMessage(session.id, {
        role: AssistantCopilotRole.USER,
        content: text,
        createdBy: who,
      });
    }
    const asha = await messages.listBySession(session.id, 1);
    const ravi = await messages.latest(session.id, 10, 2);
    expect(asha.map((r) => r.content)).toEqual([
      'shared',
      'from Asha',
      'Asha again',
    ]);
    expect(ravi.map((r) => r.content)).toEqual(['shared', 'from Ravi']);
  });

  it('refuses values outside the CHECK constraints', async () => {
    const sessions = new AssistantCopilotSessionRepository(dataSource);
    const session = await sessions.ensure(bot, 1);
    await expect(
      dataSource.query(
        `INSERT INTO assistant_copilot_messages ("sessionId", seq, role) VALUES ($1, 1, 'system')`,
        [session.id],
      ),
    ).rejects.toThrow(/chk_assistant_copilot_messages_role/);
    await expect(
      dataSource.query(
        `INSERT INTO assistant_change_events ("chatbotId", area, origin, actor, summary)
         VALUES ($1, 'nonsense', 'form', 'person', 'x')`,
        [bot],
      ),
    ).rejects.toThrow(/chk_assistant_change_events_area/);
    await expect(
      dataSource.query(
        `INSERT INTO assistant_copilot_access_grants ("chatbotId", "staffUserId", "grantedBy", reason, "expiresAt")
         VALUES ($1, 2, 1, 'x', now() - interval '1 hour')`,
        [bot],
      ),
    ).rejects.toThrow(/chk_assistant_copilot_access_grants_window/);
  });

  it('records changes and lists them newest first with Undo on the newest per field', async () => {
    const changes = new ChangeEventService(dataSource);
    const base = {
      chatbotId: bot,
      area: ChangeArea.SETTING,
      origin: ChangeOrigin.COPILOT,
      actor: ChangeActor.COPILOT,
      field: 'tone',
      label: 'Tone',
    };
    const first = await changes.record({
      ...base,
      before: 'a',
      after: 'b',
      summary: 'one',
    });
    await new Promise((r) => setTimeout(r, 5));
    const second = await changes.record({
      ...base,
      before: 'b',
      after: 'c',
      summary: 'two',
    });
    const history = await changes.history(bot);
    expect(history.map((h) => h.id)).toEqual([second.id, first.id]);
    expect(history.map((h) => h.action)).toEqual(['undo', 'restore']);
    expect((await changes.latestFor(bot, 'tone'))?.id).toBe(second.id);
  });

  it('deletes the thread, notes, visits and history with the assistant', async () => {
    const sessions = new AssistantCopilotSessionRepository(dataSource);
    await sessions.ensure(bot, 1);
    await dataSource.query(
      `INSERT INTO assistant_copilot_decision_notes ("chatbotId", text) VALUES ($1, 'Formal tone')`,
      [bot],
    );
    await dataSource.query(
      `INSERT INTO assistant_copilot_visits ("chatbotId", "userId") VALUES ($1, 1)`,
      [bot],
    );
    await new ChangeEventService(dataSource).record({
      chatbotId: bot,
      area: ChangeArea.SETTING,
      origin: ChangeOrigin.FORM,
      actor: ChangeActor.PERSON,
      summary: 'x',
    });
    await dataSource.query(`DELETE FROM chatbots WHERE id = $1`, [bot]);
    for (const table of [
      'assistant_copilot_sessions',
      'assistant_copilot_decision_notes',
      'assistant_copilot_visits',
      'assistant_change_events',
    ]) {
      const [{ count }] = await dataSource.query(
        `SELECT count(*)::int AS count FROM ${table} WHERE "chatbotId" = $1`,
        [bot],
      );
      expect({ table, count }).toEqual({ table, count: 0 });
    }
  });

  it('prunes only past the per-assistant cap and older than the minimum age', async () => {
    const changes = new ChangeEventService(dataSource);
    await dataSource.query(
      `INSERT INTO assistant_change_events ("chatbotId", at, area, origin, actor, summary)
       SELECT $1, now() - (g || ' days')::interval, 'setting', 'form', 'person', 'old'
         FROM generate_series(1, 5) g`,
      [bot],
    );
    // Nothing is past the cap, so nothing goes however old it is.
    expect(
      await changes.prune(bot, new Date(Date.now() + 1000 * 86_400_000)),
    ).toBe(0);
  });
});

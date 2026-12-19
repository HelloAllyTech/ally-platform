import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { ModelCall } from 'src/llm/entity/model-call.entity';
import { ModelCallService } from 'src/llm/service/model-call.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { ModelCallLinkerService } from '../model-call-linker.service';

describePg('MESH5 person language on the call log (Postgres)', () => {
  let dataSource: DataSource;
  let linker: ModelCallLinkerService;
  let service: ModelCallService;
  let bot: string;

  beforeAll(async () => {
    dataSource = await openTestDataSource([ModelCall]);
    service = new ModelCallService(dataSource);
    linker = new ModelCallLinkerService(dataSource, service);
  });
  beforeEach(async () => {
    await resetTables(dataSource);
    await dataSource.query(`TRUNCATE model_calls`);
    bot = await seedChatbot(dataSource);
  });
  afterAll(() => closeTestDataSource(dataSource));

  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);

  async function conversation() {
    const [contact] = await dataSource.query(
      `INSERT INTO chatbot_contacts (chatbot_id) VALUES ($1) RETURNING id`,
      [bot],
    );
    const [row] = await dataSource.query(
      `INSERT INTO chatbot_conversations (chatbot_id, contact_id, channel, started_at, last_message_at)
       VALUES ($1, $2, 'web', now(), now()) RETURNING id`,
      [bot, contact.id],
    );
    return row.id as string;
  }

  async function message(
    conversationId: string,
    role: 'user' | 'assistant',
    text: string,
    at: Date,
    extra: { handledBy?: string; runId?: string } = {},
  ) {
    const [row] = await dataSource.query(
      `INSERT INTO chatbot_messages (conversation_id, channel, direction, role, text, handled_by, agent_run_id, "createdAt")
       VALUES ($1, 'web', $2, $3, $4, $5, $6, $7) RETURNING id`,
      [
        conversationId,
        role === 'user' ? 'inbound' : 'outbound',
        role,
        text,
        extra.handledBy ?? null,
        extra.runId ?? null,
        at,
      ],
    );
    return row.id as string;
  }

  async function call(conversationId: string, runId: string, at: Date) {
    await service.record({
      job: 'whatsapp-agent-step',
      route: 'direct',
      ok: true,
      chatbotId: bot,
      conversationId,
      runId,
      occurredAt: at,
    });
  }

  const languages = () =>
    dataSource.query(
      `SELECT run_id, person_language FROM model_calls ORDER BY occurred_at`,
    );

  async function reply(text: string, at: number) {
    const c = await conversation();
    const run = randomUUID();
    await message(c, 'user', text, ago(at + 2));
    await call(c, run, ago(at + 1));
    await call(c, run, ago(at));
    await message(c, 'assistant', 'OK.', ago(at), {
      handledBy: 'rag',
      runId: run,
    });
    return run;
  }

  it('writes the person’s language on every call of the run, as a code only', async () => {
    const en = await reply('How much is a session?', 30);
    const hi = await reply('सत्र कितने का है?', 20);
    const hinglish = await reply('session kitne ka hai yaar', 10);
    const counts = await linker.link();
    // link()'s counts keep their shape.
    expect(Object.keys(counts).sort()).toEqual([
      'askedAgain',
      'handedOver',
      'outcomes',
      'thumbs',
    ]);
    const rows: Array<{ run_id: string; person_language: string }> =
      await languages();
    const by = (run: string) =>
      rows.filter((r) => r.run_id === run).map((r) => r.person_language);
    expect(by(en)).toEqual(['en', 'en']);
    expect(by(hi)).toEqual(['hi', 'hi']);
    expect(by(hinglish)).toEqual(['hi-latn', 'hi-latn']);
    for (const r of rows) expect(r.person_language.length).toBeLessThan(8);
  });

  it('leaves a call with no linked reply alone, and never rewrites one', async () => {
    const c = await conversation();
    const run = randomUUID();
    await call(c, run, ago(5));
    await linker.link();
    expect((await languages())[0].person_language).toBeNull();
    const done = await reply('hello there, what time do you open', 3);
    await linker.link();
    await dataSource.query(
      `UPDATE model_calls SET person_language = 'hi' WHERE run_id = $1`,
      [done],
    );
    await linker.link();
    const rows: any[] = await languages();
    expect(
      rows
        .filter((r) => r.run_id === done)
        .every((r) => r.person_language === 'hi'),
    ).toBe(true);
  });
});

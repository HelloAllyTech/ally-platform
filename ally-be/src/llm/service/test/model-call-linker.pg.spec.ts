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

describePg('MESH1 call log outcome links (Postgres)', () => {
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

  const rows = () =>
    dataSource.query(
      `SELECT run_id, outcome, message_id, handed_over, asked_again, thumbs
         FROM model_calls ORDER BY occurred_at`,
    );

  it('links answered and declined to the run’s last agent step, with the reply', async () => {
    const c = await conversation();
    const answeredRun = randomUUID();
    const declinedRun = randomUUID();
    await call(c, answeredRun, ago(30));
    await call(c, answeredRun, ago(29));
    await message(c, 'user', 'How much is a session?', ago(31));
    const reply = await message(c, 'assistant', 'Rs 500.', ago(28), {
      handledBy: 'rag',
      runId: answeredRun,
    });
    await call(c, declinedRun, ago(20));
    await message(c, 'assistant', 'I don’t have that.', ago(19), {
      handledBy: 'declined',
      runId: declinedRun,
    });

    await linker.link();
    const [first, last, declined] = await rows();
    expect(first.outcome).toBeNull();
    expect(last).toMatchObject({ outcome: 'answered', message_id: reply });
    expect(declined.outcome).toBe('declined');
  });

  it('marks a handover, a repeated question and thumbs on the answering call', async () => {
    const c = await conversation();
    const run = randomUUID();
    await message(c, 'user', 'What are your opening hours on Sunday?', ago(12));
    await call(c, run, ago(11));
    const reply = await message(c, 'assistant', 'We open at 9.', ago(11), {
      handledBy: 'rag',
      runId: run,
    });
    await message(c, 'user', 'what are your opening hours on sunday', ago(8));
    await message(c, 'assistant', 'Asking the team.', ago(7), {
      handledBy: 'handover',
    });
    await dataSource.query(
      `INSERT INTO chatbot_message_feedback (message_id, chatbot_id, conversation_id, rating)
       VALUES ($1, $2, $3, 'down')`,
      [reply, bot, c],
    );

    const counts = await linker.link();
    expect(counts).toEqual({
      outcomes: 1,
      handedOver: 1,
      askedAgain: 1,
      thumbs: 1,
    });
    const [row] = await rows();
    expect(row).toMatchObject({
      outcome: 'answered',
      handed_over: true,
      asked_again: true,
      thumbs: 'down',
    });

    // Idempotent: a second pass changes nothing.
    expect(await linker.link()).toEqual({
      outcomes: 0,
      handedOver: 0,
      askedAgain: 0,
      thumbs: 0,
    });
  });
});

import { getMetadataArgsStorage } from 'typeorm';
import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { ModelCall } from 'src/llm/entity/model-call.entity';
import { ModelCallService } from '../model-call.service';

// SV3-35 (E-35): each model call says which channel it served.
describe('SV3-35 model_calls.channel', () => {
  const base = { job: 'whatsapp-agent-step', route: 'direct', ok: true };

  it('is a short, nullable column', () => {
    const column = getMetadataArgsStorage().columns.find(
      (c) => c.target === ModelCall && c.propertyName === 'channel',
    );
    expect(column?.options).toEqual(
      expect.objectContaining({ type: 'varchar', length: 16, nullable: true }),
    );
  });

  it('takes the usage context channel, and null outside one', async () => {
    const service = new ModelCallService({} as any);
    expect(service.toRow(base).channel).toBeNull();
    await usageContext.run(
      {
        channel: UsageChannel.BOT_PAGE,
        runKind: UsageKind.CUSTOMER_REPLY,
      } as never,
      async () => {
        expect(service.toRow(base).channel).toBe('bot_page');
      },
    );
  });

  it("fills an ally-ai call's channel from its conversation", async () => {
    const insert = jest.fn(async () => undefined);
    const query = jest.fn(async (sql: string) =>
      sql.includes('chatbot_conversations') ? [{ channel: 'web' }] : [],
    );
    const service = new ModelCallService({
      getRepository: () => ({ insert }),
      query,
    } as any);
    await service.record({
      ...base,
      conversationId: '0b5e4c39-7a59-4c43-9a3b-0c6f7c2d1a11',
    } as never);
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'web' }),
    );
  });
});

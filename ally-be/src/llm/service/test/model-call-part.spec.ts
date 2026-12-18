import { getMetadataArgsStorage } from 'typeorm';
import { ModelCall } from 'src/llm/entity/model-call.entity';
import { ModelCallProcessor } from 'src/llm/processor/model-call.processor';
import { ModelCallService } from '../model-call.service';

/** RO1 H: the recipe part on each call, so cost can be split by part. */
describe('RO1 H: model_calls.part', () => {
  it('is a short, nullable column named part', () => {
    const column = getMetadataArgsStorage().columns.find(
      (c) => c.target === ModelCall && c.propertyName === 'part',
    );
    expect(column?.options).toEqual(
      expect.objectContaining({ type: 'varchar', length: 90, nullable: true }),
    );
  });

  it('stores the part ally-ai sent, cut to the column, and null without one', () => {
    const service = new ModelCallService({} as any);
    const base = { job: 'whatsapp-agent-step', route: 'direct', ok: true };
    expect(service.toRow({ ...base, part: 'tables:donors' }).part).toBe(
      'tables:donors',
    );
    expect(service.toRow({ ...base, part: 'x'.repeat(200) }).part).toHaveLength(
      90,
    );
    expect(service.toRow(base).part).toBeNull();
    expect(service.toRow({ ...base, part: '' }).part).toBeNull();
  });

  it('carries the part from the ally-ai message to the row', async () => {
    const modelCalls = { record: jest.fn(async () => undefined) };
    const processor = new ModelCallProcessor(
      modelCalls as any,
      { bot: jest.fn(async () => null) } as any,
    );
    await processor.process({
      message_type: 'model_call',
      data: {
        model_call: {
          job: 'whatsapp-agent-step',
          route: 'direct',
          ok: true,
          part: 'knowledge',
        },
      },
    });
    await processor.process({
      message_type: 'model_call',
      data: {
        model_call: { job: 'whatsapp-agent-step', route: 'direct', ok: true },
      },
    });
    expect(modelCalls.record.mock.calls.map((c: any[]) => c[0].part)).toEqual([
      'knowledge',
      null,
    ]);
  });
});

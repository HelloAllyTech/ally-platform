import { getMetadataArgsStorage } from 'typeorm';
import { ModelCall } from 'src/llm/entity/model-call.entity';
import { errorCodeOf, ModelCallService } from '../model-call.service';

const PROMPT = 'My sister is not eating and I am scared';
const REPLY = 'I am sorry to hear that. Here is the helpline number';

describe('MESH1 call log: no text, ever', () => {
  const service = new ModelCallService({} as any);

  it('has no column that could hold prompt or reply text', () => {
    const columns = getMetadataArgsStorage()
      .columns.filter((c) => c.target === ModelCall)
      .map((c) => String(c.options.name ?? c.propertyName));
    expect(columns.length).toBeGreaterThan(20);
    for (const name of columns) {
      expect(name).not.toMatch(
        /prompt|reply|content|message_text|text|body|input$|output$/i,
      );
    }
    // Only short-code varchars; no unbounded text column.
    const textColumns = getMetadataArgsStorage().columns.filter(
      (c) => c.target === ModelCall && c.options.type === 'text',
    );
    expect(textColumns.map((c) => c.propertyName)).toEqual([]);
  });

  it('drops anything that is not a log field, even if a caller passes text', () => {
    const row = service.toRow({
      job: 'whatsapp-agent-step',
      route: 'openrouter',
      ok: true,
      modelServed: 'gpt-5.4-mini',
      inputTokens: 100,
      outputTokens: 20,
      ...({
        prompt: PROMPT,
        reply: REPLY,
        messages: [{ content: PROMPT }],
      } as any),
    });
    const flat = JSON.stringify(row);
    expect(flat).not.toContain(PROMPT);
    expect(flat).not.toContain(REPLY);
  });

  it('stores an error as a short code, never its message', () => {
    const error = Object.assign(new Error(`Provider said: ${PROMPT}`), {
      status: 400,
    });
    expect(errorCodeOf(error)).toBe('400');
    expect(errorCodeOf(Object.assign(new Error(PROMPT), { status: 503 }))).toBe(
      '503_no_provider',
    );
    const named = new Error(PROMPT);
    expect(errorCodeOf(named)).toBe('Error');
    const row = service.toRow({
      job: 'whatsapp-agent-step',
      route: 'openrouter',
      ok: false,
      errorCode: errorCodeOf(named),
    });
    expect(JSON.stringify(row)).not.toContain(PROMPT);
  });

  it("prefers OpenRouter's own cost, else prices from the table", () => {
    const routed = service.toRow({
      job: 'whatsapp-agent-step',
      route: 'openrouter',
      ok: true,
      costUsd: 0.000123,
    });
    expect(routed).toMatchObject({
      costMicros: '123',
      costSource: 'openrouter',
    });
    const direct = service.toRow({
      job: 'whatsapp-agent-step',
      route: 'direct',
      ok: true,
      modelServed: 'gpt-5.4-mini',
      inputTokens: 1000,
      outputTokens: 100,
    });
    expect(direct.costSource).toBe('price_table');
    expect(Number(direct.costMicros)).toBeGreaterThan(0);
  });

  it('keeps a chatbot id only when it is a uuid', () => {
    expect(
      service.toRow({
        job: 'x',
        route: 'direct',
        ok: true,
        chatbotId: 'not-a-uuid',
      }).chatbotId,
    ).toBeNull();
  });
});

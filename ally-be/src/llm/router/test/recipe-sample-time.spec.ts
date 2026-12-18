import { RecipeRehearsalService } from '../recipe/recipe-rehearsal.service';

/**
 * MESH4 demo rehearsal (18 Dec): `chatbot_messages."createdAt"` has no time zone. The sample read
 * a message's time into a Date and passed it back to fetch the chat's earlier turns; on a server
 * outside UTC the Date came back shifted and matched no message, so every test on past chats
 * found nothing. The turns are now read up to the picked message's own time, inside the database.
 */
describe('Recipe sample: no time value goes back to the database', () => {
  it('fetches a chat’s turns by the picked message’s id, never by a Date', async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const dataSource = {
      query: jest.fn(async (sql: string, params: unknown[] = []) => {
        calls.push({ sql, params });
        if (sql.includes('DISTINCT ON')) {
          return [
            {
              id: 'msg-2',
              conversation_id: 'conv-1',
              at: new Date('2026-12-16T23:16:02Z'),
            },
          ];
        }
        return [
          { id: 'msg-2', role: 'user', text: 'second question' },
          { id: 'msg-1', role: 'assistant', text: 'an answer' },
        ];
      }),
    };
    const service = new RecipeRehearsalService(
      dataSource as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const sample = await service.sampleMessages('bot-1', 5);
    expect(sample.map((s) => s.text)).toEqual(['second question']);
    const turns = calls[1];
    expect(turns.params).toEqual(['conv-1', 'msg-2']);
    expect(turns.params.some((p) => p instanceof Date)).toBe(false);
    expect(turns.sql).toContain('WHERE id = $2');
  });
});

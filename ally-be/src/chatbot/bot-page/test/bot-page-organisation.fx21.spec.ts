import { BotPageService } from '../bot-page.service';
import { startNotice } from '../../safety/chat-notice';

/**
 * FX21 TA-24: the page footer said "people at MT Aadhar Mitra", the bot's own name. The notice
 * names the organisation the bot was built in (its working copy's tenant) when there is one.
 */
describe('the organisation in the page notice (FX21 TA-24)', () => {
  const organisationOf = (query: jest.Mock) =>
    (
      BotPageService.prototype as unknown as {
        organisationOf(this: unknown, id: string): Promise<string | null>;
      }
    ).organisationOf.call({ chatbotRepository: { query } }, 'bot-1');

  it("reads the working copy's organisation", async () => {
    const query = jest.fn<Promise<unknown[]>, [string, unknown[]]>(async () => [
      { name: ' MT Aadhar Foundation ' },
    ]);
    await expect(organisationOf(query)).resolves.toBe('MT Aadhar Foundation');
    expect(query.mock.calls[0][0]).toContain('JOIN tenants');
    expect(query.mock.calls[0][1]).toEqual(['bot-1']);
  });

  it('is null with no organisation, or when the read fails (the page then names the bot)', async () => {
    await expect(organisationOf(jest.fn(async () => []))).resolves.toBeNull();
    await expect(
      organisationOf(
        jest.fn(async () => {
          throw new Error('down');
        }),
      ),
    ).resolves.toBeNull();
  });

  it('the notice says the organisation, not the bot', () => {
    expect(
      startNotice({ language: 'en', organisation: 'MT Aadhar Foundation' }),
    ).toBe(
      'You are chatting with an AI bot. The AI and people at MT Aadhar Foundation may read this chat.',
    );
  });
});

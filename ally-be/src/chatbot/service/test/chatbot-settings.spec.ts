import { DEFAULT_WHATSAPP_SETTINGS } from 'src/whatsapp/type/whatsapp-settings.type';
import { crisisHelplines } from '../../engine/crisis-helplines';
import {
  ChatbotSettingsService,
  cleanOverride,
} from '../chatbot-settings.service';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: { getUserId: () => 7, getExecutionId: () => undefined },
}));

/**
 * A bot's settings are the defaults with its changes on top. Wording is the bot's to choose; the
 * safety and cost levers only tighten, so a bot's settings screen is never a way round the
 * platform's crisis safety net or its rate limits.
 */
describe('ChatbotSettingsService', () => {
  const global = { ...DEFAULT_WHATSAPP_SETTINGS, enabled: true };
  let service: ChatbotSettingsService;
  let chatbotRepository: { update: jest.Mock };

  beforeEach(() => {
    chatbotRepository = { update: jest.fn() };
    service = new ChatbotSettingsService(
      {
        findOne: jest.fn().mockResolvedValue({ value: global }),
      } as never,
      chatbotRepository as never,
    );
  });

  it('uses the bot’s wording', () => {
    const merged = service.applyOverride(global, { declineText: 'Ask HR.' });
    expect(merged.declineText).toBe('Ask HR.');
  });

  it('never lets a bot switch the crisis classifier or consent off', () => {
    const merged = service.applyOverride(
      { ...global, crisisClassifierEnabled: true, consentRequired: true },
      { crisisClassifierEnabled: false, consentRequired: false },
    );
    expect(merged.crisisClassifierEnabled).toBe(true);
    expect(merged.consentRequired).toBe(true);
  });

  it('lets a bot be stricter than the platform', () => {
    const merged = service.applyOverride(
      { ...global, crisisClassifierEnabled: false },
      { crisisClassifierEnabled: true },
    );
    expect(merged.crisisClassifierEnabled).toBe(true);
  });

  it('only ever lowers rate limits', () => {
    const merged = service.applyOverride(global, {
      rateLimit: { perMinute: 2, perHour: 10_000 },
    });
    expect(merged.rateLimit.perMinute).toBe(2);
    expect(merged.rateLimit.perHour).toBe(global.rateLimit.perHour);
  });

  it('cannot switch a bot on against the platform switch', () => {
    const merged = service.applyOverride(
      { ...global, enabled: false },
      { enabled: true },
    );
    expect(merged.enabled).toBe(false);
  });

  it('treats a cleared field as "follow the default"', () => {
    expect(
      cleanOverride({
        declineText: '  ',
        helplineNumbers: '112',
        rateLimit: {},
      }),
    ).toEqual({ helplineNumbers: '112' });
  });

  it('shows defaults, changes and the result for the settings screen', async () => {
    const view = await service.getChatbotView({
      id: 'bot-1',
      settings: { declineText: 'Ask HR.' },
    });
    expect(view.defaults.declineText).toBe(global.declineText);
    expect(view.overrides).toEqual({ declineText: 'Ask HR.' });
    expect(view.effective.declineText).toBe('Ask HR.');
  });

  it("never gives an assistant the staff number's helpline (TF1 round 2, Sahyog N-1)", async () => {
    const staff = new ChatbotSettingsService(
      {
        findOne: jest.fn().mockResolvedValue({
          value: { ...global, helplineNumbers: 'Tele-MANAS 14416' },
        }),
      } as never,
      chatbotRepository as never,
    );
    const none = await staff.getForChatbot({ settings: {} } as never);
    expect(none.helplineNumbers).toBe('');
    expect(crisisHelplines(none)).toBe('');
    const own = await staff.getForChatbot({
      settings: {
        helplineNumbers: '+91 141 400 7110',
        helplineSource: 'owner',
        helplineConfirmedAt: '2026-11-25T10:00:00.000Z',
      },
    } as never);
    expect(crisisHelplines(own)).toBe('+91 141 400 7110');
  });

  describe('the helpline number (TF1 round 2, S-1)', () => {
    const SAATHI =
      '+91 20 4860 2525 (calls and WhatsApp chat on the same number). Open every day 10 am to 10 pm, including Sundays and public holidays.';
    const stored = () =>
      chatbotRepository.update.mock.calls[0][1].settings as Record<
        string,
        unknown
      >;

    it('stores only the numbers the owner typed', async () => {
      await service.updateChatbotSettings(
        { id: 'bot-1' },
        { helplineNumbers: SAATHI, helplineConfirm: true },
        { byOwner: true },
      );
      expect(stored()).toMatchObject({
        helplineNumbers: '+91 20 4860 2525',
        helplineSource: 'owner',
      });
    });

    it('refuses text with no number the owner just typed', async () => {
      await expect(
        service.updateChatbotSettings(
          { id: 'bot-1' },
          { helplineNumbers: 'Open 10 am to 10 pm' },
          { byOwner: true },
        ),
      ).rejects.toMatchObject({
        response: { errorCode: 'helpline_no_number' },
      });
      expect(chatbotRepository.update).not.toHaveBeenCalled();
    });

    // RX1 H3: Safety's "How people reach a person" phone is the helpline crisis replies give.
    it('a contact phone the owner types is the helpline too, confirmed', async () => {
      const settings = {
        helplineNumbers: '+91 20 4860 2525',
        helplineSource: 'template' as const,
        helplineConfirmedAt: null,
      };
      await service.updateChatbotSettings(
        { id: 'bot-1', settings },
        { ...settings, humanContact: { phone: '0731-4091122' } } as never,
        { byOwner: true },
      );
      expect(stored()).toMatchObject({
        humanContact: { phone: '0731-4091122' },
        // The number setup read and nobody confirmed is replaced, never confirmed by this save.
        helplineNumbers: '0731-4091122',
        helplineSource: 'owner',
      });
      expect(crisisHelplines(stored() as never)).toContain('0731-4091122');
    });

    // 27 Dec: a helpline setup answer once stored a contact phone the rule refuses, and every
    // later save (the age at go-live) was refused with it.
    it('saving another setting goes through beside a stored contact the rule refuses', async () => {
      const settings = { humanContact: { phone: '2754 6669' } };
      await service.updateChatbotSettings(
        { id: 'bot-1', settings } as never,
        { ...settings, audienceAge: 'adults' } as never,
        { byOwner: true },
      );
      expect(stored()).toMatchObject({ audienceAge: 'adults' });
    });

    it('a changed contact the rule refuses is still refused', async () => {
      await expect(
        service.updateChatbotSettings(
          { id: 'bot-1', settings: {} } as never,
          { humanContact: { phone: '2754 6669' } } as never,
          { byOwner: true },
        ),
      ).rejects.toThrow('at least ten digits');
      expect(chatbotRepository.update).not.toHaveBeenCalled();
    });

    it('saving another setting cleans a stored value but never confirms it', async () => {
      const settings = {
        helplineNumbers: SAATHI,
        helplineSource: 'template' as const,
        helplineConfirmedAt: null,
      };
      await service.updateChatbotSettings(
        { id: 'bot-1', settings },
        { ...settings, retentionDays: 30 } as never,
        { byOwner: true },
      );
      expect(stored()).toMatchObject({
        helplineNumbers: '+91 20 4860 2525',
        helplineSource: 'template',
      });
      expect(stored().helplineConfirmedAt ?? null).toBeNull();
    });
  });

  it('stores the cleaned changes on the bot', async () => {
    await service.updateChatbotSettings({ id: 'bot-1' }, { declineText: '' });
    expect(chatbotRepository.update).toHaveBeenCalledWith(
      { id: 'bot-1' },
      { settings: {}, updatedBy: 7 },
    );
  });
});

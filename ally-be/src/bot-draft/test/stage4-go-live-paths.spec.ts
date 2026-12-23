import { ConflictException } from '@nestjs/common';
import { BotPageStatus } from '../../chatbot/enum/bot-page.enum';
import {
  ChatbotMemberRole,
  ChatbotStatus,
} from '../../chatbot/enum/chatbot.enum';
import { ChatbotService } from '../../chatbot/service/chatbot.service';
import { BotDraftStatus, BotDraftStep } from '../enum/bot-draft.enum';
import { AssistantHomeService } from '../home/assistant-home.service';
import { BotDraftPublishService } from '../service/bot-draft-publish.service';

/**
 * Stage 4 (D10): the go-live gate on every path that makes a chatbot live. Each path refuses before
 * it writes anything when the gate says something is missing.
 */
const refusal = () =>
  new ConflictException({
    errorCode: 'go_live_incomplete',
    details: { missing: [{ item: 'safety_terms' }] },
  });

const MISSING = [
  'audience_age',
  'human_contact',
  'purpose',
  'safety_terms',
  'crisis_check',
] as const;

describe.each(MISSING)('the go-live gate refuses without %s', (item) => {
  const gate = () => ({
    assertCanGoLive: jest.fn().mockRejectedValue(
      new ConflictException({
        errorCode: 'go_live_incomplete',
        details: { missing: [{ item }] },
      }),
    ),
  });

  it('on the status switch', async () => {
    const repo = { update: jest.fn(), manager: { query: jest.fn() } };
    const goLive = gate();
    const service = new ChatbotService(
      repo as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { assert: jest.fn().mockResolvedValue({}) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      undefined,
      goLive as never,
    );
    const error = await service
      .setStatus('bot-1', ChatbotStatus.LIVE)
      .catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse().details.missing[0].item).toBe(item);
    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.manager.query).not.toHaveBeenCalled();
  });

  it('on publish', async () => {
    const chatbots = { update: jest.fn() };
    const settings = {
      getForChatbot: jest.fn(),
      updateChatbotSettings: jest.fn(),
    };
    const goLive = gate();
    const service = new BotDraftPublishService(
      {} as never,
      {} as never,
      {
        assert: jest.fn().mockResolvedValue({ chatbot: { id: 'bot-1' } }),
      } as never,
      settings as never,
      {} as never,
      {} as never,
      {} as never,
      chatbots as never,
      goLive as never,
    );
    const error = await service
      .publish(
        {
          id: 'draft-1',
          chatbotId: 'bot-1',
          step: BotDraftStep.SHARE,
          status: BotDraftStatus.ACTIVE,
          draftConfig: { purpose: 'answer' },
        } as never,
        { access: 'invite' } as never,
      )
      .catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    // UX2: with the working copy's languages, every one of which must pass.
    expect(goLive.assertCanGoLive).toHaveBeenCalledWith('bot-1', {
      purpose: 'answer',
      // FX21 TA-14: the note publish is about to write counts as the purpose too.
      purposeNote: null,
      languages: ['en'],
    });
    expect(chatbots.update).not.toHaveBeenCalled();
    expect(settings.updateChatbotSettings).not.toHaveBeenCalled();
  });

  it('on the bot page toggle', async () => {
    const dataSource = { transaction: jest.fn(), query: jest.fn() };
    const goLive = gate();
    const service = new AssistantHomeService(
      dataSource as never,
      {
        assert: jest.fn().mockResolvedValue({ role: ChatbotMemberRole.OWNER }),
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      undefined,
      undefined,
      goLive as never,
    );
    const error = await service
      .saveField('bot-1', {
        field: 'pageStatus',
        value: BotPageStatus.ON,
        version: 'x',
      })
      .catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });
});

describe('the go-live gate is not asked when nothing goes live', () => {
  it('pausing and turning the page off pass straight through', async () => {
    const goLive = { assertCanGoLive: jest.fn().mockRejectedValue(refusal()) };
    const repo = {
      update: jest.fn(),
      manager: { query: jest.fn() },
    };
    const service = new ChatbotService(
      repo as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { assert: jest.fn().mockResolvedValue({}) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      undefined,
      undefined,
      goLive as never,
    );
    jest.spyOn(service, 'get').mockResolvedValue({} as never);
    await service.setStatus('bot-1', ChatbotStatus.PAUSED);
    expect(goLive.assertCanGoLive).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalled();
  });
});

/**
 * FX2 R4 (TF3): the page toggle goes live like publishing. CR4: there is no publish limit and no
 * seats any more; going live sets the starting budget only.
 */
describe('the bot page toggle goes live like publishing (FX2 R4, CR4)', () => {
  const build = (ledger: Record<string, jest.Mock>, goLiveOk = true) => {
    const dataSource = {
      transaction: jest.fn().mockResolvedValue({
        field: 'pageStatus',
        value: BotPageStatus.ON,
        version: 'v2',
      }),
      query: jest.fn(),
    };
    const service = new AssistantHomeService(
      dataSource as never,
      {
        assert: jest.fn().mockResolvedValue({ role: ChatbotMemberRole.OWNER }),
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        assertCanGoLive: goLiveOk
          ? jest.fn().mockResolvedValue({ ok: true })
          : jest.fn().mockRejectedValue(refusal()),
      } as never,
      undefined,
      undefined,
      ledger as never,
    );
    return { service, dataSource };
  };
  const turnOn = (service: AssistantHomeService) =>
    service.saveField(
      'bot-1',
      { field: 'pageStatus', value: BotPageStatus.ON, version: 'x' },
      { record: false },
    );

  it('the go-live gate still refuses before writing', async () => {
    const ledger = { ensureStartingBudget: jest.fn() };
    const { service, dataSource } = build(ledger, false);
    await expect(turnOn(service)).rejects.toBeInstanceOf(ConflictException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(ledger.ensureStartingBudget).not.toHaveBeenCalled();
  });

  it('sets the starting budget once live, with no publish limit or seats', async () => {
    const ledger = {
      ensureStartingBudget: jest.fn().mockResolvedValue(null),
    };
    const { service } = build(ledger);
    await turnOn(service);
    expect(ledger.ensureStartingBudget).toHaveBeenCalledWith('bot-1', null);
  });

  it('turning the page off asks none of it', async () => {
    const ledger = { ensureStartingBudget: jest.fn() };
    const { service } = build(ledger);
    await service.saveField(
      'bot-1',
      { field: 'pageStatus', value: BotPageStatus.OFF, version: 'x' },
      { record: false },
    );
    expect(ledger.ensureStartingBudget).not.toHaveBeenCalled();
  });
});

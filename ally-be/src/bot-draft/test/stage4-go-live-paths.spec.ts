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
      undefined,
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

/** FX2 R4 (TF3): the page toggle skipped the publish limit, seats and the starting budget. */
describe('the bot page toggle goes live like publishing (FX2 R4)', () => {
  const build = (
    plans: Record<string, jest.Mock>,
    ledger: Record<string, jest.Mock>,
  ) => {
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
      { assertCanGoLive: jest.fn().mockResolvedValue({ ok: true }) } as never,
      undefined,
      undefined,
      plans as never,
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

  it('refuses over the plan’s publish limit before writing', async () => {
    const plans = {
      assertCanPublish: jest.fn().mockRejectedValue(refusal()),
      ensureIncludedSeats: jest.fn(),
    };
    const ledger = { ensureStartingBudget: jest.fn() };
    const { service, dataSource } = build(plans, ledger);
    await expect(turnOn(service)).rejects.toBeInstanceOf(ConflictException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(ledger.ensureStartingBudget).not.toHaveBeenCalled();
  });

  it('gives the included seats and the starting budget once live', async () => {
    const plans = {
      assertCanPublish: jest.fn().mockResolvedValue(undefined),
      ensureIncludedSeats: jest.fn().mockResolvedValue([]),
    };
    const ledger = {
      ensureStartingBudget: jest.fn().mockResolvedValue(null),
    };
    const { service } = build(plans, ledger);
    await turnOn(service);
    expect(plans.ensureIncludedSeats).toHaveBeenCalledWith(
      'bot-1',
      undefined,
      null,
    );
    expect(ledger.ensureStartingBudget).toHaveBeenCalledWith('bot-1', null);
  });

  it('turning the page off asks none of it', async () => {
    const plans = {
      assertCanPublish: jest.fn(),
      ensureIncludedSeats: jest.fn(),
    };
    const ledger = { ensureStartingBudget: jest.fn() };
    const { service } = build(plans, ledger);
    await service.saveField(
      'bot-1',
      { field: 'pageStatus', value: BotPageStatus.OFF, version: 'x' },
      { record: false },
    );
    expect(plans.assertCanPublish).not.toHaveBeenCalled();
    expect(ledger.ensureStartingBudget).not.toHaveBeenCalled();
  });
});

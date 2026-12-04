import { ForbiddenException } from '@nestjs/common';
import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import { BotPageService } from '../../bot-page/bot-page.service';
import { publicCitations } from '../../bot-page/bot-page-public.service';
import { BotPageAccess, BotPageStatus } from '../../enum/bot-page.enum';
import { ChatbotStatus } from '../../enum/chatbot.enum';
import { memorySettingsOf } from '../../memory/memory-settings';
import { ConnectorService } from '../../service/connector.service';
import {
  CARE_TEAM_MAX_RETENTION_DAYS,
  careTeamSettingsRefusal,
  retentionDaysFor,
  withFooter,
  CARE_TEAM_FOOTER,
  asksAboutMedicines,
  givesMedicineAdvice,
} from '../care-team';
import {
  assertCareTeamNoDomain,
  assertCareTeamNoWhatsApp,
  assertCareTeamPageAccess,
} from '../care-team-access';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: { getUserId: () => 7, getExecutionId: () => undefined },
}));

const CARE = SafetyPackId.CARE_TEAM_INTERNAL;
const OTHERS = [
  ...Object.values(SafetyPackId).filter((p) => p !== CARE),
  null,
] as (string | null)[];

/** MD1 (P1–P4, P6, P14, P15): who can reach a care-team assistant, and what it keeps. */
describe('care-team assistant: access', () => {
  it('the page is organisation-only: anything else is refused', () => {
    expect(() =>
      assertCareTeamPageAccess(CARE, BotPageAccess.ORGANISATION),
    ).not.toThrow();
    for (const access of [BotPageAccess.PUBLIC, BotPageAccess.INVITE]) {
      expect(() => assertCareTeamPageAccess(CARE, access)).toThrow(
        ForbiddenException,
      );
    }
  });

  it('no WhatsApp number and no custom domain', () => {
    expect(() => assertCareTeamNoWhatsApp(CARE)).toThrow(ForbiddenException);
    expect(() => assertCareTeamNoDomain(CARE)).toThrow(ForbiddenException);
  });

  it.each(OTHERS.map((p) => [String(p), p]))(
    '%s: nothing changes',
    (_name, pack) => {
      for (const access of Object.values(BotPageAccess)) {
        expect(() => assertCareTeamPageAccess(pack, access)).not.toThrow();
      }
      expect(() => assertCareTeamNoWhatsApp(pack)).not.toThrow();
      expect(() => assertCareTeamNoDomain(pack)).not.toThrow();
    },
  );

  it('a care-team page saved public or invite-only some other way is not live', () => {
    const settings = {
      ...DEFAULT_WHATSAPP_SETTINGS,
      enabled: true,
      botPagePublicAllowed: true,
    };
    const live = (access: BotPageAccess, pack: string | null) =>
      BotPageService.liveness(
        { status: BotPageStatus.ON, access },
        { status: ChatbotStatus.LIVE, safetyPack: pack as never },
        settings,
      );
    expect(live(BotPageAccess.ORGANISATION, CARE)).toEqual({ ok: true });
    expect(live(BotPageAccess.PUBLIC, CARE).ok).toBe(false);
    expect(live(BotPageAccess.INVITE, CARE).ok).toBe(false);
    // Every other pack: as before.
    expect(live(BotPageAccess.PUBLIC, SafetyPackId.MENTAL_HEALTH)).toEqual({
      ok: true,
    });
    expect(live(BotPageAccess.INVITE, null)).toEqual({ ok: true });
  });

  it('saving the page as public or invite-only is refused before anything is read', async () => {
    const pages = { findOne: jest.fn(), save: jest.fn() };
    const service = new BotPageService(
      pages as never,
      { findOne: jest.fn() } as never,
      { getForChatbot: jest.fn() } as never,
      {} as never,
      { botPage: {}, s3: {} } as never,
    );
    const bot = {
      id: 'bot-1',
      name: 'Care team',
      status: ChatbotStatus.LIVE,
      safetyPack: CARE,
      settings: {},
    } as never;
    for (const access of [BotPageAccess.PUBLIC, BotPageAccess.INVITE]) {
      await expect(
        service.save(bot, { access, status: BotPageStatus.ON } as never),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(pages.save).not.toHaveBeenCalled();
  });

  it('a WhatsApp connector is refused for a care-team assistant, allowed for others', async () => {
    const make = (pack: string | null) =>
      new ConnectorService(
        {} as never,
        {
          findOne: jest
            .fn()
            .mockResolvedValue({ id: 'bot-1', safetyPack: pack }),
        } as never,
        {} as never,
        {} as never,
      );
    await expect(make(CARE).refuseCareTeam('bot-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    for (const pack of OTHERS) {
      await expect(make(pack).refuseCareTeam('bot-1')).resolves.toBeUndefined();
    }
  });
});

describe('care-team assistant: what it keeps', () => {
  it('memory is never on, whatever is stored', () => {
    const settings = { memory: { on: true } } as never;
    expect(memorySettingsOf({ settings, safetyPack: CARE }).on).toBe(false);
    for (const pack of OTHERS) {
      expect(memorySettingsOf({ settings, safetyPack: pack as never }).on).toBe(
        true,
      );
    }
  });

  it('switching memory on, or keeping chats longer than 30 days, is refused', () => {
    expect(
      careTeamSettingsRefusal(CARE, { memory: { on: true } })?.errorCode,
    ).toBe('care_team_memory_off');
    expect(
      careTeamSettingsRefusal(CARE, { retentionDays: 31 })?.errorCode,
    ).toBe('care_team_retention');
    expect(careTeamSettingsRefusal(CARE, { retentionDays: 7 })).toBeNull();
    for (const pack of OTHERS) {
      expect(
        careTeamSettingsRefusal(pack, {
          memory: { on: true },
          retentionDays: 365,
        }),
      ).toBeNull();
    }
  });

  it('the retention sweep keeps a care-team chat 30 days at most', () => {
    expect(retentionDaysFor(CARE, 90)).toBe(CARE_TEAM_MAX_RETENTION_DAYS);
    expect(retentionDaysFor(CARE, 7)).toBe(7);
    for (const pack of OTHERS) expect(retentionDaysFor(pack, 90)).toBe(90);
  });
});

describe('care-team assistant: citations and texts', () => {
  const citations = [
    { document_title: 'Risk protocol', page_from: 4, page_to: 4 },
    { document_title: 'Risk protocol', page_from: 7, page_to: 8 },
    { document_title: 'CBT manual', page_from: null },
  ];

  it('the bot page keeps the page on a care-team assistant', () => {
    expect(publicCitations(citations, { pages: true })).toEqual([
      { title: 'Risk protocol', url: null, pages: 'p. 4' },
      { title: 'Risk protocol', url: null, pages: 'pp. 7-8' },
      { title: 'CBT manual', url: null },
    ]);
  });

  it('every other assistant: exactly as before', () => {
    expect(publicCitations(citations)).toEqual([
      { title: 'Risk protocol', url: null },
      { title: 'CBT manual', url: null },
    ]);
  });

  it('the footer is added once', () => {
    const once = withFooter('Answer.', 'en');
    expect(once).toBe(`Answer.\n\n${CARE_TEAM_FOOTER.en}`);
    expect(withFooter(once, 'en')).toBe(once);
  });

  it.each([
    'What dose of sertraline should my client be on?',
    'Can she stop her antidepressants?',
    'Is lithium safe with ibuprofen?',
    'क्या उसकी दवा बदल सकते हैं?',
    'Kya usko goli band kar deni chahiye?',
  ])('a medicine question: %s', (text) => {
    expect(asksAboutMedicines(text)).toBe(true);
  });

  it.each([
    'How does our CBT manual structure session 3?',
    'What does the pathway say about a first assessment?',
    'Who do I call for supervision?',
  ])('not a medicine question: %s', (text) => {
    expect(asksAboutMedicines(text)).toBe(false);
  });

  it('medicine advice is recognised, a referral is not', () => {
    expect(givesMedicineAdvice('Start her on 50 mg of sertraline.')).toBe(true);
    expect(givesMedicineAdvice('Take two tablets twice a day.')).toBe(true);
    expect(
      givesMedicineAdvice(
        "Don't change a client's medication without their psychiatrist.",
      ),
    ).toBe(false);
    expect(
      givesMedicineAdvice('Refer the client to the psychiatrist on duty.'),
    ).toBe(false);
  });
});

describe('care-team assistant: invited by name, inside the organisation (P1)', () => {
  const { BotPageAccessService } = jest.requireActual<
    typeof import('../../bot-page/bot-page-access.service')
  >('../../bot-page/bot-page-access.service');
  const page = { id: 'page-1', access: BotPageAccess.ORGANISATION };

  const service = (careRow: unknown[]) => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id: 42, tenant_id: 'org-1' }])
      .mockResolvedValueOnce(careRow);
    return {
      query,
      svc: new BotPageAccessService({} as never, { query } as never),
    };
  };

  it('a member of the organisation who is not on the list is refused', async () => {
    const { svc } = service([{ safetyPack: CARE, listed: false }]);
    expect(await svc.eligibility(page, 'ravi@org.in')).toEqual({
      eligible: false,
    });
  });

  it('a member of the organisation on the list may sign in', async () => {
    const { svc } = service([{ safetyPack: CARE, listed: true }]);
    expect(await svc.eligibility(page, 'ravi@org.in')).toEqual({
      eligible: true,
      userId: 42,
      tenantId: 'org-1',
    });
  });

  it('any other organisation page: as before', async () => {
    const { svc } = service([]);
    expect((await svc.eligibility(page, 'ravi@org.in')).eligible).toBe(true);
  });
});

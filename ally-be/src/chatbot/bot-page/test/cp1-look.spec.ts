import { BadRequestException } from '@nestjs/common';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import {
  SAFETY_RELEVANT,
  STAGED_FIELDS,
} from '../../../bot-draft/working-copy/staged-fields';
import { BotImageStatus } from '../../entity/bot-image.entity';
import { BotPageAccess, BotPageStatus } from '../../enum/bot-page.enum';
import { ChatbotStatus } from '../../enum/chatbot.enum';
import {
  COLOUR_REFUSED,
  PRESET_DEFAULTS,
  nearestReadable,
  presetForTemplate,
  textOnColour,
} from '../../type/page-look';
import { BotPageService } from '../bot-page.service';
import {
  lookOf,
  PageLookInvalid,
  parsePageLook,
  type PageLook,
} from '../page-look-value';
import { WELCOME_MEDIA_GONE, type WelcomeMediaSource } from '../welcome-media';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: { getUserId: () => 7, getExecutionId: () => undefined },
}));

type Row = Record<string, unknown>;

const bot = {
  id: 'bot-1',
  name: 'Sunrise Mind',
  status: ChatbotStatus.LIVE,
  persona: { displayName: 'Sunny' },
  settings: {},
};

const IMG = {
  logo: '11111111-1111-4111-8111-111111111111',
  cover: '22222222-2222-4222-8222-222222222222',
  smallCover: '33333333-3333-4333-8333-333333333333',
  avatar: '44444444-4444-4444-8444-444444444444',
};
const MEDIA = '55555555-5555-4555-8555-555555555555';

function repo(rows: Row[], query?: jest.Mock) {
  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([key, want]) => {
      if (want && typeof want === 'object' && '_value' in want) {
        const value = (want as { _value: unknown })._value;
        return Array.isArray(value)
          ? value.includes(row[key])
          : row[key] === value;
      }
      return row[key] === want;
    });
  return {
    rows,
    manager: { query: query ?? jest.fn().mockResolvedValue([]) },
    findOne: jest.fn(
      async ({ where }: { where: Row }) =>
        rows.find((r) => matches(r, where)) ?? null,
    ),
    find: jest.fn(async ({ where }: { where: Row }) =>
      rows.filter((r) => matches(r, where)),
    ),
    count: jest.fn(
      async ({ where }: { where: Row }) =>
        rows.filter((r) => matches(r, where)).length,
    ),
    save: jest.fn(async (row: Row) => {
      if (!row.id) row.id = `row-${rows.length + 1}`;
      const at = rows.findIndex((r) => r.id === row.id);
      if (at >= 0) rows[at] = { ...rows[at], ...row };
      else rows.push(row);
      return row;
    }),
  };
}

const config = {
  botPage: {
    baseUrl: 'https://app.helloally.ai/admin',
    chatUrl: 'https://app.helloally.ai/chat',
    origin: 'https://app.helloally.ai',
  },
  s3: {},
  publicApiBaseUrl: 'https://api.helloally.ai',
};

const images = [
  {
    id: IMG.logo,
    chatbotId: 'bot-1',
    status: BotImageStatus.ATTACHED,
    width: 512,
  },
  {
    id: IMG.cover,
    chatbotId: 'bot-1',
    status: BotImageStatus.ATTACHED,
    width: 1600,
  },
  {
    id: IMG.smallCover,
    chatbotId: 'bot-1',
    status: BotImageStatus.ATTACHED,
    width: 800,
  },
  {
    id: IMG.avatar,
    chatbotId: 'bot-1',
    status: BotImageStatus.ATTACHED,
    width: 256,
  },
];

/** A page saved before CP1: darkened colour, and a dark theme and cover stored before stage 7. */
const legacyPage = (): Row => ({
  id: 'page-1',
  chatbotId: 'bot-1',
  slug: 'sunrise-mind',
  publicId: 'abcd1234',
  status: BotPageStatus.ON,
  access: BotPageAccess.INVITE,
  settings: {
    branding: { title: 'Sunrise Mind', accentColour: '#336699', welcome: 'Hi' },
    brand: {
      logo: IMG.logo,
      accent: '#5599DD',
      accentContrast: '#2A6DB0',
      headingStyle: 'friendly',
      theme: 'dark',
      coverImage: IMG.cover,
      shareImage: null,
      landingImages: { hero: null, gallery: [] },
      peoplePhotos: {},
    },
  },
});

function serviceWith(
  pageRows: Row[],
  media?: WelcomeMediaSource,
  templateId: string | null = null,
) {
  const query = jest
    .fn()
    .mockResolvedValue(templateId ? [{ template_id: templateId }] : []);
  const pages = repo(pageRows, query);
  const service = new BotPageService(
    pages as never,
    { findOne: jest.fn().mockResolvedValue(bot) } as never,
    {
      getForChatbot: jest.fn(async () => ({
        ...DEFAULT_WHATSAPP_SETTINGS,
        enabled: true,
      })),
    } as never,
    {} as never,
    config as never,
    repo(images) as never,
    undefined,
    media,
  );
  return { service, pages };
}

const brandOf = (pages: { rows: Row[] }) =>
  (pages.rows[0].settings as { brand: Row }).brand;

const refusal = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    return (error as BadRequestException).getResponse() as Row;
  }
  throw new Error('expected a refusal');
};

describe('CP1: the readable colour rule', () => {
  it('picks white or near-black text, and refuses a colour neither reads on', () => {
    expect(textOnColour('#264D8E')).toBe('#FFFFFF');
    expect(textOnColour('#F5C518')).toBe('#111114');
    expect(textOnColour('#1E8878')).toBeNull();
    expect(textOnColour('#7B7B7B')).toBeNull();
  });

  it('offers the nearest readable shades either side', () => {
    const darker = nearestReadable('#1E8878', -1)!;
    const lighter = nearestReadable('#1E8878', 1)!;
    expect(textOnColour(darker)).toBe('#FFFFFF');
    expect(textOnColour(lighter)).toBe('#111114');
  });

  it('every preset colour reads', () => {
    for (const { accent } of Object.values(PRESET_DEFAULTS)) {
      expect(textOnColour(accent)).not.toBeNull();
    }
  });
});

describe('CP1: the preset a new page starts with', () => {
  it.each([
    ['lib-helpline-front-door', 'calm'],
    ['lib-wellbeing-pulse', 'calm'],
    ['lib-community-information', 'warm'],
    ['lib-clinic-front-desk', 'clinic'],
    ['coworking-space', 'bold'],
    ['coaching-institute', 'bold'],
    ['events-and-tickets', 'bold'],
    ['salon', 'minimal'],
    [null, 'minimal'],
  ])('%s → %s', (template, preset) => {
    expect(presetForTemplate(template)).toBe(preset);
  });
});

describe('CP1: a page saved before CP1', () => {
  it('reads as Minimal, light, no cover, with the colour it shows today', async () => {
    const { service } = serviceWith([legacyPage()]);
    const view = await service.view(bot as never);
    expect(view.look).toMatchObject({
      preset: 'minimal',
      accent: '#2A6DB0',
      font: null,
      theme: 'light',
      coverImage: null,
      avatar: null,
      logo: IMG.logo,
      welcome: 'Hi',
    });
  });

  it('keeps its darkened colour when the colour is sent unchanged (no silent change)', async () => {
    const { service, pages } = serviceWith([legacyPage()]);
    await service.saveBrand(bot as never, { accent: '#2A6DB0', font: 'plain' });
    expect(brandOf(pages)).toMatchObject({
      accent: '#5599DD',
      accentContrast: '#2A6DB0',
      font: 'plain',
    });
  });

  it('drops the inert dark theme and cover on its first CP1 change, never reviving them', async () => {
    const { service, pages } = serviceWith([legacyPage()]);
    await service.saveBrand(bot as never, { font: 'rounded' });
    expect(brandOf(pages)).toMatchObject({
      preset: 'minimal',
      theme: 'light',
      coverImage: null,
    });
  });
});

describe('CP1: saving the look', () => {
  it('refuses an unreadable colour with the reason and the nearest shades', async () => {
    const { service, pages } = serviceWith([legacyPage()]);
    const body = await refusal(
      service.saveBrand(bot as never, { accent: '#1E8878' }),
    );
    expect(body).toMatchObject({
      error: 'colour_unreadable',
      message: COLOUR_REFUSED,
    });
    expect(textOnColour(body.darker as string)).not.toBeNull();
    expect(textOnColour(body.lighter as string)).not.toBeNull();
    expect(pages.save).not.toHaveBeenCalled();
  });

  it('stores a readable colour as chosen, never darkened, even with dark text', async () => {
    const { service, pages } = serviceWith([legacyPage()]);
    await service.saveBrand(bot as never, { accent: '#f5c518' });
    expect(brandOf(pages)).toMatchObject({
      accent: '#F5C518',
      accentContrast: '#F5C518',
    });
  });

  it('saves the preset, font, theme, cover, picture and bubble', async () => {
    const { service } = serviceWith([legacyPage()]);
    const view = await service.saveBrand(bot as never, {
      preset: 'warm',
      font: 'friendly',
      theme: 'auto',
      coverImage: IMG.cover,
      avatar: IMG.avatar,
      bubbleColour: 'ink',
      bubblePosition: 'left',
      bubbleLabel: '  Ask Sunny ',
    });
    expect(view.look).toMatchObject({
      preset: 'warm',
      font: 'friendly',
      theme: 'auto',
      coverImage: IMG.cover,
      avatar: IMG.avatar,
      bubbleColour: 'ink',
      bubblePosition: 'left',
      bubbleLabel: 'Ask Sunny',
    });
  });

  it('refuses a cover narrower than 1200 pixels, and an image that is not this bot’s', async () => {
    const { service } = serviceWith([legacyPage()]);
    expect(
      (
        await refusal(
          service.saveBrand(bot as never, { coverImage: IMG.smallCover }),
        )
      ).message,
    ).toBe(
      'This picture is too small for a cover. Use one at least 1200 pixels wide.',
    );
    expect(
      (
        await refusal(
          service.saveBrand(bot as never, {
            avatar: '99999999-9999-4999-8999-999999999999',
          }),
        )
      ).message,
    ).toBe('That image is no longer on this good bot.');
  });

  it('refuses empty words on the bubble', async () => {
    const { service } = serviceWith([legacyPage()]);
    expect(
      (await refusal(service.saveBrand(bot as never, { bubbleLabel: '  ' })))
        .message,
    ).toBe('Add a few words for the bubble, like Ask us.');
  });

  it('takes welcome media only when it is a live picture or sound of "What it can send"', async () => {
    const none: WelcomeMediaSource = {
      liveItem: jest.fn().mockResolvedValue(null),
    };
    const { service: refused } = serviceWith([legacyPage()], none);
    expect(
      (
        await refusal(
          refused.saveBrand(bot as never, { welcomeMediaId: MEDIA }),
        )
      ).message,
    ).toBe(WELCOME_MEDIA_GONE);

    const live: WelcomeMediaSource = {
      liveItem: jest.fn().mockResolvedValue({
        id: MEDIA,
        kind: 'audio',
        title: 'Welcome in Hindi',
        url: 'https://signed/1',
        alt: null,
        caption: 'नमस्ते',
        durationSec: 18,
        width: null,
        height: null,
      }),
    };
    const { service, pages } = serviceWith([legacyPage()], live);
    await service.saveBrand(bot as never, { welcomeMediaId: MEDIA });
    expect(brandOf(pages).welcomeMediaId).toBe(MEDIA);
    expect(live.liveItem).toHaveBeenCalledWith('bot-1', MEDIA);
  });

  it("starts a new page with its template's preset", async () => {
    const { service, pages } = serviceWith(
      [],
      undefined,
      'lib-clinic-front-desk',
    );
    await service.saveBrand(bot as never, { welcome: 'Hello' });
    expect(brandOf(pages)).toMatchObject({ preset: 'clinic', theme: 'light' });
  });

  it('refuses the retired heading style, and accepts the theme and cover it brought back', async () => {
    const { service } = serviceWith([legacyPage()]);
    expect(
      (
        await refusal(
          service.saveBrand(bot as never, { headingStyle: 'modern' } as never),
        )
      ).error,
    ).toBe('look_field_retired');
    await expect(
      service.saveBrand(bot as never, { theme: 'dark', coverImage: IMG.cover }),
    ).resolves.toBeDefined();
  });
});

describe('CP1: the staged look (Publish changes)', () => {
  const look = (over: Partial<PageLook> = {}): PageLook => ({
    preset: 'calm',
    accent: null,
    font: null,
    theme: 'light',
    logo: null,
    coverImage: null,
    avatar: null,
    welcome: '',
    welcomeMediaId: null,
    bubbleColour: 'brand',
    bubblePosition: 'right',
    bubbleLabel: 'Ask us',
    startCards: null,
    ...over,
  });

  it('is a staged field that needs no safety check and costs nothing', () => {
    expect(STAGED_FIELDS).toContain('pageLook');
    expect(SAFETY_RELEVANT.has('pageLook')).toBe(false);
  });

  it('accepts a whole look and refuses a bad one, an unreadable colour with its reason', () => {
    expect(parsePageLook(look({ accent: '#f5c518' })).accent).toBe('#F5C518');
    expect(() => parsePageLook(look({ preset: 'loud' as never }))).toThrow(
      PageLookInvalid,
    );
    expect(() => parsePageLook(look({ theme: 'sepia' as never }))).toThrow(
      PageLookInvalid,
    );
    expect(() => parsePageLook(look({ accent: '#1E8878' }))).toThrow(
      COLOUR_REFUSED,
    );
  });

  it('publishes through the same checks as a direct save', async () => {
    const { service, pages } = serviceWith([legacyPage()]);
    await service.saveLook(
      bot as never,
      look({ preset: 'bold', accent: '#F5C518', theme: 'dark' }),
    );
    expect(brandOf(pages)).toMatchObject({
      preset: 'bold',
      accentContrast: '#F5C518',
      theme: 'dark',
    });
    await expect(
      service.saveLook(bot as never, look({ accent: '#1E8878' })),
    ).rejects.toThrow(BadRequestException);
  });

  it('reads back as it was saved', async () => {
    const { service, pages } = serviceWith([legacyPage()]);
    const view = await service.saveLook(
      bot as never,
      look({ preset: 'warm', welcome: 'Namaste' }),
    );
    expect(pages.save).toHaveBeenCalled();
    expect(view.look).toEqual(lookOf(view.settings));
    expect(view.look).toMatchObject({
      preset: 'warm',
      welcome: 'Namaste',
    });
  });
});

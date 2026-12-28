import {
  parseStartCardsChoice,
  StartCardsInvalid,
  type StartCard,
} from './start-cards';
import { StartCardsService } from './start-cards.service';
import { packHasCheck } from '../../bot-draft/safety-pack/pack-rules';
import { careTeamCheck } from '../care-team/care-team';
import { assertCareTeamPageAccess } from '../care-team/care-team-access';
import { offReasonOf, type OffReason } from '../safety/off-message';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { prechatFor } from './prechat-minors';
import { brandChangeOf, lookOf, type PageLook } from './page-look-value';
import {
  WELCOME_MEDIA_GONE,
  WELCOME_MEDIA_SOURCE,
  type WelcomeMedia,
  type WelcomeMediaSource,
} from './welcome-media';
import {
  COLOUR_REFUSED,
  DEFAULT_PRESET,
  PRESET_DEFAULTS,
  isPreset,
  nearestReadable,
  presetForTemplate,
  textOnColour,
} from '../type/page-look';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Raw, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { S3Service } from '../../aws/service/s3.service';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { AppConfigService } from '../../config/config.service';
import type { WhatsAppBotSettings } from '../../whatsapp/type/whatsapp-settings.type';
import { BotImage, BotImageStatus } from '../entity/bot-image.entity';
import { PublicImage, publicImage } from '../bot-image/urls';
import {
  RETIRED_BRAND_FIELDS,
  UpdateBotPageBrandDto,
} from '../dto/bot-image.dto';
import { BotPageLogoUrlDto, UpdateBotPageDto } from '../dto/bot-page.dto';
import { ChatbotPage } from '../entity/chatbot-page.entity';
import {
  ChatbotDomain,
  ChatbotDomainStatus,
} from '../entity/chatbot-domain.entity';
import { Chatbot } from '../entity/chatbot.entity';
import {
  BotPageAccess,
  BotPageStatus,
  PrechatFieldType,
} from '../enum/bot-page.enum';
import { ChatbotStatus } from '../enum/chatbot.enum';
import { ChatbotSettingsService } from '../service/chatbot-settings.service';
import {
  BOT_PAGE_BOUNDS,
  BotPageBrand,
  BotPageBranding,
  BotPageSettings,
  DEFAULT_BOT_PAGE_LIMITS,
  defaultBotPageSettings,
  mergeBotPageSettings,
  PUBLIC_ID_PATTERN,
  randomPublicId,
  RESERVED_SLUGS,
  SLUG_PATTERN,
  slugFromName,
} from '../type/bot-page.type';

/** What the Bot page tab reads: the page (or its defaults) and the platform rules around it. */
export interface BotPageView {
  /** False until the page is first saved. */
  saved: boolean;
  status: BotPageStatus;
  /** The legacy link's key; kept for older clients. Never shown or editable (stage 7). */
  slug: string;
  /** The page's address key (`/chat/<publicId>`), assigned by Ally. Null until the first save. */
  publicId: string | null;
  access: BotPageAccess;
  settings: BotPageSettings;
  /** `<chatUrl>/<publicId>`; empty until the page is first saved (it has no address yet). */
  link: string;
  /** Whether "Anyone with the link" can be chosen (the platform's `botPagePublicAllowed`). */
  publicAllowed: boolean;
  /** Whether the page answers right now, and why not. */
  live: {
    ok: boolean;
    reason?: 'page_off' | 'bot_not_live' | 'public_blocked' | 'platform_off';
  };
  /** "Daily cap reached today", from the rate limiter. Filled by the controller. */
  dailyCapReached?: boolean;
  /**
   * CP1: the published look as one value (the Look tab's starting point before go-live, and the
   * live side of the working copy's `pageLook` after).
   */
  look: PageLook;
  /** CP1: whether the page shows a helpline's full crisis block (else the compact line). */
  helplineCrisis: boolean;
  /** The automatic start cards: what the Look tab offers to choose from. */
  startCardOptions: StartCard[];
}

/** A page a visitor may reach: on, its bot live, and public only while the platform allows it. */
export interface AvailableBotPage {
  page: ChatbotPage;
  chatbot: Chatbot;
  /** With `branding.logoUrl` and `branding.accentColour` taken from `brand` where it sets them. */
  settings: BotPageSettings;
  botSettings: WhatsAppBotSettings;
  /** The brand's images on the public image route, by role. */
  brandImages: {
    logo: PublicImage | null;
    cover: PublicImage | null;
    share: PublicImage | null;
    /** CP1: the assistant's picture. */
    avatar?: PublicImage | null;
    /** CP1: the welcome's picture or sound, when it is live in "What it can send". */
    welcomeMedia?: WelcomeMedia | null;
  };
  /**
   * FX21 TA-24: the name of the organisation the bot was built in (its working copy's tenant), for
   * "people at {organisation} may read this chat". Null when there is none.
   */
  organisation?: string | null;
}

const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** TEXTS-CP1 `owner.coverTooSmall` and `owner.bubbleEmpty`, word for word. */
const COVER_MIN_WIDTH = 1200;
const COVER_TOO_SMALL =
  'This picture is too small for a cover. Use one at least 1200 pixels wide.';
const BUBBLE_LABEL_EMPTY = 'Add a few words for the bubble, like Ask us.';

@Injectable()
export class BotPageService {
  constructor(
    @InjectRepository(ChatbotPage)
    private readonly pageRepository: Repository<ChatbotPage>,
    @InjectRepository(Chatbot)
    private readonly chatbotRepository: Repository<Chatbot>,
    private readonly settingsService: ChatbotSettingsService,
    private readonly s3: S3Service,
    private readonly config: AppConfigService,
    // Last and optional so specs written before chunk 20d construct the service unchanged; Nest
    // always provides it.
    @Optional()
    @InjectRepository(BotImage)
    private readonly imageRepository?: Repository<BotImage>,
    // Stage 7: verified custom domains resolve to their page. Optional for older test wiring.
    @Optional()
    @InjectRepository(ChatbotDomain)
    private readonly domainRepository?: Repository<ChatbotDomain>,
    // CP1: the welcome's picture or sound, from MM1's library. Optional for older test wiring.
    @Optional()
    @Inject(WELCOME_MEDIA_SOURCE)
    private readonly welcomeMedia?: WelcomeMediaSource,
    // The start cards a new chat offers (the Look tab's choices).
    @Optional() private readonly startCards?: StartCardsService,
  ) {}

  /** The page's address (stage 7): `<chatUrl>/<publicId>`, never the owner-chosen slug. */
  link(publicId: string): string {
    return `${this.config.botPage.chatUrl}/${publicId}`;
  }

  /**
   * A fresh address: random, and equal to no page's public id or legacy slug, so `/chat/<id>` and
   * `/b/<slug>` can never name two pages.
   */
  async newPublicId(): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = randomPublicId();
      const taken = await this.pageRepository.findOne({
        where: [
          { publicId: candidate },
          {
            slug: Raw((alias) => `lower(${alias}) = :candidate`, { candidate }),
          },
        ],
      });
      if (!taken) return candidate;
    }
    throw new ConflictException('Could not assign an address. Try again.');
  }

  /**
   * The page a public key names (stage 7): its address (`public_id`), its legacy slug (old
   * `/b/<slug>` links and widget embeds), or a verified custom domain's host. Null when none.
   */
  async findByKey(raw: string): Promise<ChatbotPage | null> {
    const key = (raw ?? '').trim().toLowerCase().replace(/\.$/, '');
    if (!key || key.length > 253) return null;
    if (key.includes('.')) {
      if (!this.domainRepository) return null;
      const domain = await this.domainRepository.findOne({
        where: {
          host: Raw((alias) => `lower(${alias}) = :key`, { key }),
          status: ChatbotDomainStatus.VERIFIED,
        },
      });
      if (!domain) return null;
      // MD1 (P2): a care-team assistant is never served on a custom domain.
      const [bot] = ((await this.domainRepository.manager?.query(
        `SELECT safety_pack AS "safetyPack" FROM chatbots WHERE id = $1`,
        [domain.chatbotId],
      )) ?? []) as { safetyPack: string | null }[];
      if (careTeamCheck(bot?.safetyPack, 'care.internal_only')) return null;
      return this.findForChatbot(domain.chatbotId);
    }
    if (PUBLIC_ID_PATTERN.test(key)) {
      const page = await this.pageRepository.findOne({
        where: { publicId: key },
      });
      if (page) return page;
    }
    if (!SLUG_PATTERN.test(key)) return null;
    return this.pageRepository.findOne({
      where: {
        slug: Raw((alias) => `lower(${alias}) = lower(:key)`, { key }),
      },
    });
  }

  findForChatbot(chatbotId: string): Promise<ChatbotPage | null> {
    return this.pageRepository.findOne({ where: { chatbotId } });
  }

  async view(chatbot: Chatbot): Promise<BotPageView> {
    const [page, botSettings] = await Promise.all([
      this.findForChatbot(chatbot.id),
      this.settingsService.getForChatbot(chatbot),
    ]);
    const settings = mergeBotPageSettings(
      this.defaults(chatbot, botSettings),
      page?.settings,
    );
    const slug = page?.slug ?? (await this.suggestSlug(chatbot));
    const access = page?.access ?? BotPageAccess.INVITE;
    const status = page?.status ?? BotPageStatus.OFF;
    const publicId = page?.publicId ?? null;
    return {
      saved: Boolean(page),
      status,
      slug,
      publicId,
      access,
      settings,
      link: publicId ? this.link(publicId) : '',
      publicAllowed: botSettings.botPagePublicAllowed,
      live: BotPageService.liveness({ status, access }, chatbot, botSettings),
      look: lookOf(settings),
      helplineCrisis: packHasCheck(chatbot.safetyPack, 'page.helpline'),
      startCardOptions: await (
        this.startCards?.options(chatbot) ?? Promise.resolve([])
      ).catch(() => []),
    };
  }

  /**
   * Create or replace the page. Public needs the platform's permission.
   *
   * Stage 7: the address is Ally's (`publicId`, set on the first save) and `dto.slug` is ignored:
   * the stored legacy slug never changes. The look's retired words (subtitle, avatar, disclaimer,
   * footer link) are ignored too and the stored values kept, inert; only the name, the welcome
   * line and the colour and logo through `saveBrand` change how the page looks. Pre-chat questions
   * stay functional: without `prechat` in the body the stored ones are kept.
   */
  async save(chatbot: Chatbot, dto: UpdateBotPageDto): Promise<BotPageView> {
    // MD1 (P1, P2): a care-team assistant's page is organisation-only, always.
    assertCareTeamPageAccess(chatbot.safetyPack, dto.access);
    const botSettings = await this.settingsService.getForChatbot(chatbot);
    if (
      dto.access === BotPageAccess.PUBLIC &&
      !botSettings.botPagePublicAllowed
    ) {
      throw new BadRequestException(
        'Public links are turned off for now. Choose organisation or specific people.',
      );
    }
    const userId = Number(ExecutionManager.getUserId() ?? 0) || null;
    const existing = await this.findForChatbot(chatbot.id);
    const prechatIn = dto.settings.prechat ?? existing?.settings?.prechat ?? [];
    BotPageService.checkPrechat(prechatIn);
    const slug = existing?.slug ?? (await this.suggestSlug(chatbot));
    const publicId = existing?.publicId ?? (await this.newPublicId());
    const defaults = this.defaults(chatbot, botSettings).branding;
    const storedBranding: Partial<BotPageBranding> =
      existing?.settings?.branding ?? {};
    const retired = (
      key: 'subtitle' | 'avatarUrl' | 'disclaimer' | 'footerLink',
    ) => (key in storedBranding ? storedBranding[key] : defaults[key]);
    // The look is changed only through `saveBrand`, and the website widget (chunk 13) only through
    // its home field: either sent here is ignored and the stored one kept, so the Bot page tab and
    // onboarding's publish can't drop or forge them.
    const incoming = { ...dto.settings } as UpdateBotPageDto['settings'] & {
      brand?: unknown;
      widget?: unknown;
    };
    delete incoming.brand;
    delete incoming.widget;
    const settings = {
      ...incoming,
      ...(existing?.settings?.brand ? { brand: existing.settings.brand } : {}),
      ...(existing?.settings?.widget
        ? { widget: existing.settings.widget }
        : {}),
      branding: {
        logoUrl: dto.settings.branding.logoUrl || null,
        accentColour: dto.settings.branding.accentColour,
        title: dto.settings.branding.title,
        assistantName: dto.settings.branding.assistantName,
        subtitle: retired('subtitle'),
        avatarUrl: retired('avatarUrl'),
        disclaimer: retired('disclaimer'),
        footerLink: retired('footerLink'),
        welcome: (dto.settings.branding.welcome ?? storedBranding.welcome ?? '')
          .trim()
          .slice(0, BOT_PAGE_BOUNDS.maxWelcomeChars),
      },
      // RX1 G2: kept when a save leaves it out, like the widget.
      signOutOnClose:
        dto.settings.signOutOnClose ??
        existing?.settings?.signOutOnClose ??
        null,
      suggestedQuestions: dto.settings.suggestedQuestions.map((q) => q.trim()),
      limits: {
        ...DEFAULT_BOT_PAGE_LIMITS,
        ...(existing?.settings?.limits ?? {}),
        ...dto.settings.limits,
      },
      prechat: prechatIn.map((field) => ({
        id: field.id,
        label: field.label.trim(),
        type: field.type,
        required:
          field.type === PrechatFieldType.CONSENT ? true : field.required,
        ...(field.type === PrechatFieldType.CHOICE
          ? { options: (field.options ?? []).map((o) => o.trim()) }
          : {}),
        ...(field.type === PrechatFieldType.CONSENT
          ? { consentText: field.consentText!.trim() }
          : {}),
      })),
    } as BotPageSettings;
    try {
      await this.pageRepository.save({
        ...(existing ?? {}),
        chatbotId: chatbot.id,
        slug,
        publicId,
        status: dto.status,
        access: dto.access,
        settings,
        createdBy: existing?.createdBy ?? userId,
        updatedBy: userId,
      });
    } catch (error) {
      // The unique indexes decide a race between two first saves.
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException(
          'The page changed at the same time. Try again.',
        );
      }
      throw error;
    }
    return this.view(chatbot);
  }

  /**
   * Change the page's look (chunk 20d; CP1): only the fields sent. Image ids must be this bot's
   * attached images. Before the page's first save (onboarding's "Make it yours"), this creates it,
   * off, with its suggested link and the preset its use-case template suggests.
   *
   * CP1 rules:
   * - A new colour must have white or near-black text that reads at 4.5:1, or it is refused with
   *   the reason and the nearest readable shades (400 `colour_unreadable`). It is stored as chosen,
   *   never darkened. A colour sent unchanged keeps what is stored, so a page whose colour stage 7
   *   darkened keeps it (decided 7 Dec: no silent change).
   * - The first CP1 change to a page saved before CP1 gives it a preset (Minimal), and from then on
   *   its theme and cover are live; values stored before stage 7 are dropped then, not revived.
   * - A cover is at least 1200 pixels wide. The welcome's media must be a live image or sound of
   *   "What it can send".
   */
  async saveBrand(
    chatbot: Chatbot,
    dto: UpdateBotPageBrandDto,
  ): Promise<BotPageView> {
    BotPageService.rejectRetiredLook(dto);
    const existing = await this.findForChatbot(chatbot.id);
    const botSettings = await this.settingsService.getForChatbot(chatbot);
    const merged = mergeBotPageSettings(
      this.defaults(chatbot, botSettings),
      existing?.settings,
    );
    const current = merged.brand;
    const next: BotPageBrand = {
      ...current,
      ...(dto.logo !== undefined ? { logo: dto.logo } : {}),
    };

    const cp1Fields = [
      'preset',
      'font',
      'theme',
      'coverImage',
      'avatar',
      'welcomeMediaId',
      'bubbleColour',
    ] as const;
    const touchesCp1 = cp1Fields.some((key) => dto[key] !== undefined);
    if (!isPreset(current.preset) && (touchesCp1 || !existing)) {
      // The page's first CP1 look: Minimal (or its template's preset for a new page), light, no
      // cover, whatever was stored before stage 7.
      next.preset = existing
        ? DEFAULT_PRESET
        : presetForTemplate(await this.templateOf(chatbot.id));
      next.theme = 'light';
      next.coverImage = null;
    }
    if (dto.preset !== undefined) next.preset = dto.preset;
    if (dto.font !== undefined) next.font = dto.font;
    if (dto.theme !== undefined) next.theme = dto.theme;
    if (dto.coverImage !== undefined) next.coverImage = dto.coverImage;
    if (dto.avatar !== undefined) next.avatar = dto.avatar;
    if (dto.welcomeMediaId !== undefined)
      next.welcomeMediaId = dto.welcomeMediaId;
    if (dto.bubbleColour !== undefined) next.bubbleColour = dto.bubbleColour;
    if (dto.startCards !== undefined) {
      try {
        next.startCards = parseStartCardsChoice(dto.startCards);
      } catch (error) {
        if (error instanceof StartCardsInvalid) {
          throw new BadRequestException(error.message);
        }
        throw error;
      }
    }

    if (dto.accent !== undefined) {
      const shown = (
        current.accentContrast ??
        current.accent ??
        ''
      ).toUpperCase();
      const wanted = dto.accent ? dto.accent.toUpperCase() : null;
      if (!wanted) {
        next.accent = null;
        next.accentContrast = null;
      } else if (wanted !== shown) {
        if (!textOnColour(wanted)) {
          throw new BadRequestException({
            statusCode: 400,
            error: 'colour_unreadable',
            message: COLOUR_REFUSED,
            darker: nearestReadable(wanted, -1),
            lighter: nearestReadable(wanted, 1),
          });
        }
        next.accent = wanted;
        next.accentContrast = wanted;
      }
    }

    const welcome =
      dto.welcome !== undefined
        ? dto.welcome.trim().slice(0, BOT_PAGE_BOUNDS.maxWelcomeChars)
        : undefined;
    const bubbleLabel =
      dto.bubbleLabel !== undefined ? dto.bubbleLabel.trim() : undefined;
    if (bubbleLabel !== undefined && !bubbleLabel) {
      throw new BadRequestException(BUBBLE_LABEL_EMPTY);
    }

    // Only newly chosen images are checked: stored images that were removed since stay inert.
    const ids = [dto.logo, dto.coverImage, dto.avatar].filter(
      (id): id is string => Boolean(id),
    );
    if (ids.length) {
      const rows = await this.imageRepository!.find({
        where: {
          chatbotId: chatbot.id,
          id: In(ids),
          status: BotImageStatus.ATTACHED,
        },
      });
      if (new Set(rows.map((r) => r.id)).size !== new Set(ids).size) {
        throw new BadRequestException(
          'That image is no longer on this good bot.',
        );
      }
      const cover = dto.coverImage
        ? rows.find((r) => r.id === dto.coverImage)
        : undefined;
      if (cover && (cover.width ?? 0) < COVER_MIN_WIDTH) {
        throw new BadRequestException(COVER_TOO_SMALL);
      }
    }
    if (dto.welcomeMediaId) {
      const item = await this.welcomeMedia?.liveItem(
        chatbot.id,
        dto.welcomeMediaId,
      );
      if (!item) throw new BadRequestException(WELCOME_MEDIA_GONE);
    }

    const widget =
      dto.bubblePosition !== undefined || bubbleLabel !== undefined
        ? {
            ...merged.widget,
            ...(dto.bubblePosition !== undefined
              ? { position: dto.bubblePosition }
              : {}),
            ...(bubbleLabel !== undefined ? { label: bubbleLabel } : {}),
          }
        : undefined;

    const userId = Number(ExecutionManager.getUserId() ?? 0) || null;
    if (existing) {
      await this.pageRepository.save({
        ...existing,
        settings: {
          ...existing.settings,
          brand: next,
          ...(widget ? { widget } : {}),
          ...(welcome !== undefined
            ? {
                branding: {
                  ...(existing.settings?.branding ?? {}),
                  welcome,
                } as BotPageBranding,
              }
            : {}),
        },
        updatedBy: userId,
      });
    } else {
      await this.pageRepository.save({
        chatbotId: chatbot.id,
        slug: await this.suggestSlug(chatbot),
        publicId: await this.newPublicId(),
        status: BotPageStatus.OFF,
        access: BotPageAccess.INVITE,
        settings: {
          brand: next,
          ...(widget ? { widget } : {}),
          ...(welcome !== undefined
            ? { branding: { welcome } as BotPageBranding }
            : {}),
        } as BotPageSettings,
        createdBy: userId,
        updatedBy: userId,
      });
    }
    return this.view(chatbot);
  }

  /** CP1: the whole look, as Publish changes writes it from the working copy. */
  async saveLook(chatbot: Chatbot, look: PageLook): Promise<BotPageView> {
    return this.saveBrand(chatbot, brandChangeOf(look));
  }

  /** The use-case template a chatbot was made from, for its page's first preset. */
  private async templateOf(chatbotId: string): Promise<string | null> {
    try {
      const rows = (await this.pageRepository.manager.query(
        `SELECT template_id FROM chatbot_template_installs
          WHERE chatbot_id = $1 ORDER BY installed_at ASC LIMIT 1`,
        [chatbotId],
      )) as { template_id: string }[];
      return rows[0]?.template_id ?? null;
    } catch {
      return null;
    }
  }

  async slugAvailable(slug: string, chatbotId?: string): Promise<boolean> {
    const taken = await this.pageRepository.findOne({
      where: {
        slug: Raw((alias) => `lower(${alias}) = lower(:slug)`, { slug }),
      },
    });
    return !taken || taken.chatbotId === chatbotId;
  }

  async logoUploadUrl(
    chatbotId: string,
    dto: BotPageLogoUrlDto,
  ): Promise<{ presignedUrl: string; imageUrl: string }> {
    const bucket = this.config.s3.assetsBucket;
    if (!bucket) {
      throw new BadRequestException(
        'Logo uploads are not set up here. Paste a link instead.',
      );
    }
    if (!LOGO_TYPES.includes(dto.contentType)) {
      throw new BadRequestException('Use a PNG, JPEG or WebP image.');
    }
    return this.s3.getPresignedUrlForImageUpload(
      bucket,
      `bot-page-logos/${chatbotId}-${uuidv4()}`,
      dto.fileName,
      dto.fileSize,
      dto.contentType,
      LOGO_MAX_BYTES,
    );
  }

  /**
   * The page at `slug`, if a visitor may reach it now; otherwise null, and the caller answers 404
   * whatever the reason, so a link that is off, draft or blocked looks the same as one that never
   * existed.
   */
  /**
   * Stage 4: the chatbot behind a page that is archived or paused (by its team or the go-live gate),
   * so the page can show its off message with the crisis information instead of "not found".
   */
  async findOff(
    key: string,
  ): Promise<{ chatbot: Chatbot; reason: OffReason } | null> {
    const page = await this.findByKey(key);
    if (!page) return null;
    const chatbot = await this.chatbotRepository.findOne({
      where: { id: page.chatbotId },
    });
    const reason = chatbot ? offReasonOf(chatbot) : null;
    return chatbot && reason ? { chatbot, reason } : null;
  }

  /** `key`: the page's address, its legacy slug, or a verified custom domain (`findByKey`). */
  async findAvailable(key: string): Promise<AvailableBotPage | null> {
    const page = await this.findByKey(key);
    if (!page) return null;
    const chatbot = await this.chatbotRepository.findOne({
      where: { id: page.chatbotId, archivedAt: IsNull() },
    });
    if (!chatbot) return null;
    const botSettings = await this.settingsService.getForChatbot(chatbot);
    if (!BotPageService.liveness(page, chatbot, botSettings).ok) return null;
    const settings = mergeBotPageSettings(
      this.defaults(chatbot, botSettings),
      page.settings,
    );
    // Young people (Q3-fast Part 1): no name or contact questions before the chat.
    settings.prechat = prechatFor(settings.prechat, chatbot.safetyPack);
    const brandImages = await this.resolveBrand(
      page.publicId ?? page.slug,
      chatbot.id,
      settings,
    );
    const organisation = await this.organisationOf(chatbot.id);
    return { page, chatbot, botSettings, settings, brandImages, organisation };
  }

  /**
   * FX21 TA-24: the organisation's name, from the working copy's tenant (the builder's organisation
   * when it was made). The page said "people at <the bot's name>" after a rename; the bot's name is
   * not the organisation. Null when there is no working copy or tenant, or the read fails.
   */
  private async organisationOf(chatbotId: string): Promise<string | null> {
    try {
      const rows = (await this.chatbotRepository.query(
        `SELECT t.name FROM bot_drafts d JOIN tenants t ON t.id = d.tenant_id
          WHERE d.chatbot_id = $1 AND d.status <> 'abandoned'
          ORDER BY d."updatedAt" DESC LIMIT 1`,
        [chatbotId],
      )) as { name: string | null }[] | undefined;
      return rows?.[0]?.name?.trim() || null;
    } catch {
      return null;
    }
  }

  /**
   * The brand as visitors get it: image ids become URLs on the public image route (only attached
   * images; a removed one is simply absent), and `branding.logoUrl` and `branding.accentColour`
   * follow the brand where it sets them, so the OTP email and older clients match the page.
   */
  private async resolveBrand(
    key: string,
    chatbotId: string,
    settings: BotPageSettings,
  ): Promise<AvailableBotPage['brandImages']> {
    const brand = settings.brand;
    const cp1 = isPreset(brand.preset);
    // The colour to paint with: the stored one (a pre-CP1 page's stays darkened, unchanged), or
    // the preset's when a CP1 page has none of its own.
    if (brand.accentContrast)
      settings.branding.accentColour = brand.accentContrast;
    else if (cp1)
      settings.branding.accentColour = PRESET_DEFAULTS[brand.preset!].accent;
    const welcomeMedia =
      cp1 && brand.welcomeMediaId && this.welcomeMedia
        ? await this.welcomeMedia
            .liveItem(chatbotId, brand.welcomeMediaId)
            .catch(() => null)
        : null;
    const none = {
      logo: null,
      cover: null,
      share: null,
      avatar: null,
      welcomeMedia,
    };
    // Stage 7: a pre-CP1 page shows only its logo; a cover or share image it stored is inert.
    // CP1 pages also show their cover and the assistant's picture.
    const ids = [
      brand.logo,
      cp1 ? brand.coverImage : null,
      cp1 ? (brand.avatar ?? null) : null,
    ].filter((id): id is string => Boolean(id));
    if (!ids.length || !this.imageRepository) return none;
    const rows = await this.imageRepository.find({
      where: { chatbotId, id: In(ids), status: BotImageStatus.ATTACHED },
    });
    const base = this.config.publicApiBaseUrl;
    const pick = (id: string | null | undefined, size: 256 | 768 | 1600) => {
      const row = id ? rows.find((r) => r.id === id) : undefined;
      return row ? publicImage(base, key, row, size) : null;
    };
    const resolved = {
      logo: pick(brand.logo, 256),
      cover: cp1 ? pick(brand.coverImage, 1600) : null,
      share: null,
      avatar: cp1 ? pick(brand.avatar, 256) : null,
      welcomeMedia,
    };
    if (resolved.logo) settings.branding.logoUrl = resolved.logo.src;
    return resolved;
  }

  static liveness(
    page: Pick<ChatbotPage, 'status' | 'access'>,
    chatbot: Pick<Chatbot, 'status'> & Partial<Pick<Chatbot, 'safetyPack'>>,
    botSettings: Pick<WhatsAppBotSettings, 'enabled' | 'botPagePublicAllowed'>,
  ): BotPageView['live'] {
    if (page.status !== BotPageStatus.ON)
      return { ok: false, reason: 'page_off' };
    // MD1 (P1, P2): a care-team page that isn't organisation-only (saved some other way) is off.
    if (
      careTeamCheck(chatbot.safetyPack, 'care.internal_only') &&
      page.access !== BotPageAccess.ORGANISATION
    ) {
      return { ok: false, reason: 'public_blocked' };
    }
    if (chatbot.status !== ChatbotStatus.LIVE)
      return { ok: false, reason: 'bot_not_live' };
    if (!botSettings.enabled) return { ok: false, reason: 'platform_off' };
    if (
      page.access === BotPageAccess.PUBLIC &&
      !botSettings.botPagePublicAllowed
    ) {
      return { ok: false, reason: 'public_blocked' };
    }
    return { ok: true };
  }

  /** Stage 7: a look change that sends a retired field is refused, never half-applied. */
  static rejectRetiredLook(dto: object): void {
    const sent = RETIRED_BRAND_FIELDS.filter((key) => key in (dto ?? {}));
    if (sent.length) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'look_field_retired',
        message: `These can no longer be changed: ${sent.join(', ')}. The page shows its name, logo, one colour and a welcome line.`,
        fields: sent,
      });
    }
  }

  static checkSlug(raw: string): string {
    const slug = (raw ?? '').trim().toLowerCase();
    if (!SLUG_PATTERN.test(slug)) {
      throw new BadRequestException(
        'A link uses 3–48 lower-case letters, digits and single hyphens, starting and ending with a letter or digit.',
      );
    }
    if (RESERVED_SLUGS.has(slug)) {
      throw new BadRequestException(
        `"${slug}" is reserved. Choose another link.`,
      );
    }
    return slug;
  }

  static checkPrechat(fields: UpdateBotPageDto['settings']['prechat']): void {
    const ids = new Set<string>();
    for (const field of fields) {
      if (ids.has(field.id)) {
        throw new BadRequestException('Two pre-chat questions share an id.');
      }
      ids.add(field.id);
      if (field.type === PrechatFieldType.CHOICE) {
        const options = (field.options ?? [])
          .map((o) => o.trim())
          .filter(Boolean);
        if (options.length < 2) {
          throw new BadRequestException(
            `"${field.label}" needs at least two choices.`,
          );
        }
        if (new Set(options).size !== options.length) {
          throw new BadRequestException(
            `"${field.label}" lists the same choice twice.`,
          );
        }
      }
      if (
        field.type === PrechatFieldType.CONSENT &&
        !field.consentText?.trim()
      ) {
        throw new BadRequestException(
          `"${field.label}" needs the wording people agree to.`,
        );
      }
    }
  }

  private defaults(chatbot: Chatbot, botSettings: WhatsAppBotSettings) {
    return defaultBotPageSettings({
      name: chatbot.name,
      persona: chatbot.persona,
      crisisSafetyOn: botSettings.crisisClassifierEnabled,
    });
  }

  /** The bot's name as a slug, with a number added until it is free. */
  async suggestSlug(chatbot: Chatbot): Promise<string> {
    const base = slugFromName(chatbot.name);
    const candidate = RESERVED_SLUGS.has(base) ? `${base}-chat` : base;
    for (let n = 0; n < 20; n++) {
      const slug = n ? `${candidate.slice(0, 44)}-${n + 1}` : candidate;
      if (await this.slugAvailable(slug, chatbot.id)) return slug;
    }
    return `${candidate.slice(0, 39)}-${uuidv4().slice(0, 8)}`;
  }
}

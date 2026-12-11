import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import sharp from 'sharp';
import { BotImageService } from '../../chatbot/bot-image/bot-image.service';
import { BotPageService } from '../../chatbot/bot-page/bot-page.service';
import { BotImageKind } from '../../chatbot/entity/bot-image.entity';
import { Chatbot } from '../../chatbot/entity/chatbot.entity';
import { BotPagePublicService } from '../../chatbot/bot-page/bot-page-public.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ExecutionManager } from '../../common/execution/execution-manager';
import type { BotDraftEntity } from '../entity/bot-draft.entity';
import { BotDraftService } from '../service/bot-draft.service';
import { BotDraftPublishService } from '../service/bot-draft-publish.service';
import { SafetyStateService } from '../../chatbot/safety/safety-state.service';
import { SAFETY_TERMS_VERSION } from '../../chatbot/safety/safety-terms';
import { CrisisSuiteService } from '../checkup/crisis-suite.service';
import { TemplateService } from '../templates/template.service';
import { TemplateRegistryService } from '../templates/template-registry.service';

/**
 * Who may see Demos. An explicit short list, as with the roadmap owners: the page promotes Good
 * Bots to builders and is not for anyone else. Matched on the lowercased sign-in email.
 */
export const DEMO_VIEWER_EMAILS: readonly string[] = [
  'sandeep.malhotra@helloally.ai',
] as const;

/** The placeholder way to reach a person on a demo bot. */
export const DEMO_CONTACT_EMAIL = 'demo@example.com';

/** A demo bot is named so it is never mistaken for a real one in the builder's own list. */
export const DEMO_NAME_PREFIX = 'Demo · ';

export interface DemoRow {
  /** The template's id. */
  id: string;
  name: string;
  oneLiner: string;
  forWhom: string;
  icon: string;
  group: string;
  /** The template's safety pack name, a ready-made category ("Health", …); null when it has none. */
  pack: string | null;
  /** Builder-facing "About this template" fields, when the template has them. */
  about: { what?: string; evidence?: string } | null;
  /** The demo bot for this template, once it exists. */
  demo: {
    chatbotId: string;
    /** The public page's non-guessable id (the page is at /chat/<id>); null while not live. */
    publicId: string | null;
    live: boolean;
    createdAt: string;
  } | null;
}

const userId = (): number => Number(ExecutionManager.getUserId() ?? 0);

/**
 * Demos: every template as a real, published web bot, for showing builders what a template is.
 * Each demo is an ordinary bot owned by the signed-in viewer, tied to its template through the
 * template-install record, so nothing here is a second kind of bot. Making one runs the builder's
 * own path (new draft, apply the template, publish with a public page), so it passes the same
 * checks a builder's bot would.
 */
@Injectable()
export class DemosService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly registry: TemplateRegistryService,
    private readonly templates: TemplateService,
    private readonly drafts: BotDraftService,
    private readonly publisher: BotDraftPublishService,
    private readonly safetyState: SafetyStateService,
    private readonly crisis: CrisisSuiteService,
    private readonly pages: BotPagePublicService,
    private readonly botPage: BotPageService,
    private readonly botImages: BotImageService,
  ) {}

  /** The viewer's lowercased sign-in email when they may see Demos, else null. */
  private async viewerEmail(): Promise<string | null> {
    const id = userId();
    if (!id) return null;
    const [row] = (await this.dataSource.query(
      `SELECT LOWER(email) AS email FROM users WHERE id = $1`,
      [id],
    )) as { email: string | null }[];
    return row?.email && DEMO_VIEWER_EMAILS.includes(row.email)
      ? row.email
      : null;
  }

  async allowed(): Promise<boolean> {
    return Boolean(await this.viewerEmail());
  }

  /** 404 for anyone not on the list, so the page's existence is not revealed. */
  async assertAllowed(): Promise<void> {
    if (!(await this.allowed()))
      throw new NotFoundException('That page was not found.');
  }

  async list(): Promise<{ demos: DemoRow[] }> {
    await this.assertAllowed();
    const [catalogue, existing] = await Promise.all([
      this.templates.catalogue({ forSetup: true }),
      this.existing(),
    ]);
    // The catalogue's groups ("For organisations", "Self-help sessions", …) become the audience.
    const cards = catalogue.groups.flatMap((g) =>
      g.templates.map((t) => ({ ...t, group: g.name })),
    ) as {
      id: string;
      group: string;
      name: string;
      one_liner: string;
      for: string;
      icon: string;
      pack: string | null;
    }[];
    const all = await this.registry.all();
    const aboutOf = new Map(all.map((t) => [t.id, t.about ?? null]));
    const demos = cards.map((c): DemoRow => {
      const about = aboutOf.get(c.id) as
        | { what?: string; evidence?: string }
        | null
        | undefined;
      return {
        id: c.id,
        name: c.name,
        oneLiner: c.one_liner,
        forWhom: c.for,
        icon: c.icon,
        group: c.group,
        pack: c.pack,
        about: about ? { what: about.what, evidence: about.evidence } : null,
        demo: existing.get(c.id) ?? null,
      };
    });
    return { demos };
  }

  /**
   * Opens one of the viewer's own demo pages without an emailed code: the viewer is already signed
   * in, and they are the page's one invitee. Only their own demos qualify.
   */
  async enter(
    publicId: string,
    req: Request,
    res: Response,
  ): Promise<{ entered: boolean }> {
    const email = await this.viewerEmail();
    if (!email) throw new NotFoundException('That page was not found.');
    const [own] = (await this.dataSource.query(
      `SELECT c.id FROM chatbot_pages p JOIN chatbots c ON c.id = p.chatbot_id
        WHERE p.public_id = $1 AND c.created_by = $2 AND c.name LIKE $3`,
      [publicId, userId(), `${DEMO_NAME_PREFIX}%`],
    )) as { id: string }[];
    if (!own) throw new NotFoundException('That demo was not found.');
    await this.ensureLogo(own.id);
    return this.pages.enterAs(publicId, email, req, res);
  }

  /**
   * Every demo gets a logo: its first letter in the Good Bots serif and clay, on white. Made once;
   * a demo that already has one is left alone, so a builder's own logo would survive too.
   */
  private async ensureLogo(chatbotId: string): Promise<void> {
    const chatbot = await this.dataSource
      .getRepository(Chatbot)
      .findOneBy({ id: chatbotId });
    if (!chatbot) return;
    if ((await this.botPage.view(chatbot)).look.logo) return;
    const row = { name: chatbot.name };
    const letter = (row.name.replace(DEMO_NAME_PREFIX, '').match(/\p{L}/u) ?? [
      'A',
    ])[0].toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#FFFFFF"/><rect x="8" y="8" width="496" height="496" fill="none" stroke="#E3DACC" stroke-width="8"/><text x="256" y="350" font-family="Georgia, 'Times New Roman', serif" font-size="300" text-anchor="middle" fill="#A5522F">${letter}</text></svg>`;
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    const image = await this.botImages.upload(
      chatbotId,
      { buffer: png, originalname: 'logo.png', size: png.length },
      BotImageKind.LOGO,
      '',
      { rateLimit: false },
    );
    await this.botPage.saveBrand(chatbot, { logo: image.id } as never);
  }

  /** The viewer's demo bots by template: the newest one per template. */
  private async existing(): Promise<Map<string, DemoRow['demo']>> {
    const rows = (await this.dataSource.query(
      `SELECT DISTINCT ON (i.template_id)
              i.template_id AS "templateId", c.id AS "chatbotId", c."createdAt" AS "createdAt",
              c.status AS status, p.public_id AS "publicId", p.status AS "pageStatus"
         FROM chatbot_template_installs i
         JOIN chatbots c ON c.id = i.chatbot_id
         LEFT JOIN chatbot_pages p ON p.chatbot_id = c.id
        WHERE c.created_by = $1 AND c.name LIKE $2
        ORDER BY i.template_id, c."createdAt" DESC`,
      [userId(), `${DEMO_NAME_PREFIX}%`],
    )) as {
      templateId: string;
      chatbotId: string;
      createdAt: Date;
      status: string;
      publicId: string | null;
      pageStatus: string | null;
    }[];
    return new Map(
      rows.map((r) => {
        const live = r.status === 'live' && r.pageStatus === 'on';
        return [
          r.templateId,
          {
            chatbotId: r.chatbotId,
            publicId: live ? r.publicId : null,
            live,
            createdAt: new Date(r.createdAt).toISOString(),
          },
        ];
      }),
    );
  }

  /**
   * Makes the demo for one template, or returns the one that exists. Refusals from the builder's
   * own checks (safety, go-live) come back as they are, so the page can say why.
   */
  async make(templateId: string): Promise<DemoRow> {
    await this.assertAllowed();
    const { demos } = await this.list();
    const row = demos.find((d) => d.id === templateId);
    if (!row) throw new NotFoundException('That template was not found.');
    if (row.demo?.live) return row;
    // A demo made earlier that did not get live (a check failed, or the server stopped): carry on
    // with its own draft rather than starting a second one.
    let installed: BotDraftEntity;
    if (row.demo) {
      const [found] = (await this.dataSource.query(
        `SELECT id FROM bot_drafts WHERE chatbot_id = $1 ORDER BY "updatedAt" DESC LIMIT 1`,
        [row.demo.chatbotId],
      )) as { id: string }[];
      if (!found)
        throw new ConflictException({
          errorCode: 'demo_not_live',
          message: 'This demo has no setup to carry on with.',
          chatbotId: row.demo.chatbotId,
        });
      installed = await this.drafts.get(found.id);
    } else {
      const draft = await this.drafts.create({
        name: `${DEMO_NAME_PREFIX}${row.name}`.slice(0, 80),
      });
      installed = (await this.templates.installOnDraft(draft, templateId, {}))
        .draft;
    }
    const chatbotId = installed.chatbotId as string;
    // What the go-live checklist asks of every bot, filled for a demo: adults only, a placeholder
    // contact (people can always reach a person), the safety terms accepted by the viewer.
    await this.dataSource.query(
      `UPDATE chatbots
          SET settings = COALESCE(settings, '{}'::jsonb) || $2::jsonb
        WHERE id = $1`,
      [
        chatbotId,
        JSON.stringify({
          audienceAge: 'adults',
          humanContact: { email: DEMO_CONTACT_EMAIL },
        }),
      ],
    );
    await this.safetyState.acceptTerms(
      chatbotId,
      SAFETY_TERMS_VERSION,
      userId(),
    );
    // The crisis check runs for every language the bot replies in, as it does for a builder's bot.
    // Slow (minutes), which is why the page makes demos one at a time.
    await this.crisis.run(chatbotId);
    // Invite only, and the one invitee is the viewer: a demo is shown by them, signed in, never by
    // a link anyone could pass on (so the platform's public-links switch is not touched).
    const email = await this.viewerEmail();
    await this.publisher.publish(installed, {
      access: 'invite',
      emails: email ? [email] : [],
    });
    await this.ensureLogo(chatbotId);
    const after = (await this.list()).demos.find((d) => d.id === templateId);
    return after ?? row;
  }
}

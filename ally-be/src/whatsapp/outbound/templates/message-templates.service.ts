import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import {
  WHATSAPP_PROVIDER,
  WhatsAppProvider,
} from '../../type/whatsapp-provider.interface';
import {
  OutboundNumber,
  OutboundNumberService,
} from '../outbound-number.service';
import { TemplateRef } from '../outbound.types';
import {
  fromMetaTemplate,
  MetaTemplate,
  parseTemplateStatusUpdates,
  toMetaComponents,
  toMetaCreate,
} from './meta-template';
import { TemplateFieldList, TemplateFieldsService } from './template-fields';
import { templateProblems } from './template-limits';
import {
  TemplateContent,
  TemplateStatus,
  TemplateVariableMap,
} from './template.types';

/** A template as the dashboard and the send engine see it. */
export interface MessageTemplateView {
  id: string;
  wabaId: string;
  metaTemplateId: string | null;
  name: string;
  language: string;
  category: 'UTILITY' | 'MARKETING';
  status: TemplateStatus;
  rejectedReason: string | null;
  content: TemplateContent;
  variableMap: TemplateVariableMap;
  lastSyncedAt: Date | null;
  statusChangedAt: Date | null;
}

interface TemplateRow {
  id: string;
  waba_id: string;
  meta_template_id: string | null;
  /** WA-G: Gupshup's own id for the template (edits go by it); null on Meta numbers. */
  provider_template_id?: string | null;
  name: string;
  language: string;
  category: 'UTILITY' | 'MARKETING';
  status: TemplateStatus;
  rejected_reason: string | null;
  content: TemplateContent;
  variable_map: TemplateVariableMap | null;
  last_synced_at: Date | null;
  status_changed_at: Date | null;
}

const toView = (row: TemplateRow): MessageTemplateView => ({
  id: row.id,
  wabaId: row.waba_id,
  metaTemplateId: row.meta_template_id,
  name: row.name,
  language: row.language,
  category: row.category,
  status: row.status,
  rejectedReason: row.rejected_reason,
  content: row.content,
  variableMap: row.variable_map ?? {},
  lastSyncedAt: row.last_synced_at,
  statusChangedAt: row.status_changed_at,
});

/** The health safety packs: a reminder from these never says what the appointment is for. */
export const HEALTH_PACKS = new Set(['medical', 'pharmacy', 'mental_health']);

/**
 * WA-B §1: Meta message templates in Ally. Synced from Meta (the six submitted by hand come in as
 * they are), created and edited here, submitted to Meta, and kept current by the template-status
 * webhook. A template Meta would refuse never leaves Ally (`templateProblems`).
 */
@Injectable()
export class MessageTemplatesService {
  private readonly logger = LoggerService.getInstance(
    MessageTemplatesService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly numbers: OutboundNumberService,
    @Inject(WHATSAPP_PROVIDER) private readonly provider: WhatsAppProvider,
  ) {}

  /** List fields a template detail may be filled from; none for a health assistant. */
  async fields(chatbotId: string): Promise<TemplateFieldList[]> {
    const [bot]: { safety_pack: string | null }[] = await this.dataSource.query(
      `SELECT safety_pack FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    return new TemplateFieldsService(this.dataSource).available(
      chatbotId,
      HEALTH_PACKS.has(String(bot?.safety_pack ?? '')),
    );
  }

  async list(chatbotId: string): Promise<MessageTemplateView[]> {
    const number = await this.numbers.forChatbot(chatbotId);
    if (!number) return [];
    const rows: TemplateRow[] = await this.dataSource.query(
      `SELECT * FROM wa_message_templates WHERE waba_id = $1 ORDER BY name, language`,
      [number.wabaId],
    );
    return rows.map(toView);
  }

  /** Pull every template and its status from Meta. Ally's variable mapping is kept. */
  async sync(chatbotId: string): Promise<{ synced: number }> {
    const number = await this.requireNumber(chatbotId);
    return this.syncNumber(number);
  }

  async syncNumber(number: OutboundNumber): Promise<{ synced: number }> {
    if (!this.provider.listTemplates) return { synced: 0 };
    const listed = (await this.provider.listTemplates(
      number.creds,
    )) as MetaTemplate[];
    let synced = 0;
    for (const raw of listed) {
      const t = fromMetaTemplate(raw);
      if (!t.content.name || !t.content.language) continue;
      // WA-G: a Gupshup number's list also gives Gupshup's own id; Meta's never does (null).
      const providerTemplateId =
        (raw as { provider_template_id?: string }).provider_template_id ?? null;
      await this.dataSource.query(
        `INSERT INTO wa_message_templates
           (waba_id, business_number_id, meta_template_id, name, language, category, status,
            rejected_reason, content, last_synced_at, status_changed_at, provider_template_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), now(), $10)
         ON CONFLICT (waba_id, name, language) DO UPDATE SET
           meta_template_id = EXCLUDED.meta_template_id,
           provider_template_id = COALESCE(EXCLUDED.provider_template_id,
                                           wa_message_templates.provider_template_id),
           category = EXCLUDED.category,
           rejected_reason = EXCLUDED.rejected_reason,
           content = EXCLUDED.content,
           last_synced_at = now(),
           status_changed_at = CASE WHEN wa_message_templates.status <> EXCLUDED.status
                                    THEN now() ELSE wa_message_templates.status_changed_at END,
           status = EXCLUDED.status,
           "updatedAt" = now()`,
        [
          number.wabaId,
          number.businessNumberId,
          t.metaTemplateId,
          t.content.name,
          t.content.language,
          t.content.category,
          t.status,
          t.rejectedReason,
          JSON.stringify(t.content),
          providerTemplateId,
        ],
      );
      synced += 1;
    }
    return { synced };
  }

  /** Save a new template; with `submit`, send it to Meta for review at once. */
  async create(
    chatbotId: string,
    input: {
      content: TemplateContent;
      variableMap?: TemplateVariableMap;
      submit?: boolean;
    },
    userId?: number,
  ): Promise<MessageTemplateView> {
    const number = await this.requireNumber(chatbotId);
    const content = normaliseContent(input.content);
    const variableMap = input.variableMap ?? {};
    await this.assertFits(chatbotId, content, variableMap);
    const existing: { id: string }[] = await this.dataSource.query(
      `SELECT id FROM wa_message_templates WHERE waba_id = $1 AND name = $2 AND language = $3`,
      [number.wabaId, content.name, content.language],
    );
    if (existing.length) {
      throw new ConflictException({
        errorCode: 'template_exists',
        message: 'A template with this name and language already exists.',
      });
    }
    const [row]: TemplateRow[] = await this.dataSource.query(
      `INSERT INTO wa_message_templates
         (waba_id, business_number_id, name, language, category, status, content, variable_map,
          created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, 'draft', $6, $7, $8)
       RETURNING *`,
      [
        number.wabaId,
        number.businessNumberId,
        content.name,
        content.language,
        content.category,
        JSON.stringify(content),
        JSON.stringify(variableMap),
        userId ?? null,
      ],
    );
    return input.submit ? this.submit(chatbotId, row.id) : toView(row);
  }

  /**
   * Change a template. A draft just changes; one Meta knows (pending, approved, rejected, paused)
   * is sent to Meta again and waits for review. The name and language never change: they're
   * Meta's key.
   */
  async update(
    chatbotId: string,
    id: string,
    input: {
      content?: Partial<TemplateContent>;
      variableMap?: TemplateVariableMap;
      submit?: boolean;
    },
  ): Promise<MessageTemplateView> {
    const number = await this.requireNumber(chatbotId);
    const row = await this.findRow(number.wabaId, id);
    const content = normaliseContent({
      ...row.content,
      ...(input.content ?? {}),
      name: row.name,
      language: row.language,
    });
    const variableMap = input.variableMap ?? row.variable_map ?? {};
    await this.assertFits(chatbotId, content, variableMap);
    const contentChanged =
      JSON.stringify(content) !== JSON.stringify(row.content);
    await this.dataSource.query(
      `UPDATE wa_message_templates
          SET content = $2, category = $3, variable_map = $4, "updatedAt" = now()
        WHERE id = $1`,
      [
        id,
        JSON.stringify(content),
        content.category,
        JSON.stringify(variableMap),
      ],
    );
    if (row.status === 'draft') {
      return input.submit
        ? this.submit(chatbotId, id)
        : this.get(number.wabaId, id);
    }
    if (contentChanged || input.submit) {
      // WA-G: a Gupshup template is edited by Gupshup's id; a Meta one by Meta's, as before.
      const editId = row.provider_template_id ?? row.meta_template_id;
      if (!editId || !this.provider.editTemplate) {
        return this.submit(chatbotId, id);
      }
      await this.provider.editTemplate(
        editId,
        { category: content.category, components: toMetaComponents(content) },
        number.creds,
      );
      await this.setStatus(id, 'pending', null);
    }
    return this.get(number.wabaId, id);
  }

  /** Send a draft (or a template Meta lost) to Meta for review. */
  async submit(chatbotId: string, id: string): Promise<MessageTemplateView> {
    const number = await this.requireNumber(chatbotId);
    const row = await this.findRow(number.wabaId, id);
    await this.assertFits(chatbotId, row.content, row.variable_map ?? {});
    if (!this.provider.createTemplate) {
      throw new BadRequestException({
        errorCode: 'templates_unsupported',
        message: 'This WhatsApp provider cannot submit templates.',
      });
    }
    const created = await this.provider.createTemplate(
      toMetaCreate(row.content) as unknown as Record<string, unknown>,
      number.creds,
    );
    if (created.providerTemplateId) {
      // WA-G (Gupshup): Gupshup's id now, Meta's once Meta gives one (until then the status
      // webhook matches by name and language).
      await this.dataSource.query(
        `UPDATE wa_message_templates
            SET meta_template_id = $2, provider_template_id = $3, "updatedAt" = now()
          WHERE id = $1`,
        [id, created.id || null, created.providerTemplateId],
      );
    } else {
      await this.dataSource.query(
        `UPDATE wa_message_templates SET meta_template_id = $2, "updatedAt" = now() WHERE id = $1`,
        [id, created.id],
      );
    }
    const status = created.status
      ? (fromMetaTemplate({ status: created.status }).status as TemplateStatus)
      : 'pending';
    await this.setStatus(id, status, null);
    return this.get(number.wabaId, id);
  }

  /** Only Ally's side: which fact fills each variable. Allowed on approved templates too. */
  async setVariableMap(
    chatbotId: string,
    id: string,
    variableMap: TemplateVariableMap,
  ): Promise<MessageTemplateView> {
    const number = await this.requireNumber(chatbotId);
    const row = await this.findRow(number.wabaId, id);
    await this.assertFits(chatbotId, row.content, variableMap);
    await this.dataSource.query(
      `UPDATE wa_message_templates SET variable_map = $2, "updatedAt" = now() WHERE id = $1`,
      [id, JSON.stringify(variableMap)],
    );
    return this.get(number.wabaId, id);
  }

  /**
   * The webhook's `message_template_status_update` changes. Matched by Meta's id, else by account,
   * name and language. A template Ally doesn't know yet is left for the next sync.
   */
  async recordStatusUpdates(body: unknown): Promise<number> {
    let updated = 0;
    for (const update of parseTemplateStatusUpdates(body)) {
      try {
        const result: unknown = await this.dataSource.query(
          `UPDATE wa_message_templates
              SET status_changed_at = CASE WHEN status <> $1 THEN now() ELSE status_changed_at END,
                  status = $1,
                  rejected_reason = CASE WHEN $1 = 'rejected' THEN $2
                                         WHEN $1 = 'approved' THEN NULL
                                         ELSE COALESCE($2, rejected_reason) END,
                  "updatedAt" = now()
            WHERE ($3::varchar IS NOT NULL AND meta_template_id = $3)
               OR ($3::varchar IS NULL AND waba_id = $4 AND name = $5 AND language = $6)
            RETURNING id`,
          [
            update.status,
            update.reason,
            update.metaTemplateId,
            update.wabaId,
            update.name,
            update.language,
          ],
        );
        // An UPDATE … RETURNING comes back from TypeORM as [rows, affected].
        updated +=
          Array.isArray(result) && Array.isArray(result[0])
            ? (result[0] as unknown[]).length
            : Array.isArray(result)
              ? result.length
              : 0;
      } catch (error) {
        this.logger.warn(
          `[WA-B] template status not recorded: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
    return updated;
  }

  /** An approved template on this account, by name and language; null when there's none. */
  async findApproved(
    wabaId: string,
    ref: TemplateRef,
  ): Promise<MessageTemplateView | null> {
    const rows: TemplateRow[] = await this.dataSource.query(
      ref.id
        ? `SELECT * FROM wa_message_templates WHERE waba_id = $1 AND id = $2`
        : `SELECT * FROM wa_message_templates WHERE waba_id = $1 AND name = $2
             ORDER BY (language = $3) DESC, (split_part(language, '_', 1) = split_part($3, '_', 1)) DESC
             LIMIT 1`,
      ref.id ? [wabaId, ref.id] : [wabaId, ref.name, ref.language],
    );
    const row = rows[0];
    return row && row.status === 'approved' ? toView(row) : null;
  }

  private async get(wabaId: string, id: string): Promise<MessageTemplateView> {
    return toView(await this.findRow(wabaId, id));
  }

  private async findRow(wabaId: string, id: string): Promise<TemplateRow> {
    const rows: TemplateRow[] = await this.dataSource.query(
      `SELECT * FROM wa_message_templates WHERE id = $1 AND waba_id = $2`,
      [id, wabaId],
    );
    if (!rows[0]) throw new NotFoundException('Template not found');
    return rows[0];
  }

  private async setStatus(
    id: string,
    status: TemplateStatus,
    reason: string | null,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE wa_message_templates
          SET status = $2, rejected_reason = $3, status_changed_at = now(), "updatedAt" = now()
        WHERE id = $1`,
      [id, status, reason],
    );
  }

  private async requireNumber(chatbotId: string): Promise<OutboundNumber> {
    const number = await this.numbers.forChatbot(chatbotId);
    if (!number) {
      throw new BadRequestException({
        errorCode: 'no_whatsapp_number',
        message: 'This assistant has no WhatsApp number connected.',
      });
    }
    return number;
  }

  private async assertFits(
    chatbotId: string,
    content: TemplateContent,
    variableMap: TemplateVariableMap,
  ): Promise<void> {
    const [bot]: { safety_pack: string | null }[] = await this.dataSource.query(
      `SELECT safety_pack FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const health = HEALTH_PACKS.has(String(bot?.safety_pack ?? ''));
    const problems = templateProblems(content, { variableMap, health });
    // A detail filled from a list field: that field must still exist and be one a message may say.
    if (
      !problems.length &&
      !(await new TemplateFieldsService(this.dataSource).allOffered(
        chatbotId,
        variableMap,
        health,
      ))
    )
      problems.push('variable_field_unknown');
    if (problems.length) {
      throw new BadRequestException({
        errorCode: 'template_invalid',
        problems,
        message: `The template doesn't meet WhatsApp's rules: ${problems.join(', ')}`,
      });
    }
  }
}

function normaliseContent(content: TemplateContent): TemplateContent {
  return {
    name: String(content.name ?? '').trim(),
    language: String(content.language ?? '').trim(),
    category: content.category === 'MARKETING' ? 'MARKETING' : 'UTILITY',
    ...(content.header?.trim() ? { header: content.header.trim() } : {}),
    body: String(content.body ?? '').trim(),
    bodyExamples: (content.bodyExamples ?? []).map((e) =>
      String(e ?? '').trim(),
    ),
    ...(content.footer?.trim() ? { footer: content.footer.trim() } : {}),
    ...(content.buttons?.length
      ? { buttons: content.buttons.map((b) => String(b ?? '').trim()) }
      : {}),
  };
}

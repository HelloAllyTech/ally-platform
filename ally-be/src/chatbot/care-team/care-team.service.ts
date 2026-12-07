import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { ChatbotMemberRole } from '../enum/chatbot.enum';
import { ChatbotAccessService } from '../service/chatbot-access.service';
import { careTeamCheck } from './care-team';
import { careTeamOf, type CareTeamSettings } from './care-team-settings';

/** MD1: TEXTS-MD1.md, approved 4 Dec 2026. */
export const CARE_TEAM_ROUTE_COPY = {
  notCareTeam: 'This isn’t a care team assistant.',
  nameNeeded: 'Write the clinical lead’s name.',
  noDocuments:
    'Add your documents first, then ask your clinical lead to approve them.',
} as const;

export interface CareTeamDocumentView {
  id: string;
  title: string;
  /** Approved by the clinical lead: staff are answered from it. */
  approved: boolean;
}

export interface CareTeamView extends CareTeamSettings {
  documents: CareTeamDocumentView[];
  /** Documents added since the last approval: staff aren't answered from them yet (D6). */
  waiting: number;
}

/**
 * MD1: the care-team assistant's own settings: the clinical lead's approval of its documents (G1,
 * D6) and its crisis procedure (T4). Owners approve and change; any member can see them.
 */
@Injectable()
export class CareTeamService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
  ) {}

  async view(chatbotId: string): Promise<CareTeamView> {
    await this.access.assert(chatbotId, ChatbotMemberRole.VIEWER);
    const settings = await this.settingsOf(chatbotId);
    const care = careTeamOf(settings);
    const approved = new Set(care.approval?.documentIds ?? []);
    const documents = (await this.documentsOf(chatbotId)).map((d) => ({
      ...d,
      approved: approved.has(d.id),
    }));
    return {
      ...care,
      documents,
      waiting: documents.filter((d) => !d.approved).length,
    };
  }

  /**
   * G1: the clinical lead approves every document the assistant has now, with their name and the
   * date. A document added later waits for the next approval (D6).
   */
  async approve(chatbotId: string, name: string): Promise<CareTeamView> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    const who = (name ?? '').trim().slice(0, 120);
    if (!who) throw new BadRequestException(CARE_TEAM_ROUTE_COPY.nameNeeded);
    await this.settingsOf(chatbotId);
    const documents = await this.documentsOf(chatbotId);
    if (!documents.length) {
      throw new BadRequestException(CARE_TEAM_ROUTE_COPY.noDocuments);
    }
    await this.writeCareTeam(chatbotId, {
      approval: {
        name: who,
        at: new Date().toISOString(),
        byUserId: Number(ExecutionManager.getUserId() ?? 0) || null,
        documentIds: documents.map((d) => d.id),
      },
    });
    return this.view(chatbotId);
  }

  /** T4: the supervisor and crisis procedure, quoted after the client-risk line. */
  async setProcedure(
    chatbotId: string,
    procedure: string,
  ): Promise<CareTeamView> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    await this.settingsOf(chatbotId);
    const text = (procedure ?? '').trim().slice(0, 500);
    await this.writeCareTeam(chatbotId, { procedure: text || null });
    return this.view(chatbotId);
  }

  /** The assistant's settings, or 404 / 403 when it isn't a care-team assistant. */
  private async settingsOf(chatbotId: string): Promise<unknown> {
    const [row] = (await this.dataSource.query(
      `SELECT settings, safety_pack AS "safetyPack" FROM chatbots WHERE id = $1`,
      [chatbotId],
    )) as { settings: unknown; safetyPack: string | null }[];
    if (!row) throw new NotFoundException('That assistant was not found.');
    if (!careTeamCheck(row.safetyPack, 'care.approved_documents')) {
      throw new ForbiddenException({
        errorCode: 'not_care_team',
        message: CARE_TEAM_ROUTE_COPY.notCareTeam,
      });
    }
    return row.settings;
  }

  private async documentsOf(
    chatbotId: string,
  ): Promise<{ id: string; title: string }[]> {
    return (await this.dataSource.query(
      `SELECT cd.document_id::text AS id, COALESCE(d.title, '') AS title
         FROM chatbot_documents cd
         LEFT JOIN kb_documents d ON d.id = cd.document_id
        WHERE cd.chatbot_id = $1
        ORDER BY d.title NULLS LAST`,
      [chatbotId],
    )) as { id: string; title: string }[];
  }

  /** Merges into `settings.careTeam` in one statement, so nothing else in settings is touched. */
  private async writeCareTeam(
    chatbotId: string,
    patch: Partial<CareTeamSettings>,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE chatbots
          SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{careTeam}',
                COALESCE(settings->'careTeam', '{}'::jsonb) || $2::jsonb)
        WHERE id = $1`,
      [chatbotId, JSON.stringify(patch)],
    );
  }
}

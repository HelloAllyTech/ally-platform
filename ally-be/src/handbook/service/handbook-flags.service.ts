import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HandbookFeedback } from '../entity/handbook-feedback.entity';
import { HandbookFeedbackStatus } from '../enum/handbook.enum';
import { HandbookFlagView } from '../type/handbook-public.types';

const FLAGS_LIMIT = 500;

/**
 * Staff side of reader feedback: the "Reader flags" inbox (plans/book-ai §10.5). A flag is a row of
 * `handbook_feedback`, joined to the chapter's live title. Its text is reader-typed and may hold
 * personal details, so it is returned to staff and never logged.
 */
@Injectable()
export class HandbookFlagsService {
  constructor(private readonly dataSource: DataSource) {}

  private async bookId(slug: string): Promise<string> {
    const rows = await this.dataSource.query(
      `SELECT id FROM handbooks WHERE slug = $1 LIMIT 1`,
      [slug],
    );
    if (!rows[0]) throw new NotFoundException('Handbook not found');
    return rows[0].id as string;
  }

  private toView(r: Record<string, unknown>): HandbookFlagView {
    return {
      id: r.id as string,
      nodeId: r.node_id as string,
      chapterTitle: (r.title as string) ?? '',
      revision: Number(r.revision),
      kind: r.kind as string,
      text: (r.text as string | null) ?? null,
      status: r.status as HandbookFlagView['status'],
      at: (r.created_at as Date).toISOString(),
    };
  }

  private static readonly SELECT = `
    SELECT f.id, f.node_id, n.title, f.revision, f.kind, f.text, f.status, f.created_at
      FROM handbook_feedback f
      JOIN handbook_nodes n ON n.id = f.node_id`;

  /** Newest first. `status` narrows to one state; anything else is a 400. */
  async list(
    slug: string,
    status?: string,
  ): Promise<{ flags: HandbookFlagView[] }> {
    const id = await this.bookId(slug);
    if (
      status !== undefined &&
      status !== '' &&
      !Object.values(HandbookFeedbackStatus).includes(
        status as HandbookFeedbackStatus,
      )
    ) {
      throw new BadRequestException('Unknown status');
    }
    const rows = await this.dataSource.query(
      `${HandbookFlagsService.SELECT}
        WHERE f.handbook_id = $1 AND ($2::text IS NULL OR f.status = $2)
        ORDER BY f.created_at DESC, f.id
        LIMIT ${FLAGS_LIMIT}`,
      [id, status ? status : null],
    );
    return { flags: rows.map((r: Record<string, unknown>) => this.toView(r)) };
  }

  async setStatus(
    slug: string,
    flagId: string,
    status: 'seen' | 'resolved',
  ): Promise<HandbookFlagView> {
    const id = await this.bookId(slug);
    const result = await this.dataSource
      .getRepository(HandbookFeedback)
      .update(
        { id: flagId, handbookId: id },
        { status: status as HandbookFeedbackStatus },
      );
    if (!result.affected) throw new NotFoundException('Flag not found');
    const rows = await this.dataSource.query(
      `${HandbookFlagsService.SELECT} WHERE f.id = $1 AND f.handbook_id = $2`,
      [flagId, id],
    );
    return this.toView(rows[0]);
  }
}

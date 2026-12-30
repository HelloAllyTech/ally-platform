import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import {
  StrategyEditKind,
  StrategyElementStatus,
} from '../enum/strategy-agent.enum';
import { StrategyEdit } from '../entity/strategy-edit.entity';
import type { StrategyChangeNote } from '../type/strategy-agent.type';
import { StrategyAgentSettingsService } from './strategy-agent-settings.service';
import { StrategyDocumentService } from './strategy-document.service';
import { StrategyModelService } from './strategy-model.service';

const MAX_EDIT = 2000;
/** Enough of a statement to know which one it was, in the list of what changed. */
const short = (t: string) => (t.length > 200 ? `${t.slice(0, 200)}…` : t);

/**
 * The owner's direct edits and comments on the document (decision D5). An edit is an owner
 * decision: it is applied to the model at once, without a model call, and published as a new
 * version. A comment is a note to the agent, read by the next deep pass.
 */
@Injectable()
export class StrategyEditService {
  constructor(
    @InjectRepository(StrategyEdit)
    private readonly edits: Repository<StrategyEdit>,
    private readonly model: StrategyModelService,
    private readonly documents: StrategyDocumentService,
    private readonly settings: StrategyAgentSettingsService,
  ) {}

  async edit(
    sectionKey: string,
    input: { elementId?: string | null; text: string },
    userId: number,
  ): Promise<{ editId: string; version: number }> {
    const text = String(input.text ?? '').trim();
    if (!text) throw new BadRequestException('Write the new wording first.');
    if (text.length > MAX_EDIT) {
      throw new BadRequestException(`Keep it under ${MAX_EDIT} characters.`);
    }
    const keys = await this.model.activeSectionKeys();
    if (!keys.includes(sectionKey))
      throw new NotFoundException('That section no longer exists.');
    let previous: string | null = null;
    if (input.elementId) {
      const element = await this.model.findElement(input.elementId);
      if (!element || element.retiredAt) {
        throw new NotFoundException(
          'That statement was removed. Refresh the document.',
        );
      }
      previous = element.statement;
    }
    const saved = await this.edits.save(
      this.edits.create({
        kind: StrategyEditKind.EDIT,
        sectionKey,
        elementId: input.elementId ?? null,
        body: text,
        previous,
        createdBy: userId,
        processedAt: new Date(),
      }),
    );
    const settings = await this.settings.get();
    const result = await this.model.applyChanges(
      [
        {
          op: input.elementId ? 'update' : 'add',
          ...(input.elementId ? { elementId: input.elementId } : {}),
          sectionKey,
          statement: text,
          status: StrategyElementStatus.DECIDED,
          confidence: 0.9,
          addSources: { editIds: [saved.id] },
          reason: input.elementId
            ? 'You edited this statement.'
            : 'You added this statement.',
        },
      ],
      'owner',
      { recheckDays: settings.recheckDays },
    );
    return this.publish(saved.id, result.applied);
  }

  /**
   * 12-29 (owner): takes a statement out of the strategy. It leaves the document at once, as a new
   * version; the statement, its sources and every earlier version stay, and it can be put back.
   */
  async remove(
    elementId: string,
    userId: number,
  ): Promise<{ editId: string; version: number }> {
    const element = await this.model.findElement(elementId);
    if (!element || element.retiredAt) {
      throw new NotFoundException(
        'That statement was already removed. Refresh the document.',
      );
    }
    const saved = await this.log(StrategyEditKind.REMOVE, element, userId);
    const result = await this.model.applyChanges(
      [
        {
          op: 'retire',
          elementId,
          sectionKey: element.sectionKey,
          addSources: { editIds: [saved.id] },
          reason: `You removed "${short(element.statement)}"`,
        },
      ],
      'owner',
    );
    return this.publish(saved.id, result.applied);
  }

  /** Puts a removed statement back as it was, as a new version. */
  async restore(
    elementId: string,
    userId: number,
  ): Promise<{ editId: string; version: number }> {
    const element = await this.model.findElement(elementId);
    if (!element) throw new NotFoundException('That statement was not found.');
    const keys = await this.model.activeSectionKeys();
    if (!keys.includes(element.sectionKey))
      throw new BadRequestException(
        'Its section is no longer part of the strategy, so it cannot go back.',
      );
    if (!(await this.model.restore(elementId)))
      throw new ConflictException('It is already in the strategy.');
    const saved = await this.log(StrategyEditKind.RESTORE, element, userId);
    return this.publish(saved.id, [
      {
        sectionKey: element.sectionKey,
        summary: `You put back "${short(element.statement)}"`,
      },
    ]);
  }

  /** What was taken out, the latest first, by the owner or by the agent. */
  async removed() {
    return (await this.model.removed()).map((e) => ({
      id: e.id,
      sectionKey: e.sectionKey,
      statement: e.statement,
      status: e.status,
      removedAt: e.retiredAt!.toISOString(),
    }));
  }

  private log(
    kind: StrategyEditKind,
    element: { id: string; sectionKey: string; statement: string },
    userId: number,
  ): Promise<StrategyEdit> {
    return this.edits.save(
      this.edits.create({
        kind,
        sectionKey: element.sectionKey,
        elementId: element.id,
        body: element.statement,
        createdBy: userId,
        processedAt: new Date(),
      }),
    );
  }

  /** The document as it now is, as a new version. The score is the last one until a critic runs. */
  private async publish(
    editId: string,
    applied: StrategyChangeNote[],
  ): Promise<{ editId: string; version: number }> {
    const latest = await this.documents.latest();
    const version = await this.documents.publish({
      model: await this.model.snapshot(),
      score:
        latest?.score === null || latest?.score === undefined
          ? null
          : Number(latest.score),
      changeSummary: applied.map((n) => ({ ...n, editIds: [editId] })),
    });
    return { editId, version: version.version };
  }

  async comment(
    sectionKey: string,
    text: string,
    userId: number,
  ): Promise<{ editId: string }> {
    const body = String(text ?? '').trim();
    if (!body) throw new BadRequestException('Write a comment first.');
    if (body.length > MAX_EDIT)
      throw new BadRequestException(`Keep it under ${MAX_EDIT} characters.`);
    const keys = await this.model.activeSectionKeys();
    if (!keys.includes(sectionKey))
      throw new NotFoundException('That section no longer exists.');
    const saved = await this.edits.save(
      this.edits.create({
        kind: StrategyEditKind.COMMENT,
        sectionKey,
        body,
        createdBy: userId,
      }),
    );
    return { editId: saved.id };
  }

  async unprocessedComments(limit = 20): Promise<StrategyEdit[]> {
    return this.edits.find({
      where: { kind: StrategyEditKind.COMMENT, processedAt: IsNull() },
      order: { createdAt: 'ASC' },
      take: limit,
    });
  }

  async markProcessed(ids: string[]): Promise<void> {
    if (!ids.length) return;
    await this.edits.update({ id: In(ids) }, { processedAt: new Date() });
  }

  async recentEdits(limit = 20): Promise<StrategyEdit[]> {
    return this.edits.find({
      // What the owner took out or put back tells the agent as much as their wording does.
      where: { kind: Not(StrategyEditKind.COMMENT) },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }
}

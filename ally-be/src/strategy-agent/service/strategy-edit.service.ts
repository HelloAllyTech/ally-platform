import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import {
  StrategyEditKind,
  StrategyElementStatus,
} from '../enum/strategy-agent.enum';
import { StrategyEdit } from '../entity/strategy-edit.entity';
import { StrategyAgentSettingsService } from './strategy-agent-settings.service';
import { StrategyDocumentService } from './strategy-document.service';
import { StrategyModelService } from './strategy-model.service';

const MAX_EDIT = 2000;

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
    const latest = await this.documents.latest();
    const version = await this.documents.publish({
      model: await this.model.snapshot(),
      score:
        latest?.score === null || latest?.score === undefined
          ? null
          : Number(latest.score),
      changeSummary: result.applied.map((n) => ({ ...n, editIds: [saved.id] })),
    });
    return { editId: saved.id, version: version.version };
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
      where: { kind: StrategyEditKind.EDIT },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }
}

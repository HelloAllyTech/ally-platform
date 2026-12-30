import { isUuid } from '../util/strategy-ids.util';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { STRATEGY_STARTING_SECTIONS } from '../constants/strategy-agent.constants';
import {
  StrategyElementStatus,
  StrategySectionStatus,
} from '../enum/strategy-agent.enum';
import { StrategyElement } from '../entity/strategy-element.entity';
import { StrategySection } from '../entity/strategy-section.entity';
import {
  emptySources,
  StrategyChangeNote,
  StrategyElementChange,
  StrategyElementView,
  StrategyModelSnapshot,
  StrategySources,
} from '../type/strategy-agent.type';

export type StrategyAuthority = 'owner' | 'agent';

export interface ApplyResult {
  applied: StrategyChangeNote[];
  /** Agent changes to decided elements: never applied; the question engine may ask to reopen. */
  blocked: StrategyElementChange[];
  touchedElementIds: string[];
}

const clampConfidence = (value: unknown, fallback: number) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, Math.round(n * 100) / 100));
};

const mergeSources = (
  base: StrategySources,
  add?: Partial<StrategySources>,
): StrategySources => ({
  answerIds: [
    ...new Set([...(base.answerIds ?? []), ...(add?.answerIds ?? [])]),
  ],
  editIds: [...new Set([...(base.editIds ?? []), ...(add?.editIds ?? [])])],
  evidenceIds: [
    ...new Set([...(base.evidenceIds ?? []), ...(add?.evidenceIds ?? [])]),
  ].slice(-40),
});

/**
 * The structured strategy model (spec §4). Enforces the authority rule in code: a decided element
 * changes only through the owner (an answer or an edit); the agent's changes to one are returned
 * as `blocked`, never applied. Only owner authority may mark an element decided.
 */
@Injectable()
export class StrategyModelService {
  constructor(
    @InjectRepository(StrategySection)
    private readonly sections: Repository<StrategySection>,
    @InjectRepository(StrategyElement)
    private readonly elements: Repository<StrategyElement>,
  ) {}

  /** Seed the starting structure the first time (decision D11: then the agent may evolve it). */
  async ensureSections(): Promise<void> {
    const count = await this.sections.count();
    if (count > 0) return;
    await this.sections
      .createQueryBuilder()
      .insert()
      .values(
        STRATEGY_STARTING_SECTIONS.map((s, index) => ({
          key: s.key,
          title: s.title,
          purpose: s.purpose,
          position: index,
          status: StrategySectionStatus.ACTIVE,
        })),
      )
      .orIgnore()
      .execute();
  }

  async snapshot(): Promise<StrategyModelSnapshot> {
    await this.ensureSections();
    const [sections, elements] = await Promise.all([
      this.sections.find({
        where: { status: StrategySectionStatus.ACTIVE },
        order: { position: 'ASC' },
      }),
      this.elements.find({
        where: { retiredAt: IsNull() },
        order: { position: 'ASC', createdAt: 'ASC' },
      }),
    ]);
    return {
      sections: sections.map((section) => ({
        key: section.key,
        title: section.title,
        purpose: section.purpose,
        position: section.position,
        elements: elements
          .filter((e) => e.sectionKey === section.key)
          .map((e) => this.view(e)),
      })),
    };
  }

  view(e: StrategyElement): StrategyElementView {
    return {
      id: e.id,
      sectionKey: e.sectionKey,
      statement: e.statement,
      status: e.status,
      confidence: Number(e.confidence),
      sources: { ...emptySources(), ...(e.sources ?? {}) },
      lastReviewedAt: e.lastReviewedAt ? e.lastReviewedAt.toISOString() : null,
      recheckAfter: e.recheckAfter ? e.recheckAfter.toISOString() : null,
    };
  }

  /** Statements taken out of the sections still in use, the latest first. */
  async removed(limit = 50): Promise<StrategyElement[]> {
    return this.elements.find({
      where: {
        retiredAt: Not(IsNull()),
        sectionKey: In(await this.activeSectionKeys()),
      },
      order: { retiredAt: 'DESC' },
      take: limit,
    });
  }

  /** Puts a statement back, as it was, at the end of its section. False when it is already there. */
  async restore(id: string, now = new Date()): Promise<boolean> {
    const element = await this.elements.findOne({
      where: { id, retiredAt: Not(IsNull()) },
    });
    if (!element) return false;
    const position = await this.elements.count({
      where: { sectionKey: element.sectionKey, retiredAt: IsNull() },
    });
    const res = await this.elements.update(
      { id, retiredAt: Not(IsNull()) },
      { retiredAt: null, position, lastReviewedAt: now },
    );
    return (res.affected ?? 0) > 0;
  }

  async findElement(id: string): Promise<StrategyElement | null> {
    return this.elements.findOne({ where: { id } });
  }

  async activeSectionKeys(): Promise<string[]> {
    await this.ensureSections();
    const rows = await this.sections.find({
      where: { status: StrategySectionStatus.ACTIVE },
      select: ['key'],
    });
    return rows.map((r) => r.key);
  }

  /**
   * Apply changes with an authority. Unknown sections and elements are skipped (a model naming an
   * id that is not there is not trusted). `recheckDays` sets recheckAfter on newly decided items.
   */
  async applyChanges(
    changes: StrategyElementChange[],
    authority: StrategyAuthority,
    options: { recheckDays?: number; now?: Date } = {},
  ): Promise<ApplyResult> {
    const now = options.now ?? new Date();
    const sectionKeys = new Set(await this.activeSectionKeys());
    const result: ApplyResult = {
      applied: [],
      blocked: [],
      touchedElementIds: [],
    };
    const recheck = (status: StrategyElementStatus | undefined) =>
      status === StrategyElementStatus.DECIDED && options.recheckDays
        ? new Date(now.getTime() + options.recheckDays * 86_400_000)
        : undefined;

    for (const change of changes) {
      if (!sectionKeys.has(change.sectionKey)) continue;
      // Only the owner decides.
      const status =
        change.status === StrategyElementStatus.DECIDED && authority !== 'owner'
          ? StrategyElementStatus.HYPOTHESIS
          : change.status;

      if (change.op === 'add') {
        const statement = String(change.statement ?? '').trim();
        if (!statement) continue;
        const position = await this.elements.count({
          where: { sectionKey: change.sectionKey, retiredAt: IsNull() },
        });
        const saved = await this.elements.save(
          this.elements.create({
            sectionKey: change.sectionKey,
            statement: statement.slice(0, 2000),
            status: status ?? StrategyElementStatus.HYPOTHESIS,
            confidence: String(clampConfidence(change.confidence, 0.5)),
            sources: mergeSources(emptySources(), change.addSources),
            position,
            lastReviewedAt: now,
            recheckAfter: recheck(status) ?? null,
          }),
        );
        result.touchedElementIds.push(saved.id);
        result.applied.push(this.note(change));
        continue;
      }

      if (!isUuid(change.elementId)) continue;
      const element = await this.elements.findOne({
        where: { id: change.elementId, retiredAt: IsNull() },
      });
      if (!element) continue;
      if (
        authority !== 'owner' &&
        element.status === StrategyElementStatus.DECIDED
      ) {
        result.blocked.push(change);
        continue;
      }
      if (change.op === 'retire') {
        element.retiredAt = now;
      } else {
        if (change.statement && change.statement.trim()) {
          element.statement = change.statement.trim().slice(0, 2000);
        }
        if (status) element.status = status;
        if (change.confidence !== undefined) {
          element.confidence = String(
            clampConfidence(change.confidence, Number(element.confidence)),
          );
        }
        if (change.sectionKey && change.sectionKey !== element.sectionKey) {
          element.sectionKey = change.sectionKey;
        }
        const nextRecheck = recheck(status);
        if (nextRecheck) element.recheckAfter = nextRecheck;
      }
      element.sources = mergeSources(
        element.sources ?? emptySources(),
        change.addSources,
      );
      element.lastReviewedAt = now;
      await this.elements.save(element);
      result.touchedElementIds.push(element.id);
      result.applied.push(this.note(change));
    }
    return result;
  }

  private note(change: StrategyElementChange): StrategyChangeNote {
    return {
      sectionKey: change.sectionKey,
      summary:
        change.reason?.slice(0, 300) || `${change.op} in ${change.sectionKey}`,
      ...(change.addSources?.answerIds?.length
        ? { answerIds: change.addSources.answerIds }
        : {}),
      ...(change.addSources?.editIds?.length
        ? { editIds: change.addSources.editIds }
        : {}),
      ...(change.addSources?.evidenceIds?.length
        ? { evidenceIds: change.addSources.evidenceIds.slice(0, 6) }
        : {}),
    };
  }

  /** Decided elements whose re-check date has passed (spec §8). */
  async dueForRecheck(now: Date = new Date()): Promise<StrategyElement[]> {
    return this.elements
      .createQueryBuilder('e')
      .where('e.retiredAt IS NULL')
      .andWhere('e.status = :status', { status: StrategyElementStatus.DECIDED })
      .andWhere('e.recheckAfter IS NOT NULL AND e.recheckAfter <= :now', {
        now,
      })
      .orderBy('e.recheckAfter', 'ASC')
      .limit(5)
      .getMany();
  }

  async postponeRecheck(
    id: string,
    days: number,
    now = new Date(),
  ): Promise<void> {
    await this.elements.update(
      { id },
      { recheckAfter: new Date(now.getTime() + days * 86_400_000) },
    );
  }

  /** Structure changes, applied only after the owner approved them on a card (decision D11). */
  async addSection(input: {
    key: string;
    title: string;
    purpose: string;
  }): Promise<void> {
    const key = input.key
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .slice(0, 60);
    if (!key) return;
    const existing = await this.sections.findOne({ where: { key } });
    if (existing) {
      existing.status = StrategySectionStatus.ACTIVE;
      existing.title = input.title.slice(0, 120) || existing.title;
      existing.purpose = input.purpose || existing.purpose;
      await this.sections.save(existing);
      return;
    }
    const position = await this.sections.count();
    await this.sections.save(
      this.sections.create({
        key,
        title: input.title.slice(0, 120),
        purpose: input.purpose,
        position,
        status: StrategySectionStatus.ACTIVE,
      }),
    );
  }

  async retireSection(key: string): Promise<void> {
    await this.sections.update(
      { key },
      { status: StrategySectionStatus.RETIRED },
    );
  }

  async renameSection(
    key: string,
    title: string,
    purpose?: string,
  ): Promise<void> {
    await this.sections.update(
      { key },
      { title: title.slice(0, 120), ...(purpose ? { purpose } : {}) },
    );
  }
}

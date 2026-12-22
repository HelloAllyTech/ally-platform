import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, In, IsNull, Repository } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { CopilotEvalHoldoutCase } from '../../entity/copilot-eval-holdout-case.entity';
import { AF1_CASES } from '../cases/af1.cases';
import { DEV_CASES, RETIRED_CASE_IDS } from '../cases';
import { COPILOT_EVAL_MAX_HOLDOUT_CASES } from '../constants/copilot-eval.constants';
import type {
  CopilotEvalCase,
  CopilotEvalCaseKind,
  CopilotEvalLanguage,
} from '../type/copilot-eval.type';
import { caseProblems } from '../util/copilot-eval-case-lint.util';

/** What the API says about the holdout: counts only, never a case. */
export interface CopilotEvalHoldoutStatus {
  cases: number;
  byKind: Partial<Record<CopilotEvalCaseKind, number>>;
  byLanguage: Partial<Record<CopilotEvalLanguage, number>>;
  loadedAt: Date | null;
  loadedBy: number | null;
}

const tally = <K extends string>(keys: K[]) =>
  keys.reduce<Partial<Record<K, number>>>((acc, key) => {
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

/**
 * The copilot evaluation set's holdout, kept in the database because the repo is public. Someone
 * who does not tune the prompts writes the cases; a platform admin loads them (replacing the set
 * before), and only the gate reads them. Nothing here returns a case's content: a load answers
 * with counts, and a refused load with each case's id and problems.
 */
@Injectable()
export class CopilotEvalHoldoutService {
  private readonly logger = LoggerService.getInstance(
    CopilotEvalHoldoutService.name,
  );
  private readonly rows: Repository<CopilotEvalHoldoutCase>;

  constructor(private readonly dataSource: DataSource) {
    this.rows = dataSource.getRepository(CopilotEvalHoldoutCase);
  }

  /** The loaded holdout. Empty means "no holdout": the gate reads dev and says so. */
  async cases(): Promise<CopilotEvalCase[]> {
    const rows = await this.rows.find({
      where: { archivedAt: IsNull() },
      order: { caseId: 'ASC' },
    });
    return rows.map(asCase);
  }

  async count(): Promise<number> {
    return this.rows.count({ where: { archivedAt: IsNull() } });
  }

  /**
   * Cases by id, a replaced one included (newest first), for a suite that started before the
   * holdout was loaded again.
   */
  async byIds(ids: string[]): Promise<CopilotEvalCase[]> {
    if (!ids.length) return [];
    const rows = await this.rows.find({
      where: { caseId: In(ids) },
      order: { createdAt: 'DESC' },
    });
    const newest = new Map<string, CopilotEvalHoldoutCase>();
    for (const row of rows) {
      const kept = newest.get(row.caseId);
      if (!kept || (kept.archivedAt && !row.archivedAt)) {
        newest.set(row.caseId, row);
      }
    }
    return [...newest.values()].map(asCase);
  }

  async status(): Promise<CopilotEvalHoldoutStatus> {
    const rows = await this.rows.find({
      where: { archivedAt: IsNull() },
      select: {
        id: true,
        caseId: true,
        payload: true,
        loadedBy: true,
        createdAt: true,
      },
    });
    const newest = rows.reduce<CopilotEvalHoldoutCase | null>(
      (latest, row) =>
        !latest || row.createdAt > latest.createdAt ? row : latest,
      null,
    );
    return {
      cases: rows.length,
      byKind: tally(rows.map((row) => row.payload.kind)),
      byLanguage: tally(rows.map((row) => row.payload.language)),
      loadedAt: newest?.createdAt ?? null,
      loadedBy: newest?.loadedBy ?? null,
    };
  }

  /**
   * Load a new holdout, replacing the one before (archived, so suites already running on it can
   * still be scored). Every case must pass the case lint, and no id may be a dev case's or a
   * retired one's; otherwise nothing is loaded and each bad case's id and problems come back.
   */
  async replace(
    input: unknown[],
    userId: number,
  ): Promise<CopilotEvalHoldoutStatus & { archived: number }> {
    if (!Array.isArray(input) || !input.length) {
      throw new BadRequestException(
        'Send the holdout as { cases: [...] }, with at least one case. To remove it, clear it instead.',
      );
    }
    if (input.length > COPILOT_EVAL_MAX_HOLDOUT_CASES) {
      throw new BadRequestException(
        `At most ${COPILOT_EVAL_MAX_HOLDOUT_CASES} holdout cases.`,
      );
    }
    const taken = new Set([
      ...DEV_CASES.map((c) => c.id),
      ...AF1_CASES.map((c) => c.id),
      ...Object.keys(RETIRED_CASE_IDS),
    ]);
    const seen = new Set<string>();
    const problems: { index: number; id: string | null; problems: string[] }[] =
      [];
    input.forEach((raw, index) => {
      const found = caseProblems(raw);
      const id =
        typeof (raw as any)?.id === 'string' ? String((raw as any).id) : null;
      if (id && taken.has(id)) {
        found.push('id is a dev case’s, or a retired one: give it its own');
      }
      if (id && seen.has(id)) found.push('id is used twice in this load');
      if (id) seen.add(id);
      if (found.length) {
        problems.push({ index, id: id?.slice(0, 80) ?? null, problems: found });
      }
    });
    if (problems.length) {
      throw new BadRequestException({
        errorCode: 'invalid_holdout',
        message: `${problems.length} of ${input.length} cases have problems; nothing was loaded.`,
        details: { problems },
      });
    }

    const cases = input.map(
      (raw) =>
        ({
          ...JSON.parse(JSON.stringify(raw)),
          split: 'holdout',
        }) as CopilotEvalCase,
    );
    const archived = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(CopilotEvalHoldoutCase);
      const result = await repo.update(
        { archivedAt: IsNull() },
        { archivedAt: new Date() },
      );
      await repo.save(
        cases.map((c) =>
          repo.create({
            caseId: c.id,
            payload: c,
            loadedBy: userId,
            archivedAt: null,
          }),
        ),
      );
      return result.affected ?? 0;
    });
    this.logger.info(
      `[COPILOT_EVAL] holdout loaded by user ${userId}: ${cases.length} cases (${archived} archived)`,
    );
    return { ...(await this.status()), archived };
  }

  /** Archive the loaded holdout: the gate goes back to "no holdout". */
  async clear(userId: number): Promise<{ archived: number }> {
    const result = await this.rows.update(
      { archivedAt: IsNull() },
      { archivedAt: new Date() },
    );
    this.logger.info(
      `[COPILOT_EVAL] holdout cleared by user ${userId}: ${result.affected ?? 0} cases archived`,
    );
    return { archived: result.affected ?? 0 };
  }
}

function asCase(row: CopilotEvalHoldoutCase): CopilotEvalCase {
  return { ...row.payload, id: row.caseId, split: 'holdout' };
}

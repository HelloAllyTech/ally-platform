import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { ScenarioReportService } from './scenario-report.service';
import {
  ROLEPLAY_TEST_TURNS,
  RoleplayTestKind,
  RoleplayTestRun,
  RoleplayTestVerdict,
  roleplayTestHelperPrompts,
  roleplayTestPassScore,
  roleplayTestVerdict,
  RubricBehaviour,
} from '../util/roleplay-test.util';

export interface RoleplayTestView {
  testId: string;
  startedAt: string;
  passScore: number | null;
  good: RoleplayTestRun;
  poor: RoleplayTestRun;
  verdict: RoleplayTestVerdict;
}

/**
 * "Test this roleplay" (see roleplay-test.util): starts the good and poor runs as two Scenario
 * Reports tagged `metadata.roleplayTest = { id, kind }`, and reads the latest pair back. The runs
 * are ordinary reports, so their transcripts are in the Report tab's history like any other.
 */
@Injectable()
export class RoleplayTestService {
  constructor(
    private readonly reports: ScenarioReportService,
    private readonly dataSource: DataSource,
  ) {}

  async start(
    scenarioId: number,
    userId: number,
    options: { languageId?: number } = {},
  ): Promise<RoleplayTestView> {
    const [scenario] = await this.dataSource.query(
      `SELECT "id", "description", "metadata" FROM "scenarios"
        WHERE "id" = $1 AND "deletedAt" IS NULL`,
      [scenarioId],
    );
    if (!scenario) throw new BadRequestException('Roleplay not found');
    const rubric = await this.rubric(scenarioId);
    if (!rubric.some((b) => b.category === 'SHOULD_DO' && b.names.length)) {
      throw new BadRequestException(
        'This roleplay has no "Helper should do" behaviours yet, so there is nothing to test ' +
          'against. Add them, save, then test again.',
      );
    }
    const languageId =
      options.languageId ??
      Number(Object.keys(scenario.metadata?.languageVoices ?? {})[0]);
    if (!Number.isFinite(languageId)) {
      throw new BadRequestException(
        'Pick a language and voice for the client first, save, then test again.',
      );
    }
    const situation =
      scenario.description || scenario.metadata?.agentBuilderDescription || '';
    const prompts = roleplayTestHelperPrompts(situation, rubric);
    const testId = randomUUID();
    for (const kind of ['good', 'poor'] as RoleplayTestKind[]) {
      const created = await this.reports.createScenarioReport(
        scenarioId,
        {
          languageId,
          turns: ROLEPLAY_TEST_TURNS,
          helperAgentPrompt: prompts[kind],
          helperGuidance: false,
        },
        userId,
      );
      // Merged into whatever the report already keeps; its final score is merged in later.
      await this.dataSource.query(
        `UPDATE "scenario_reports"
            SET "metadata" = COALESCE("metadata", '{}'::jsonb) || $2::jsonb
          WHERE "id" = $1`,
        [created.id, JSON.stringify({ roleplayTest: { id: testId, kind } })],
      );
    }
    return (await this.latest(scenarioId))!;
  }

  /** The newest test of this roleplay, or null when it was never tested. */
  async latest(scenarioId: number): Promise<RoleplayTestView | null> {
    const rows: {
      id: string;
      status: string;
      metadata: any;
      createdAt: Date;
    }[] = await this.dataSource.query(
      `SELECT "id", "status", "metadata", "createdAt" FROM "scenario_reports"
        WHERE "scenarioId" = $1 AND "deletedAt" IS NULL
          AND "metadata" ? 'roleplayTest'
        ORDER BY "createdAt" DESC
        LIMIT 4`,
      [scenarioId],
    );
    const testId = rows[0]?.metadata?.roleplayTest?.id;
    if (!testId) return null;
    const pair = rows.filter((r) => r.metadata?.roleplayTest?.id === testId);
    const run = (kind: RoleplayTestKind): RoleplayTestRun => {
      const row = pair.find((r) => r.metadata?.roleplayTest?.kind === kind);
      const score = row?.metadata?.finalScore;
      return {
        reportId: row?.id ?? '',
        status: row?.status ?? 'FAILED',
        score: typeof score === 'number' ? score : null,
      };
    };
    const [scenario] = await this.dataSource.query(
      `SELECT "metadata"->'states' AS "states" FROM "scenarios" WHERE "id" = $1`,
      [scenarioId],
    );
    const passScore = roleplayTestPassScore(scenario?.states);
    const good = run('good');
    const poor = run('poor');
    return {
      testId,
      startedAt: new Date(
        pair[pair.length - 1]?.createdAt ?? rows[0].createdAt,
      ).toISOString(),
      passScore,
      good,
      poor,
      verdict: roleplayTestVerdict(good, poor, passScore),
    };
  }

  /** The roleplay's rubric: each behaviour row with its behaviour names. */
  private async rubric(scenarioId: number): Promise<RubricBehaviour[]> {
    const rows: { id: string; category: string; name: string | null }[] =
      await this.dataSource.query(
        `SELECT sbi."id", sbi."category", b."name"
           FROM "scenario_behavior_instructions" sbi
           LEFT JOIN "scenario_behavior_instruction_behaviors" sbib
             ON sbib."scenarioBehaviorInstructionId" = sbi."id"
           LEFT JOIN "behaviors" b ON b."id" = sbib."behaviorId"
          WHERE sbi."scenarioId" = $1 AND sbi."deletedAt" IS NULL
          ORDER BY sbi."createdAt" ASC, b."name" ASC`,
        [scenarioId],
      );
    const byId = new Map<string, RubricBehaviour>();
    for (const r of rows) {
      const entry = byId.get(r.id) ?? { category: r.category, names: [] };
      if (r.name) entry.names.push(r.name);
      byId.set(r.id, entry);
    }
    return [...byId.values()].filter((b) => b.names.length);
  }
}

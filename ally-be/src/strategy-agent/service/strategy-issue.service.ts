import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  StrategyIssueSeverity,
  StrategyIssueStatus,
} from '../enum/strategy-agent.enum';
import { StrategyIssue } from '../entity/strategy-issue.entity';

export interface StrategyIssueInput {
  criterion: string;
  severity: StrategyIssueSeverity;
  summary: string;
  elementIds?: string[];
  evidenceIds?: string[];
}

const SEVERITIES = new Set<string>(Object.values(StrategyIssueSeverity));

/** Gaps, conflicts and weak spots (spec §6, §8). */
@Injectable()
export class StrategyIssueService {
  constructor(
    @InjectRepository(StrategyIssue)
    private readonly repo: Repository<StrategyIssue>,
  ) {}

  async open(): Promise<StrategyIssue[]> {
    return this.repo.find({
      where: { status: StrategyIssueStatus.OPEN },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  /**
   * Replace the critic's open issues with a fresh set: issues the new pass no longer raises are
   * resolved (by this run), so the open list is always the latest verdict. Drift issues stay
   * until a deep pass judges them, and reopen proposals (raised through the agent gateway when
   * the agent may not change a decided element) stay until the owner answers them.
   */
  async replaceCriticIssues(
    issues: StrategyIssueInput[],
    runId: string,
  ): Promise<StrategyIssue[]> {
    const previous = (await this.open()).filter(
      (p) => p.criterion !== 'drift' && p.criterion !== 'reopen',
    );
    if (previous.length) {
      await this.repo.update(
        { id: In(previous.map((p) => p.id)) },
        {
          status: StrategyIssueStatus.RESOLVED,
          resolvedAt: new Date(),
          resolvedBy: { runId, reason: 'not raised by the latest critic pass' },
        },
      );
    }
    return this.add(issues, runId);
  }

  async add(
    issues: StrategyIssueInput[],
    runId?: string | null,
  ): Promise<StrategyIssue[]> {
    const rows = issues
      .filter((i) => i.summary && i.summary.trim())
      .map((i) =>
        this.repo.create({
          criterion: String(i.criterion || 'general').slice(0, 40),
          severity: SEVERITIES.has(i.severity)
            ? i.severity
            : StrategyIssueSeverity.MEDIUM,
          summary: i.summary.trim().slice(0, 1000),
          elementIds: (i.elementIds ?? []).slice(0, 20),
          evidenceIds: (i.evidenceIds ?? []).slice(0, 20),
          status: StrategyIssueStatus.OPEN,
          runId: runId ?? null,
        }),
      );
    if (!rows.length) return [];
    return this.repo.save(rows);
  }

  /** Close the issue a card was asked about, once the owner has answered it. */
  async resolveByAnswer(issueId: string, answerId: string): Promise<void> {
    if (!/^[0-9a-f-]{36}$/i.test(issueId)) return;
    await this.repo.update(
      { id: issueId, status: StrategyIssueStatus.OPEN },
      {
        status: StrategyIssueStatus.RESOLVED,
        resolvedAt: new Date(),
        resolvedBy: { answerId, reason: 'answered by the owner' },
      },
    );
  }

  async highSeverityOpenCount(): Promise<number> {
    return this.repo.count({
      where: {
        status: StrategyIssueStatus.OPEN,
        severity: StrategyIssueSeverity.HIGH,
      },
    });
  }
}

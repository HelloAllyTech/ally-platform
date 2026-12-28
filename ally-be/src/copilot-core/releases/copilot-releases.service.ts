import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { WorkingCopyService } from 'src/bot-draft/working-copy/working-copy.service';
import type { CopilotTextLanguage } from '../texts/copilot-texts';
import {
  BehaviourDiffService,
  type DiffRow,
  type DiffStart,
} from './behaviour-diff.service';
import { ReleaseService, type ReleaseRow } from './release.service';

/** What the Copilot's release tools need (`CopilotCoreDeps.releases`). */
export interface CopilotReleasesDeps {
  startDiff(
    chatbotId: string,
    userId: number,
    language: CopilotTextLanguage,
  ): Promise<DiffStart>;
  /** The waiting changes and whether they may be published now. */
  publishState(chatbotId: string): Promise<{
    live: boolean;
    waiting: string[];
    hash: string;
    verdict: 'ok' | 'none' | 'running' | 'safety';
    diff: DiffRow | null;
  }>;
  /** Publish the waiting changes as the person (the gate checks the diff again). */
  publish(
    chatbotId: string,
  ): Promise<{ applied: string[]; notApplied: string[] }>;
  list(chatbotId: string, limit?: number): Promise<ReleaseRow[]>;
  get(chatbotId: string, number: number): Promise<ReleaseRow | null>;
  ensureBaseline(chatbotId: string): Promise<ReleaseRow>;
  rollBack(
    chatbotId: string,
    number: number,
    userId: number,
  ): ReturnType<ReleaseService['rollBack']>;
  /** The bot's name, as its screens show it. */
  botName(chatbotId: string): Promise<string>;
  /** First names of the people who published, by user id (RL-2's {who}). */
  publisherNames(ids: number[]): Promise<Record<number, string>>;
}

@Injectable()
export class CopilotReleases implements CopilotReleasesDeps {
  constructor(
    private readonly releases: ReleaseService,
    private readonly diffs: BehaviourDiffService,
    private readonly workingCopy: WorkingCopyService,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  startDiff(chatbotId: string, userId: number, language: CopilotTextLanguage) {
    return this.diffs.start(chatbotId, userId, language);
  }

  async publishState(chatbotId: string) {
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    if (!ctx.live)
      return {
        live: false,
        waiting: [],
        hash: '',
        verdict: 'none' as const,
        diff: null,
      };
    const { changes, hash } = await this.diffs.waiting(ctx);
    const v = await this.diffs.verdict(ctx);
    return {
      live: true,
      waiting: changes.map((c) => String(c.field)),
      hash,
      verdict: v.ok ? ('ok' as const) : v.why,
      diff: v.diff,
    };
  }

  async publish(chatbotId: string) {
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const out = await this.workingCopy.apply(ctx);
    return {
      applied: out.applied,
      notApplied: out.notApplied.map((n) => `${n.field} (${n.errorCode})`),
    };
  }

  list(chatbotId: string, limit?: number) {
    return this.releases.list(chatbotId, limit);
  }

  get(chatbotId: string, number: number) {
    return this.releases.get(chatbotId, number);
  }

  ensureBaseline(chatbotId: string) {
    return this.releases.ensureBaseline(chatbotId);
  }

  rollBack(chatbotId: string, number: number, userId: number) {
    return this.releases.rollBack(chatbotId, number, userId);
  }

  async botName(chatbotId: string) {
    const [row] = await this.db.query(
      `SELECT name FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    return String(row?.name ?? '');
  }

  async publisherNames(ids: number[]) {
    if (!ids.length) return {};
    const rows: { id: number; name: string | null }[] = await this.db.query(
      `SELECT id, nullif(split_part(trim(name), ' ', 1), '') AS name FROM users WHERE id = ANY($1::int[])`,
      [[...new Set(ids)]],
    );
    return Object.fromEntries(rows.map((r) => [r.id, r.name ?? 'Someone']));
  }
}

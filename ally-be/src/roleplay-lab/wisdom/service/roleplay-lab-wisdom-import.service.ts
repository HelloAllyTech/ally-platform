import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiService } from 'src/ai/service/ai.service';
import { LoggerService } from 'src/logger/logger.service';
import { RoleplayLabLedgerEntry } from '../../entity/roleplay-lab-ledger-entry.entity';
import {
  EvidenceInput,
  RoleplayLabLedgerService,
} from './roleplay-lab-ledger.service';
import { WisdomWriter } from './lab-run-lookup';

const REVISION_IN_TEXT = /\b(?:LAB|ING)-\d{3}-REV\d+\b/g;
const RUN_IN_TEXT = /\bLAB-\d{3}-R\d+\b/g;

/** The revisions and runs a line of prose cites, as evidence. */
export function citedEvidence(text: string): EvidenceInput[] {
  const revisions = [...new Set(text.match(REVISION_IN_TEXT) ?? [])];
  const runs = [...new Set(text.match(RUN_IN_TEXT) ?? [])];
  return [
    ...revisions.map((ref) => ({
      kind: 'revision',
      ref,
      summary: 'cited in the repo text',
    })),
    ...runs.map((ref) => ({
      kind: 'run',
      ref,
      summary: 'cited in the repo text',
    })),
  ].slice(0, 50);
}

/**
 * The one-time import of the repo's journals and lessons into the private
 * store. It reads them from the **deployed worker** (which still has the
 * files), never from a migration or seed, so no prose is copied into the
 * repo. Idempotent: an entry already imported is refreshed, one written since
 * through the MCP or the admin is left alone, and evidence is added only when
 * an entry is first created. `dryRun` says what it would do.
 */
@Injectable()
export class RoleplayLabWisdomImportService {
  private readonly logger = LoggerService.getInstance(
    RoleplayLabWisdomImportService.name,
  );

  constructor(
    private readonly ai: AiService,
    private readonly ledger: RoleplayLabLedgerService,
    @InjectRepository(RoleplayLabLedgerEntry)
    private readonly entries: Repository<RoleplayLabLedgerEntry>,
  ) {}

  async run(writer: WisdomWriter, options: { dryRun?: boolean } = {}) {
    let data;
    try {
      data = await this.ai.exportRoleplayLabWisdom();
    } catch (error) {
      this.logger.warn(
        `[ROLEPLAY_LAB] wisdom export unavailable: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException(
        'The roleplay worker could not be reached for its journals and lessons; try again later.',
      );
    }
    const revisions = Array.isArray(data?.revisions) ? data.revisions : [];
    const lessons = Array.isArray(data?.lessons) ? data.lessons : [];
    const report = {
      dryRun: Boolean(options.dryRun),
      revisions: {
        created: 0,
        refreshed: 0,
        keptNewer: 0,
        failed: [] as string[],
      },
      lessons: {
        created: 0,
        refreshed: 0,
        keptNewer: 0,
        failed: [] as string[],
      },
    };
    const existing = new Map(
      (await this.entries.find({ select: ['ref', 'source'] })).map((e) => [
        e.ref,
        e.source,
      ]),
    );
    const apply = async (
      kind: 'revisions' | 'lessons',
      ref: string,
      write: (withEvidence: boolean) => Promise<unknown>,
    ) => {
      const source = existing.get(ref);
      if (source && source !== 'import') {
        report[kind].keptNewer += 1;
        return;
      }
      if (options.dryRun) {
        report[kind][source ? 'refreshed' : 'created'] += 1;
        return;
      }
      try {
        await write(!source);
        report[kind][source ? 'refreshed' : 'created'] += 1;
      } catch (error) {
        report[kind].failed.push(
          `${ref}: ${(error as Error).message}`.slice(0, 200),
        );
      }
    };
    for (const r of revisions) {
      await apply('revisions', String(r.ref), (withEvidence) =>
        this.ledger.recordRevision(
          {
            ref: r.ref,
            target: r.target,
            version: r.version,
            status: r.status,
            fields: r.fields ?? {},
            evidence: withEvidence
              ? citedEvidence(
                  `${r.fields?.Because ?? ''} ${r.fields?.Result ?? ''}`,
                ).filter((e) => e.ref !== r.ref)
              : [],
          },
          writer,
          'import',
        ),
      );
    }
    for (const l of lessons) {
      const ref = `${String(l.target).toUpperCase()}-L${Number(l.index)}`;
      await apply('lessons', ref, (withEvidence) =>
        this.ledger.recordLesson(
          {
            ref,
            target: l.target,
            title: l.title,
            fields: l.fields ?? {},
            evidence: withEvidence ? citedEvidence(l.fields?.From ?? '') : [],
          },
          writer,
          'import',
        ),
      );
    }
    this.logger.info(
      `[ROLEPLAY_LAB] wisdom import${options.dryRun ? ' (dry run)' : ''}: ` +
        `${report.revisions.created} revisions created, ${report.lessons.created} lessons created`,
    );
    return report;
  }
}

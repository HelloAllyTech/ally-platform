import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  ROLEPLAY_LAB_LIMITS,
  type RoleplayLabPlayers,
  parseRunRef,
} from '../constants/roleplay-lab.constants';
import { RoleplayLabComment } from '../entity/roleplay-lab-comment.entity';
import { RoleplayLabFeedback } from '../entity/roleplay-lab-feedback.entity';
import { RoleplayLabRun } from '../entity/roleplay-lab-run.entity';
import {
  Conversation,
  ConversationCursor,
  ConversationNotes,
  ConversationRun,
  conversationOf,
  cursorOf,
  cutToFit,
  parseCursor,
  sizeOf,
} from './roleplay-lab-conversations';
import { RoleplayLabRunFilter } from './roleplay-lab-stats';
import { RoleplayLabStatsService } from './roleplay-lab-stats.service';

/** Runs loaded per query while a page fills. */
const BATCH = 5;
/** Room kept for the answer's own fields around the conversations. */
const ANSWER_OVERHEAD = 1_000;

const COLUMNS: (keyof RoleplayLabRun)[] = [
  'id',
  'runNumber',
  'roleplayCode',
  'roleplayVersion',
  'startedAt',
  'durationS',
  'endReason',
  'transcript',
  'trimmed',
  'practicePlayer',
];

export interface ConversationSelection {
  /** Run references, read in this order. */
  refs?: string[];
  /** Otherwise: every run that matches, newest first (as `find_lab_runs`). */
  filter?: RoleplayLabRunFilter & {
    code?: string;
    since?: string;
    players?: RoleplayLabPlayers;
  };
}

/**
 * Whole conversations for Claude Code (ING-014): every line, with the staff
 * comments on it and the run's feedback, paged so no answer is too big to
 * read in full. Returns no names.
 */
@Injectable()
export class RoleplayLabConversationService {
  constructor(
    @InjectRepository(RoleplayLabRun)
    private readonly runs: Repository<RoleplayLabRun>,
    @InjectRepository(RoleplayLabFeedback)
    private readonly feedback: Repository<RoleplayLabFeedback>,
    @InjectRepository(RoleplayLabComment)
    private readonly comments: Repository<RoleplayLabComment>,
    private readonly stats: RoleplayLabStatsService,
  ) {}

  async read(
    selection: ConversationSelection,
    opts: { cursor?: string; withActivity?: boolean; limit?: number } = {},
  ) {
    const cursor = opts.cursor ? parseCursor(opts.cursor) : null;
    if (opts.cursor && !cursor) {
      throw new BadRequestException(
        'Give "cursor" exactly as the last answer\'s "next" gave it, e.g. R12@40.',
      );
    }
    const limit = Math.min(
      Math.max(1, opts.limit ?? ROLEPLAY_LAB_LIMITS.CONVERSATIONS_PAGE_DEFAULT),
      ROLEPLAY_LAB_LIMITS.CONVERSATIONS_PAGE_MAX,
    );
    const byRefs = !!selection.refs?.length;
    const { order, about } = byRefs
      ? await this.byRefs(selection.refs ?? [])
      : await this.byFilter(selection.filter ?? {});

    let start = 0;
    let fromSeq = 1;
    if (cursor) {
      start = byRefs
        ? order.indexOf(cursor.runNumber)
        : order.findIndex((n) => n <= cursor.runNumber);
      if (byRefs && start < 0) {
        throw new BadRequestException(
          `The cursor's run R${cursor.runNumber} is not one of the refs given.`,
        );
      }
      if (start < 0) start = order.length;
      else if (order[start] === cursor.runNumber) fromSeq = cursor.seq;
    }

    const budget = ROLEPLAY_LAB_LIMITS.MCP_ANSWER_CHARS_MAX - ANSWER_OVERHEAD;
    let used = sizeOf(about);
    const conversations: Conversation[] = [];
    let next: ConversationCursor | null = null;
    const loaded = new Map<
      number,
      { run: ConversationRun; notes: ConversationNotes }
    >();
    for (let i = start; i < order.length; i += 1) {
      const runNumber = order[i];
      const seq = i === start ? fromSeq : 1;
      if (conversations.length >= limit) {
        next = { runNumber, seq };
        break;
      }
      if (!loaded.has(runNumber)) {
        await this.load(order.slice(i, i + BATCH), !!opts.withActivity, loaded);
      }
      const item = loaded.get(runNumber);
      if (!item) continue;
      const conversation = conversationOf(item.run, item.notes, {
        withActivity: opts.withActivity,
        fromSeq: seq,
      });
      const room = budget - used;
      const size = sizeOf(conversation);
      if (size <= room) {
        conversations.push(conversation);
        used += size + 1;
        continue;
      }
      if (!conversations.length) {
        const { part, nextSeq } = cutToFit(conversation, room);
        conversations.push(part);
        if (nextSeq !== null) next = { runNumber, seq: nextSeq };
        else if (i + 1 < order.length) {
          next = { runNumber: order[i + 1], seq: 1 };
        }
        break;
      }
      next = { runNumber, seq };
      break;
    }
    return {
      ...about,
      conversations,
      next: next ? cursorOf(next) : null,
    };
  }

  // -- internals ---------------------------------------------------------------

  private async byRefs(refs: string[]) {
    if (refs.length > ROLEPLAY_LAB_LIMITS.CONVERSATION_REFS_MAX) {
      throw new BadRequestException(
        `Give at most ${ROLEPLAY_LAB_LIMITS.CONVERSATION_REFS_MAX} refs at a time.`,
      );
    }
    const parsed = refs.map((ref) => ({ ref, at: parseRunRef(String(ref)) }));
    const bad = parsed.filter((p) => !p.at).map((p) => p.ref);
    if (bad.length) {
      throw new BadRequestException(
        `Not run references: ${bad.join(', ')}. They look like LAB-001-R12.`,
      );
    }
    const numbers = [...new Set(parsed.map((p) => p.at!.runNumber))];
    const rows = await this.runs.find({
      where: { runNumber: In(numbers) },
      select: ['id', 'runNumber', 'roleplayCode', 'logReceivedAt'],
    });
    const found = new Map(rows.map((r) => [r.runNumber, r]));
    const order: number[] = [];
    const notFound: string[] = [];
    const noLog: string[] = [];
    const seen = new Set<number>();
    for (const { ref, at } of parsed) {
      const run = found.get(at!.runNumber);
      if (!run || (at!.code && run.roleplayCode !== at!.code)) {
        notFound.push(ref);
      } else if (!run.logReceivedAt) {
        noLog.push(ref);
      } else if (!seen.has(run.runNumber)) {
        seen.add(run.runNumber);
        order.push(run.runNumber);
      }
    }
    return {
      order,
      about: {
        ...(notFound.length ? { notFound } : {}),
        ...(noLog.length ? { noLog } : {}),
      },
    };
  }

  private async byFilter(filter: NonNullable<ConversationSelection['filter']>) {
    const { runs, window } = await this.stats.matching(filter);
    const logged = runs.filter((r) => r.logReceivedAt);
    return {
      order: logged.map((r) => r.runNumber),
      about: {
        window,
        matched: runs.length,
        ...(runs.length > logged.length
          ? { noLog: runs.length - logged.length }
          : {}),
      },
    };
  }

  private async load(
    numbers: number[],
    withActivity: boolean,
    into: Map<number, { run: ConversationRun; notes: ConversationNotes }>,
  ): Promise<void> {
    const rows = await this.runs.find({
      where: { runNumber: In(numbers) },
      select: withActivity ? [...COLUMNS, 'activity'] : COLUMNS,
    });
    const ids = rows.map((r) => r.id);
    const [notes, remarks] = ids.length
      ? await Promise.all([
          this.feedback.find({
            where: { runId: In(ids) },
            order: { createdAt: 'ASC' },
          }),
          this.comments.find({
            where: { runId: In(ids) },
            order: { startSeq: 'ASC', startOffset: 'ASC', createdAt: 'ASC' },
          }),
        ])
      : [[], []];
    for (const row of rows) {
      into.set(row.runNumber, {
        run: row,
        notes: {
          feedback: notes.filter((n) => n.runId === row.id),
          comments: remarks.filter((c) => c.runId === row.id),
        },
      });
    }
  }
}

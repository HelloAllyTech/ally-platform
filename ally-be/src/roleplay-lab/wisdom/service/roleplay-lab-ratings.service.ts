import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { RoleplayLabRun } from '../../entity/roleplay-lab-run.entity';
import { RoleplayLabJudgeVerdict } from '../../entity/roleplay-lab-judge-verdict.entity';
import { RoleplayLabLineRating } from '../../entity/roleplay-lab-line-rating.entity';
import { RoleplayLabTurnLabel } from '../../entity/roleplay-lab-turn-label.entity';
import {
  BEHAVIOUR_ID_PATTERN,
  LineSituation,
  LineVerdicts,
  RATING_REASONS,
  RatingReason,
  SituationQuery,
  WISDOM_LIMITS,
  behaviourAgreement,
  ingredientCodes,
  isGolden,
  judgeCalibration,
  matchesSituation,
  observerLabelsFor,
  situationFor,
  staffVerdict,
} from '../wisdom';
import {
  findLabRun,
  gateFeelingOf,
  lineOf,
  pinsOf,
  refOf,
} from './lab-run-lookup';
import { RoleplayLabFailureService } from './roleplay-lab-failure.service';

/** What a run review shows of ratings and labels: counts, and the viewer's own. */
export interface RunRatings {
  ref: string;
  lines: Array<{
    seq: number;
    real: number;
    notReal: number;
    reasons: Record<string, number>;
    golden: boolean;
    mine: {
      verdict: 'real' | 'not_real';
      reason: string | null;
      note: string;
    } | null;
  }>;
  turns: Array<{
    seq: number;
    /** How many staff labelled it. */
    labelled: number;
    /** Each behaviour staff heard, with how many said it. */
    staff: Record<string, number>;
    observer: string[];
    mine: { behaviours: string[]; note: string } | null;
  }>;
}

export interface GoldenLine {
  run: string;
  seq: number;
  roleplay: string | null;
  version: string;
  text: string;
  real: number;
  situation: LineSituation | null;
}

const clip = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/**
 * Staff ground truth for the Lab (the wisdom store's first piece): staff rate
 * character lines real or not real and label counselor turns with
 * behaviours, in a run's saved conversation. Any staff member's rating counts
 * the same. From them come golden lines (rated real, never not real, searched
 * by situation), the gold set the skill observer is checked against, and the
 * staff verdicts the realism judge is calibrated on.
 */
@Injectable()
export class RoleplayLabRatingsService {
  constructor(
    @InjectRepository(RoleplayLabRun)
    private readonly runs: Repository<RoleplayLabRun>,
    @InjectRepository(RoleplayLabLineRating)
    private readonly ratings: Repository<RoleplayLabLineRating>,
    @InjectRepository(RoleplayLabTurnLabel)
    private readonly labels: Repository<RoleplayLabTurnLabel>,
    @InjectRepository(RoleplayLabJudgeVerdict)
    private readonly verdicts: Repository<RoleplayLabJudgeVerdict>,
    private readonly failures: RoleplayLabFailureService,
  ) {}

  /** Rate a character line: real, or not real with a reason. Rating again replaces yours. */
  async rateLine(
    ref: string,
    seq: number,
    userId: number,
    input: { verdict: string; reason?: string | null; note?: string | null },
  ): Promise<RunRatings> {
    const run = await findLabRun(this.runs, ref);
    const line = lineOf(run, seq, 'character');
    const verdict = input.verdict === 'not_real' ? 'not_real' : 'real';
    if (input.verdict !== 'real' && input.verdict !== 'not_real')
      throw new BadRequestException('A line is rated "real" or "not_real".');
    const reason =
      verdict === 'not_real'
        ? (RATING_REASONS as readonly string[]).includes(String(input.reason))
          ? (input.reason as RatingReason)
          : null
        : null;
    if (verdict === 'not_real' && !reason)
      throw new BadRequestException(
        `Say why it is not real: ${RATING_REASONS.join(', ')}.`,
      );
    const note = clip(input.note, WISDOM_LIMITS.NOTE_MAX);
    if (reason === 'other' && !note)
      throw new BadRequestException('Say what is wrong in the note.');
    const situation = situationFor(
      run.transcript ?? [],
      run.activity ?? [],
      seq,
      gateFeelingOf(run),
    );
    await this.ratings.upsert(
      { runId: run.id, seq, userId, verdict, reason, note, situation },
      { conflictPaths: ['runId', 'seq', 'userId'] },
    );
    const sourceRef = `${run.id}:${seq}:${userId}`;
    if (verdict === 'not_real') {
      await this.failures.record(
        {
          kind: reason as string,
          source: 'rating',
          sourceRef,
          roleplayCode: run.roleplayCode,
          roleplayVersion: run.roleplayVersion,
          runRef: refOf(run),
          seq,
          ingredients: ingredientCodes(pinsOf(run)),
          quote: line.text,
          detail: note,
          situation,
        },
        { userId, keyId: null },
        { replace: true },
      );
    } else {
      // Changed their mind: the failure their earlier rating made goes too.
      await this.failures.forget('rating', sourceRef);
    }
    return this.forRun(refOf(run), userId);
  }

  /** Label a counselor turn with the behaviours heard in it ([] = none). Labelling again replaces yours. */
  async labelTurn(
    ref: string,
    seq: number,
    userId: number,
    input: { behaviours: unknown; note?: string | null },
  ): Promise<RunRatings> {
    const run = await findLabRun(this.runs, ref);
    lineOf(run, seq, 'player');
    if (!Array.isArray(input.behaviours))
      throw new BadRequestException('Give the behaviours as a list.');
    const behaviours = [
      ...new Set(input.behaviours.map((b) => String(b).trim().toUpperCase())),
    ];
    const bad = behaviours.filter((b) => !BEHAVIOUR_ID_PATTERN.test(b));
    if (bad.length)
      throw new BadRequestException(
        `Not a behaviour id: ${bad.slice(0, 3).join(', ')} (like MS-02.U2).`,
      );
    if (behaviours.length > WISDOM_LIMITS.BEHAVIOURS_PER_TURN_MAX)
      throw new BadRequestException('Too many behaviours for one turn.');
    await this.labels.upsert(
      {
        runId: run.id,
        seq,
        userId,
        behaviours: behaviours.sort(),
        note: clip(input.note, WISDOM_LIMITS.NOTE_MAX),
      },
      { conflictPaths: ['runId', 'seq', 'userId'] },
    );
    return this.forRun(refOf(run), userId);
  }

  /** A run's ratings and labels, as the run review shows them. */
  async forRun(ref: string, userId: number | null): Promise<RunRatings> {
    const run = await findLabRun(this.runs, ref);
    const [ratings, labels] = await Promise.all([
      this.ratings.find({ where: { runId: run.id } }),
      this.labels.find({ where: { runId: run.id } }),
    ]);
    const lineMap = new Map<number, RunRatings['lines'][number]>();
    for (const r of ratings) {
      const row = lineMap.get(r.seq) ?? {
        seq: r.seq,
        real: 0,
        notReal: 0,
        reasons: {},
        golden: false,
        mine: null,
      };
      if (r.verdict === 'real') row.real += 1;
      else {
        row.notReal += 1;
        if (r.reason) row.reasons[r.reason] = (row.reasons[r.reason] ?? 0) + 1;
      }
      if (userId !== null && r.userId === userId)
        row.mine = { verdict: r.verdict, reason: r.reason, note: r.note };
      row.golden = isGolden(row);
      lineMap.set(r.seq, row);
    }
    const turnMap = new Map<number, RunRatings['turns'][number]>();
    for (const l of labels) {
      const row = turnMap.get(l.seq) ?? {
        seq: l.seq,
        labelled: 0,
        staff: {},
        observer:
          observerLabelsFor(run.transcript ?? [], run.activity ?? [], l.seq) ??
          [],
        mine: null,
      };
      row.labelled += 1;
      for (const b of l.behaviours ?? [])
        row.staff[b] = (row.staff[b] ?? 0) + 1;
      if (userId !== null && l.userId === userId)
        row.mine = { behaviours: l.behaviours ?? [], note: l.note };
      turnMap.set(l.seq, row);
    }
    return {
      ref: refOf(run),
      lines: [...lineMap.values()].sort((a, b) => a.seq - b.seq),
      turns: [...turnMap.values()].sort((a, b) => a.seq - b.seq),
    };
  }

  /** Every rated line's verdict counts, with its run (the newest SCAN_MAX ratings). */
  private async ratedLines() {
    const rows = await this.ratings.find({
      order: { updatedAt: 'DESC' },
      take: WISDOM_LIMITS.SCAN_MAX,
    });
    const byLine = new Map<
      string,
      LineVerdicts & {
        runId: string;
        seq: number;
        situation: LineSituation | null;
      }
    >();
    for (const r of rows) {
      const key = `${r.runId}:${r.seq}`;
      const row = byLine.get(key) ?? {
        runId: r.runId,
        seq: r.seq,
        real: 0,
        notReal: 0,
        situation: r.situation,
      };
      if (r.verdict === 'real') row.real += 1;
      else row.notReal += 1;
      byLine.set(key, row);
    }
    const runIds = [...new Set([...byLine.values()].map((l) => l.runId))];
    const runs = runIds.length
      ? await this.runs.find({ where: { id: In(runIds) } })
      : [];
    const runById = new Map(runs.map((r) => [r.id, r]));
    return { lines: [...byLine.values()], runById };
  }

  /**
   * Golden lines: rated real by someone and not real by nobody, newest
   * ratings first, filtered by roleplay, ingredient and situation.
   */
  async goldenLines(
    query: SituationQuery & {
      code?: string;
      ingredient?: string;
      limit?: number;
    },
  ): Promise<{ lines: GoldenLine[]; scanned: number }> {
    const { lines, runById } = await this.ratedLines();
    const limit = Math.min(
      query.limit ?? WISDOM_LIMITS.FIND_DEFAULT,
      WISDOM_LIMITS.FIND_MAX,
    );
    const found: GoldenLine[] = [];
    for (const line of lines) {
      if (!isGolden(line)) continue;
      const run = runById.get(line.runId);
      if (!run) continue;
      if (query.code && run.roleplayCode !== query.code) continue;
      if (
        query.ingredient &&
        !ingredientCodes(pinsOf(run)).includes(query.ingredient)
      )
        continue;
      if (!matchesSituation(line.situation, query)) continue;
      const text = (run.transcript ?? []).find((l) => l.seq === line.seq)?.text;
      if (!text) continue;
      found.push({
        run: refOf(run),
        seq: line.seq,
        roleplay: run.roleplayCode,
        version: run.roleplayVersion,
        text,
        real: line.real,
        situation: line.situation,
      });
      if (found.length >= limit) break;
    }
    return { lines: found, scanned: lines.length };
  }

  /**
   * The gold set: every staff-labelled counselor turn with the observer's
   * labels for it, and their agreement per behaviour. With `withTurns`, the
   * turns themselves (the counselor line and the character line before it),
   * so the current observer can be re-run on them.
   */
  async goldSet(
    filter: {
      code?: string;
      behaviour?: string;
      withTurns?: boolean;
      limit?: number;
    } = {},
  ) {
    const rows = await this.labels.find({
      order: { updatedAt: 'DESC' },
      take: WISDOM_LIMITS.SCAN_MAX,
    });
    const runIds = [...new Set(rows.map((r) => r.runId))];
    const runs = runIds.length
      ? await this.runs.find({ where: { id: In(runIds) } })
      : [];
    const runById = new Map(runs.map((r) => [r.id, r]));
    const items: Array<{
      run: string;
      roleplay: string | null;
      version: string;
      seq: number;
      staff: string[];
      observer: string[];
      counselor: string;
      characterBefore: string | null;
    }> = [];
    for (const row of rows) {
      const run = runById.get(row.runId);
      if (!run) continue;
      if (filter.code && run.roleplayCode !== filter.code) continue;
      const transcript = run.transcript ?? [];
      const observer = observerLabelsFor(
        transcript,
        run.activity ?? [],
        row.seq,
      );
      if (observer === null) continue;
      const index = transcript.findIndex((l) => l.seq === row.seq);
      const before = transcript
        .slice(0, index)
        .reverse()
        .find((l) => l.speaker === 'character');
      items.push({
        run: refOf(run),
        roleplay: run.roleplayCode,
        version: run.roleplayVersion,
        seq: row.seq,
        staff: row.behaviours ?? [],
        observer,
        counselor: transcript[index]?.text ?? '',
        characterBefore: before?.text ?? null,
      });
    }
    const agreement = behaviourAgreement(items);
    const behaviours = filter.behaviour
      ? Object.fromEntries(
          Object.entries(agreement.behaviours).filter(
            ([id]) => id === filter.behaviour,
          ),
        )
      : agreement.behaviours;
    const limit = Math.min(filter.limit ?? 50, 200);
    return {
      turns: agreement.turns,
      note:
        'Agreement between staff labels and the skill observer (ING-002), per behaviour, over ' +
        `staff-labelled turns. tooFew: under ${WISDOM_LIMITS.GOLD_TOO_FEW} turns where either said it.`,
      behaviours,
      ...(filter.withTurns
        ? {
            items: items
              .filter(
                (i) =>
                  !filter.behaviour ||
                  i.staff.includes(filter.behaviour) ||
                  i.observer.includes(filter.behaviour),
              )
              .slice(0, limit),
          }
        : {}),
    };
  }

  /**
   * Lines staff agree on (all real, or all not real), with the call up to
   * them, for a judge to be checked against. `unjudgedBy` leaves out lines
   * that judge version already gave a verdict on.
   */
  async staffRatedLines(filter: {
    unjudgedBy?: { judge: string; version: string };
    limit?: number;
  }) {
    const { lines, runById } = await this.ratedLines();
    let judged = new Set<string>();
    if (filter.unjudgedBy) {
      const done = await this.verdicts.find({
        where: {
          judge: filter.unjudgedBy.judge,
          judgeVersion: filter.unjudgedBy.version,
        },
        select: ['runId', 'seq'],
      });
      judged = new Set(done.map((d) => `${d.runId}:${d.seq}`));
    }
    const limit = Math.min(filter.limit ?? 50, 200);
    const out: Array<{
      run: string;
      seq: number;
      roleplay: string | null;
      title: string;
      staff: 'real' | 'not_real';
      before: Array<{ speaker: string; text: string }>;
      line: string;
    }> = [];
    for (const line of lines) {
      const verdict = staffVerdict(line);
      if (!verdict || judged.has(`${line.runId}:${line.seq}`)) continue;
      const run = runById.get(line.runId);
      const transcript = run?.transcript ?? [];
      const index = transcript.findIndex((l) => l.seq === line.seq);
      if (!run || index < 0) continue;
      out.push({
        run: refOf(run),
        seq: line.seq,
        roleplay: run.roleplayCode,
        title: run.roleplayTitle,
        staff: verdict,
        before: transcript
          .slice(Math.max(0, index - 8), index)
          .map((l) => ({ speaker: l.speaker, text: l.text.slice(0, 600) })),
        line: transcript[index].text,
      });
      if (out.length >= limit) break;
    }
    return { lines: out };
  }

  /** Store a judge's verdicts on staff-rated lines (one per line per judge version). */
  async recordJudgeVerdicts(
    judge: string,
    version: string,
    items: Array<{
      ref: string;
      seq: number;
      verdict: string;
      reason?: string | null;
    }>,
  ): Promise<{ stored: number; skipped: string[] }> {
    const skipped: string[] = [];
    let stored = 0;
    for (const item of items.slice(0, 200)) {
      try {
        const run = await findLabRun(this.runs, item.ref);
        lineOf(run, Number(item.seq), 'character');
        if (item.verdict !== 'real' && item.verdict !== 'not_real')
          throw new BadRequestException('verdict is real or not_real');
        await this.verdicts.upsert(
          {
            runId: run.id,
            seq: Number(item.seq),
            judge,
            judgeVersion: version,
            verdict: item.verdict,
            reason: clip(item.reason, 32) || null,
          },
          { conflictPaths: ['runId', 'seq', 'judge', 'judgeVersion'] },
        );
        stored += 1;
      } catch (error) {
        skipped.push(
          `${item.ref}:${item.seq} ${(error as Error).message}`.slice(0, 160),
        );
      }
    }
    return { stored, skipped };
  }

  /**
   * How each judge (its newest version) agrees with staff on the lines staff
   * agree about. Uncalibrated until CALIBRATION_MIN lines are compared.
   */
  async calibration() {
    const { lines } = await this.ratedLines();
    const staff = new Map<string, 'real' | 'not_real'>();
    for (const line of lines) {
      const verdict = staffVerdict(line);
      if (verdict) staff.set(`${line.runId}:${line.seq}`, verdict);
    }
    const rows = await this.verdicts.find({
      order: { createdAt: 'DESC' },
      take: WISDOM_LIMITS.SCAN_MAX,
    });
    const newest = new Map<string, string>();
    for (const row of rows)
      if (!newest.has(row.judge)) newest.set(row.judge, row.judgeVersion);
    const judges: Record<string, unknown> = {};
    for (const [judge, version] of newest) {
      const pairs = rows
        .filter((r) => r.judge === judge && r.judgeVersion === version)
        .map((r) => ({
          staff: staff.get(`${r.runId}:${r.seq}`),
          judge: r.verdict,
        }))
        .filter(
          (
            p,
          ): p is { staff: 'real' | 'not_real'; judge: 'real' | 'not_real' } =>
            Boolean(p.staff),
        );
      judges[judge] = { version, ...judgeCalibration(pairs) };
    }
    return {
      staffRatedLines: staff.size,
      judges,
      ...(newest.size
        ? {}
        : {
            note: 'No judge has been checked against staff ratings yet: every judge is uncalibrated.',
          }),
    };
  }

  /** Counts for the Wisdom view. */
  async counts() {
    const [ratings, labels] = await Promise.all([
      this.ratings.count(),
      this.labels.count(),
    ]);
    return { ratings, labels };
  }
}

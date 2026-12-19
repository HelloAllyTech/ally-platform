import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { parseRunRef } from '../../constants/roleplay-lab.constants';
import { RoleplayLabRun } from '../../entity/roleplay-lab-run.entity';
import { RoleplayLabBenchmarkBrief } from '../../entity/roleplay-lab-benchmark-brief.entity';
import { RoleplayLabEvidence } from '../../entity/roleplay-lab-evidence.entity';
import { RoleplayLabExperiment } from '../../entity/roleplay-lab-experiment.entity';
import { RoleplayLabLedgerEntry } from '../../entity/roleplay-lab-ledger-entry.entity';
import {
  EVIDENCE_KINDS,
  LESSON_REF_PATTERN,
  LESSON_STATUSES,
  REVISION_REF_PATTERN,
  REVISION_STATUSES,
  TARGET_PATTERN,
  TagQuery,
  WISDOM_LIMITS,
  WisdomTags,
  confidence,
  recheckReason,
  relevance,
  tagsFor,
} from '../wisdom';
import { WisdomWriter } from './lab-run-lookup';

export const REVISION_FIELDS = [
  'Tried',
  'Because',
  'Expected',
  'Result',
  'Learned',
];
export const LESSON_FIELDS = [
  'Do',
  'Because',
  'From',
  'Seen in',
  'Ingredients',
];

export interface EvidenceInput {
  kind: string;
  ref?: string;
  summary?: string;
  supports?: boolean;
  /** When the evidence is from (a run's date); now if not given. */
  observedAt?: string;
}

export interface EntryInput {
  ref?: string;
  target: string;
  version?: string | null;
  status?: string;
  title?: string;
  fields: Record<string, unknown>;
  tags?: Partial<WisdomTags>;
  evidence?: EvidenceInput[];
}

const clip = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
const iso = (d: Date | null | undefined) =>
  d ? new Date(d).toISOString() : null;

/**
 * The evidence ledger (the wisdom store's second piece): revisions and
 * lessons as structured records, each linked to its evidence and
 * counter-evidence, with a confidence and a re-check flag computed from them.
 * Builders retrieve the entries that match their situation (by roleplay,
 * ingredient, skill, feeling, failure kind) instead of reading whole docs.
 * Variant results and benchmark rounds are stored here too, and a variant
 * result becomes evidence for the revision it tested.
 */
@Injectable()
export class RoleplayLabLedgerService {
  constructor(
    @InjectRepository(RoleplayLabLedgerEntry)
    private readonly entries: Repository<RoleplayLabLedgerEntry>,
    @InjectRepository(RoleplayLabEvidence)
    private readonly evidence: Repository<RoleplayLabEvidence>,
    @InjectRepository(RoleplayLabExperiment)
    private readonly experiments: Repository<RoleplayLabExperiment>,
    @InjectRepository(RoleplayLabBenchmarkBrief)
    private readonly briefs: Repository<RoleplayLabBenchmarkBrief>,
    @InjectRepository(RoleplayLabRun)
    private readonly runs: Repository<RoleplayLabRun>,
  ) {}

  // -- writing --------------------------------------------------------------

  private cleanFields(raw: Record<string, unknown>, names: string[]) {
    const fields: Record<string, string> = {};
    for (const name of names) {
      const value = clip(raw?.[name], WISDOM_LIMITS.FIELD_MAX);
      if (value) fields[name] = value;
    }
    return fields;
  }

  /** Record a revision (`LAB-002-REV4`): a new one, or an update of its status and lines. */
  async recordRevision(
    input: EntryInput,
    writer: WisdomWriter,
    source = 'mcp',
  ) {
    const ref = clip(input.ref, 40).toUpperCase();
    if (!REVISION_REF_PATTERN.test(ref))
      throw new BadRequestException(
        'A revision ref looks like LAB-002-REV4 or ING-005-REV2.',
      );
    const target = ref.replace(/-REV\d+$/, '');
    const status = clip(input.status, 16);
    if (!(REVISION_STATUSES as readonly string[]).includes(status))
      throw new BadRequestException(
        `status is one of ${REVISION_STATUSES.join(', ')}.`,
      );
    const version = input.version ? clip(input.version, 32) : null;
    if ((status === 'abandoned') !== !version)
      throw new BadRequestException(
        'An abandoned revision, and only one, has no version (it never shipped).',
      );
    const fields = this.cleanFields(input.fields, REVISION_FIELDS);
    const missing = REVISION_FIELDS.filter((f) => !fields[f]);
    if (missing.length)
      throw new BadRequestException(
        `A revision needs every line: missing ${missing.join(', ')}.`,
      );
    return this.upsert(
      {
        kind: 'revision',
        ref,
        target,
        version,
        status,
        title:
          clip(input.title, WISDOM_LIMITS.TITLE_MAX) ||
          fields.Tried.slice(0, 120),
        fields,
        tags: input.tags,
      },
      input.evidence ?? [],
      writer,
      source,
    );
  }

  /** Record a lesson: a new one (ref given or the next `ING-005-L<n>`), or an update. */
  async recordLesson(input: EntryInput, writer: WisdomWriter, source = 'mcp') {
    const target = clip(input.target, 16).toUpperCase();
    if (!TARGET_PATTERN.test(target))
      throw new BadRequestException(
        'A lesson is about a roleplay or an ingredient: LAB-002 or ING-005.',
      );
    let ref = clip(input.ref, 40).toUpperCase();
    if (
      ref &&
      (!LESSON_REF_PATTERN.test(ref) || !ref.startsWith(`${target}-L`))
    )
      throw new BadRequestException(`A lesson ref looks like ${target}-L3.`);
    if (!ref) ref = await this.nextLessonRef(target);
    const title = clip(input.title, WISDOM_LIMITS.TITLE_MAX);
    if (!title)
      throw new BadRequestException(
        'A lesson needs a title: the lesson in a few words.',
      );
    const fields = this.cleanFields(input.fields, LESSON_FIELDS);
    const missing = ['Do', 'Because', 'From', 'Seen in'].filter(
      (f) => !fields[f],
    );
    if (missing.length)
      throw new BadRequestException(`A lesson needs ${missing.join(', ')}.`);
    const status = clip(input.status, 16) || 'active';
    if (!(LESSON_STATUSES as readonly string[]).includes(status))
      throw new BadRequestException(
        `A lesson's status is ${LESSON_STATUSES.join(' or ')}.`,
      );
    return this.upsert(
      {
        kind: 'lesson',
        ref,
        target,
        version: null,
        status,
        title,
        fields,
        tags: input.tags,
      },
      input.evidence ?? [],
      writer,
      source,
    );
  }

  private async nextLessonRef(target: string): Promise<string> {
    const rows = await this.entries.find({
      where: { target, kind: 'lesson' },
      select: ['ref'],
    });
    const n = rows.reduce(
      (max, r) => Math.max(max, Number(r.ref.split('-L')[1]) || 0),
      0,
    );
    return `${target}-L${n + 1}`;
  }

  private async upsert(
    entry: {
      kind: 'revision' | 'lesson';
      ref: string;
      target: string;
      version: string | null;
      status: string;
      title: string;
      fields: Record<string, string>;
      tags?: Partial<WisdomTags>;
    },
    evidence: EvidenceInput[],
    writer: WisdomWriter,
    source: string,
  ) {
    const text = `${entry.target} ${entry.title} ${Object.values(entry.fields).join(' ')}`;
    const tags = tagsFor(text, {
      ...entry.tags,
      ...(entry.target.startsWith('LAB')
        ? { roleplays: [entry.target, ...(entry.tags?.roleplays ?? [])] }
        : { ingredients: [entry.target, ...(entry.tags?.ingredients ?? [])] }),
    });
    const existing = await this.entries.findOneBy({ ref: entry.ref });
    const values = {
      ...entry,
      tags,
      source: existing && source === 'import' ? existing.source : source,
      writtenByUserId: writer.userId,
      writtenByKeyId: writer.keyId,
    };
    let id: string;
    if (existing) {
      await this.entries.update(existing.id, values);
      id = existing.id;
    } else {
      const result = await this.entries.insert(values);
      id = String(result.identifiers[0]?.id);
    }
    if (evidence.length) await this.insertEvidence(id, evidence, writer);
    await this.recompute(id);
    return { ...(await this.read(entry.ref)), created: !existing };
  }

  /** Add evidence (or, with supports false, counter-evidence) to an entry. */
  async addEvidence(ref: string, items: EvidenceInput[], writer: WisdomWriter) {
    const entry = await this.entries.findOneBy({
      ref: clip(ref, 40).toUpperCase(),
    });
    if (!entry) throw new NotFoundException(`No ledger entry "${ref}".`);
    if (!items.length)
      throw new BadRequestException('Give at least one piece of evidence.');
    await this.insertEvidence(entry.id, items, writer);
    await this.recompute(entry.id);
    return this.read(entry.ref);
  }

  private async insertEvidence(
    entryId: string,
    items: EvidenceInput[],
    writer: WisdomWriter,
  ) {
    if (items.length > WISDOM_LIMITS.EVIDENCE_PER_CALL_MAX)
      throw new BadRequestException(
        `At most ${WISDOM_LIMITS.EVIDENCE_PER_CALL_MAX} pieces of evidence at once.`,
      );
    const rows = [];
    for (const raw of items) {
      const kind = clip(raw?.kind, 16);
      if (!(EVIDENCE_KINDS as readonly string[]).includes(kind))
        throw new BadRequestException(
          `Evidence kind is one of ${EVIDENCE_KINDS.join(', ')}.`,
        );
      const ref = clip(raw.ref, 120);
      rows.push({
        entryId,
        kind,
        ref,
        summary: clip(raw.summary, WISDOM_LIMITS.FIELD_MAX),
        supports: raw.supports !== false,
        observedAt: await this.observedAt(kind, ref, raw.observedAt),
        writtenByUserId: writer.userId,
        writtenByKeyId: writer.keyId,
      });
    }
    await this.evidence.insert(rows);
  }

  /** When evidence is from: given, else a run's start, else now. */
  private async observedAt(kind: string, ref: string, given?: string) {
    if (given) {
      const date = new Date(given);
      if (!Number.isNaN(date.getTime())) return date;
    }
    if (kind === 'run') {
      const parsed = parseRunRef(ref);
      if (parsed) {
        const run = await this.runs.findOne({
          where: { runNumber: parsed.runNumber },
          select: ['id', 'startedAt'],
        });
        if (run?.startedAt) return new Date(run.startedAt);
      }
    }
    return new Date();
  }

  private async recompute(entryId: string) {
    const facts = await this.evidence.find({
      where: { entryId },
      select: ['supports', 'observedAt'],
    });
    const list = facts.map((f) => ({
      supports: f.supports,
      observedAt: new Date(f.observedAt),
    }));
    await this.entries.update(entryId, {
      confidence: confidence(list),
      recheckReason: recheckReason(list),
    });
  }

  // -- reading --------------------------------------------------------------

  /** One entry with all its evidence, supporting and against. */
  async read(ref: string) {
    const entry = await this.entries.findOneBy({
      ref: clip(ref, 40).toUpperCase(),
    });
    if (!entry) throw new NotFoundException(`No ledger entry "${ref}".`);
    const evidence = await this.evidence.find({
      where: { entryId: entry.id },
      order: { observedAt: 'DESC' },
      take: 200,
    });
    const shape = (e: RoleplayLabEvidence) => ({
      kind: e.kind,
      ref: e.ref,
      summary: e.summary,
      observedAt: iso(e.observedAt),
    });
    return {
      ...this.shape(entry),
      fields: entry.fields,
      evidence: evidence.filter((e) => e.supports).map(shape),
      counterEvidence: evidence.filter((e) => !e.supports).map(shape),
    };
  }

  private shape(entry: RoleplayLabLedgerEntry) {
    return {
      ref: entry.ref,
      kind: entry.kind,
      target: entry.target,
      version: entry.version,
      status: entry.status,
      title: entry.title,
      tags: entry.tags,
      confidence: entry.confidence,
      recheck: entry.recheckReason,
      source: entry.source,
      updatedAt: iso(entry.updatedAt),
    };
  }

  /**
   * The lessons (and, with `kinds`, revisions) that match a builder's
   * situation, best match first, each with its lines and evidence counts.
   * Retired lessons are left out.
   */
  async find(
    query: TagQuery & {
      kind?: 'lesson' | 'revision';
      target?: string;
      recheckOnly?: boolean;
      limit?: number;
    },
  ) {
    const rows = await this.entries.find({
      where: {
        kind: query.kind ?? 'lesson',
        ...(query.target ? { target: query.target } : {}),
      },
      order: { updatedAt: 'DESC' },
      take: WISDOM_LIMITS.SCAN_MAX,
    });
    const scored = rows
      .filter(
        (r) =>
          r.status !== 'retired' && (!query.recheckOnly || r.recheckReason),
      )
      .map((r) => ({
        row: r,
        score: relevance(
          r.tags ?? ({} as WisdomTags),
          `${r.title} ${Object.values(r.fields ?? {}).join(' ')}`,
          query,
        ),
      }))
      .filter((s) => s.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          (b.row.confidence ?? 0) - (a.row.confidence ?? 0),
      );
    const limit = Math.min(
      query.limit ?? WISDOM_LIMITS.FIND_DEFAULT,
      WISDOM_LIMITS.FIND_MAX,
    );
    const picked = scored.slice(0, limit).map((s) => s.row);
    const counts = await this.evidenceCounts(picked.map((r) => r.id));
    return {
      matched: scored.length,
      entries: picked.map((r) => ({
        ...this.shape(r),
        fields: r.fields,
        evidence: counts.get(r.id) ?? { for: 0, against: 0 },
      })),
    };
  }

  /** Every active lesson, for the curator: ref, the Do line, confidence and age. */
  async activeLessons() {
    const rows = await this.entries.find({
      where: { kind: 'lesson' },
      take: WISDOM_LIMITS.SCAN_MAX,
    });
    return rows
      .filter((r) => r.status !== 'retired')
      .map((r) => ({
        ref: r.ref,
        doLine: r.fields?.Do ?? '',
        confidence: r.confidence ?? 0,
        updatedAt: new Date(r.updatedAt),
      }));
  }

  /** Retire a lesson and record why, as counter-evidence, under the writer. */
  async retireLesson(ref: string, reason: string, writer: WisdomWriter) {
    const entry = await this.entries.findOneBy({ ref });
    if (!entry || entry.kind !== 'lesson' || entry.status === 'retired') return;
    await this.entries.update(entry.id, { status: 'retired' });
    await this.addEvidence(
      ref,
      [{ kind: 'note', ref: 'curator', summary: reason, supports: false }],
      writer,
    );
  }

  /** A roleplay's or ingredient's revisions, newest first: its journal. */
  async revisions(target: string, status?: string) {
    const rows = await this.entries.find({
      where: { kind: 'revision', target, ...(status ? { status } : {}) },
      take: 500,
    });
    rows.sort(
      (a, b) => Number(b.ref.split('-REV')[1]) - Number(a.ref.split('-REV')[1]),
    );
    const counts = await this.evidenceCounts(rows.map((r) => r.id));
    const next = rows.length ? Number(rows[0].ref.split('-REV')[1]) + 1 : 1;
    return {
      target,
      nextRevision: `${target}-REV${next}`,
      revisions: rows.map((r) => ({
        ...this.shape(r),
        fields: r.fields,
        evidence: counts.get(r.id) ?? { for: 0, against: 0 },
      })),
    };
  }

  private async evidenceCounts(ids: string[]) {
    const counts = new Map<string, { for: number; against: number }>();
    if (!ids.length) return counts;
    const rows = await this.evidence.find({
      where: { entryId: In(ids) },
      select: ['entryId', 'supports'],
    });
    for (const row of rows) {
      const c = counts.get(row.entryId) ?? { for: 0, against: 0 };
      if (row.supports) c.for += 1;
      else c.against += 1;
      counts.set(row.entryId, c);
    }
    return counts;
  }

  /** Every entry's ref and status for one target kind: what the repo's pointers must match. */
  async pointers() {
    const rows = await this.entries.find({
      select: ['ref', 'kind', 'target', 'version', 'status'],
    });
    return rows.map((r) => ({
      ref: r.ref,
      kind: r.kind,
      target: r.target,
      version: r.version,
      status: r.status,
    }));
  }

  // -- experiments ----------------------------------------------------------

  async recordExperiment(
    input: {
      kind: string;
      subject: string;
      revisionRef?: string | null;
      sides?: Record<string, unknown>;
      results?: Record<string, unknown>;
      verdict: string;
      runs?: number;
      costUsd?: number | null;
      /** For a variant: does it support the revision (default true)? */
      supports?: boolean;
    },
    writer: WisdomWriter,
  ) {
    if (input.kind !== 'variant' && input.kind !== 'benchmark')
      throw new BadRequestException('kind is variant or benchmark.');
    const subject = clip(input.subject, 16).toUpperCase();
    if (input.kind === 'variant' && !TARGET_PATTERN.test(subject))
      throw new BadRequestException(
        'A variant compares a roleplay (LAB-002) or an ingredient (ING-005).',
      );
    const verdict = clip(input.verdict, WISDOM_LIMITS.FIELD_MAX);
    if (!verdict)
      throw new BadRequestException(
        'Say in plain words what the comparison showed (verdict).',
      );
    const results = input.results ?? {};
    if (JSON.stringify(results).length > WISDOM_LIMITS.SUMMARY_JSON_MAX)
      throw new BadRequestException(
        'results is too large: keep the numbers, not the transcripts.',
      );
    const revisionRef = input.revisionRef
      ? clip(input.revisionRef, 40).toUpperCase()
      : null;
    const sides: Record<string, string> = {};
    for (const [k, v] of Object.entries(input.sides ?? {}).slice(0, 6))
      sides[clip(k, 20)] = clip(String(v), 200);
    const result = await this.experiments.insert({
      kind: input.kind,
      subject: input.kind === 'benchmark' ? 'builder' : subject,
      revisionRef,
      sides,
      results: results as never,
      verdict,
      runs: Number.isInteger(input.runs) ? (input.runs as number) : 0,
      costUsd:
        typeof input.costUsd === 'number' && Number.isFinite(input.costUsd)
          ? input.costUsd
          : null,
      writtenByUserId: writer.userId,
      writtenByKeyId: writer.keyId,
    });
    const row = await this.experiments.findOneByOrFail({
      id: String(result.identifiers[0]?.id),
    });
    const ref = `${input.kind === 'variant' ? 'VAR' : 'BENCH'}-${row.number}`;
    let linked: string | null = null;
    if (revisionRef && (await this.entries.findOneBy({ ref: revisionRef }))) {
      await this.addEvidence(
        revisionRef,
        [
          {
            kind: input.kind,
            ref,
            summary: verdict,
            supports: input.supports !== false,
          },
        ],
        writer,
      );
      linked = revisionRef;
    }
    return { ...this.experimentShape(row), linkedTo: linked };
  }

  private experimentShape(row: RoleplayLabExperiment) {
    return {
      ref: `${row.kind === 'variant' ? 'VAR' : 'BENCH'}-${row.number}`,
      kind: row.kind,
      subject: row.subject,
      revision: row.revisionRef,
      sides: row.sides,
      verdict: row.verdict,
      runs: row.runs,
      costUsd: row.costUsd,
      at: iso(row.createdAt),
    };
  }

  async listExperiments(filter: {
    kind?: string;
    subject?: string;
    withResults?: boolean;
    limit?: number;
  }) {
    const rows = await this.experiments.find({
      where: {
        ...(filter.kind
          ? { kind: filter.kind as 'variant' | 'benchmark' }
          : {}),
        ...(filter.subject ? { subject: filter.subject } : {}),
      },
      order: { createdAt: 'DESC' },
      take: Math.min(filter.limit ?? 20, 100),
    });
    return rows.map((r) => ({
      ...this.experimentShape(r),
      ...(filter.withResults ? { results: r.results } : {}),
    }));
  }

  // -- benchmark briefs (private) -------------------------------------------

  async saveBrief(
    input: {
      code: string;
      title: string;
      brief: string;
      heldOutCases: unknown;
    },
    writer: WisdomWriter,
  ) {
    const code = clip(input.code, 16).toUpperCase();
    if (!/^BRIEF-\d{1,3}$/.test(code))
      throw new BadRequestException('A brief code looks like BRIEF-1.');
    const brief = clip(input.brief, WISDOM_LIMITS.BRIEF_MAX);
    const title = clip(input.title, 200);
    if (!brief || !title)
      throw new BadRequestException('A brief needs a title and its text.');
    if (!Array.isArray(input.heldOutCases) || !input.heldOutCases.length)
      throw new BadRequestException(
        'A brief needs its held-out cases (a list).',
      );
    if (
      JSON.stringify(input.heldOutCases).length > WISDOM_LIMITS.CASES_JSON_MAX
    )
      throw new BadRequestException('The held-out cases are too large.');
    const existing = await this.briefs.findOneBy({ code });
    if (existing)
      throw new BadRequestException(
        `${code} exists: briefs and their held-out cases are written once, so rounds stay comparable.`,
      );
    await this.briefs.insert({
      code,
      title,
      brief,
      heldOutCases: input.heldOutCases,
      writtenByKeyId: writer.keyId,
      writtenByUserId: writer.userId,
    });
    return { code, title, cases: input.heldOutCases.length };
  }

  async listBriefs(withCases: boolean) {
    const rows = await this.briefs.find({ order: { code: 'ASC' } });
    return rows.map((r) => ({
      code: r.code,
      title: r.title,
      brief: r.brief,
      cases: (r.heldOutCases ?? []).length,
      ...(withCases ? { heldOutCases: r.heldOutCases } : {}),
    }));
  }

  // -- the Wisdom view ------------------------------------------------------

  async overview() {
    const [lessons, revisions, experiments, briefs] = await Promise.all([
      this.entries.find({
        where: { kind: 'lesson' },
        order: { updatedAt: 'DESC' },
        take: 300,
      }),
      this.entries.count({ where: { kind: 'revision' } }),
      this.experiments.find({ order: { createdAt: 'DESC' }, take: 50 }),
      this.briefs.count(),
    ]);
    const counts = await this.evidenceCounts(lessons.map((l) => l.id));
    return {
      lessons: lessons.map((l) => ({
        ...this.shape(l),
        fields: l.fields,
        evidence: counts.get(l.id) ?? { for: 0, against: 0 },
      })),
      revisions,
      variants: experiments
        .filter((e) => e.kind === 'variant')
        .map((e) => this.experimentShape(e)),
      benchmarks: experiments
        .filter((e) => e.kind === 'benchmark')
        .map((e) => ({ ...this.experimentShape(e), results: e.results })),
      briefs,
    };
  }
}

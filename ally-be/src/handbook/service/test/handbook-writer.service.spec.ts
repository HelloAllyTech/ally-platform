import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { HandbookChapterVersion } from '../../entity/handbook-chapter-version.entity';
import { HandbookErrorCode } from '../../enum/handbook.enum';
import { HandbookProcessingError } from '../../util/handbook-error.util';
import { normalise } from '../../util/vector.util';
import { HandbookModelService } from '../handbook-model.service';
import { GenerationContext } from '../handbook-outline.service';
import { EngineNote, TreeNode } from '../handbook-tree.service';
import { HandbookWriterService, WriteJob } from '../handbook-writer.service';

/** Deterministic synthetic chapter text (no real content). */
const para = (n: number, tag: string) =>
  Array.from({ length: n }, (_, i) =>
    i % 11 === 0
      ? `${tag}${i}`
      : ['ideas', 'grow', 'when', 'people', 'try', 'things', 'out'][i % 7],
  ).join(' ') + '.';

const goodReply = () =>
  JSON.stringify({
    inShort:
      'Ideas grow when people try them out. Small tests teach more than long plans.',
    bodyMd: `## Why it matters\n\n${para(150, 'a')}\n\n## How it works\n\n${para(500, 'b')}\n\n## A worked example\n\n${para(250, 'c')}\n\n:::deeper\n${para(100, 'd')}\n:::`,
    takeaways: ['Try small.', 'Learn fast.', 'Keep going.'],
    glossary: [{ term: 'Test', definition: 'A small try.' }],
  });
const shortReply = () =>
  JSON.stringify({
    inShort: 'Too short to stand alone, honestly.',
    bodyMd: '## Why it matters\n\nTiny.',
    takeaways: ['x'],
    glossary: [],
  });

function fakeLlm(
  replies: (string | { text: string; stop?: string } | Error)[],
) {
  const calls: { taskId: string; prompt: string; system: string }[] = [];
  return {
    calls,
    complete: async (req: {
      taskId: string;
      prompt: string;
      system: string;
    }) => {
      calls.push(req);
      const r = replies.shift() ?? goodReply();
      if (r instanceof Error) throw r;
      const text = typeof r === 'string' ? r : r.text;
      return {
        text,
        model: req.taskId.includes('grade') ? 'gpt-4o-mini' : 'gpt-5-mini',
        provider: 'openai',
        source: 'tier',
        usage: { inputTokens: 4000, outputTokens: 5000 },
        stopReason: typeof r === 'string' ? 'end_turn' : (r.stop ?? 'end_turn'),
      };
    },
  };
}

function setup(
  replies: Parameters<typeof fakeLlm>[0],
  previous: HandbookChapterVersion | null = null,
) {
  const llm = fakeLlm(replies);
  const writer = new HandbookWriterService(
    {} as never,
    new HandbookModelService(llm as never),
  );
  const stored: unknown[] = [];
  jest.spyOn(writer, 'store').mockImplementation(async (_n, ch, meta) => {
    stored.push({ ch, meta });
    return { id: 'cv' } as HandbookChapterVersion;
  });
  let spent = 0;
  const ctx: GenerationContext = {
    handbookId: 'b',
    runId: 'r',
    cursor: {},
    spend: async (u) => {
      spent += u;
    },
    checkpoint: async () => 'go',
    saveCursor: async () => undefined,
  };
  const v = normalise(Float32Array.from([1, 0, 0, 0]));
  const notes: EngineNote[] = ['n1', 'n2', 'n3'].map((id, i) => ({
    id,
    kind: i === 0 ? 'stance' : 'claim',
    level: 'beginner',
    text: `Synthetic key point number ${i} about trying ideas out early.`,
    topicHint: 'trying ideas',
    vector: v,
  }));
  const node: TreeNode = {
    id: 'c1',
    parentId: 'u1',
    type: 'chapter',
    title: 'Why small tests work',
    slug: 'why-small-tests-work',
    brief: 'Scope.\nNot covered here: x.',
    level: 'beginner',
    position: 0,
    prerequisiteIds: [],
    hidden: false,
    noteIds: ['n1', 'n2', 'n3'],
    noteCount: 3,
  };
  const tree: TreeNode[] = [
    {
      ...node,
      id: 's1',
      parentId: null,
      type: 'section',
      slug: 's',
      noteIds: [],
    },
    {
      ...node,
      id: 'u1',
      parentId: 's1',
      type: 'subsection',
      slug: 'u',
      noteIds: [],
    },
    node,
  ];
  const job: WriteJob = {
    bookSlug: 'ai',
    bookTitle: 'Handbook',
    voice: 'balanced',
    node,
    tree,
    noteById: new Map(notes.map((n) => [n.id, n])),
    paths: new Map([['c1', 's/u/why-small-tests-work']]),
    relatedIds: [],
    previous,
  };
  return { llm, writer, ctx, job, stored, spent: () => spent };
}

describe('HandbookWriterService (fake LLM)', () => {
  const writeCost = computeCostUsd('gpt-5-mini', 4000, 5000).costUsd;

  it('writes a first version graded new, sending key points but never anything else', async () => {
    const t = setup([goodReply()]);
    await t.writer.write(t.ctx, t.job);
    expect(t.llm.calls).toHaveLength(1);
    expect(t.llm.calls[0].taskId).toBe('handbook-chapter-write');
    expect(t.llm.calls[0].prompt).toContain('Synthetic key point number 0');
    expect(t.stored).toHaveLength(1);
    const meta = (
      t.stored[0] as {
        meta: { grade: string; noteIds: string[]; hash: string };
      }
    ).meta;
    expect(meta.grade).toBe('new');
    expect(meta.noteIds).toEqual(['n1', 'n2', 'n3']);
    expect(meta.hash).toHaveLength(64);
    expect(t.spent()).toBeCloseTo(writeCost, 8);
  });

  it('retries once with the problems listed and keeps the better draft', async () => {
    const t = setup([shortReply(), goodReply()]);
    await t.writer.write(t.ctx, t.job);
    expect(t.llm.calls).toHaveLength(2);
    expect(t.llm.calls[1].prompt).toMatch(/PREVIOUS DRAFT HAD THESE PROBLEMS/);
    const ch = (t.stored[0] as { ch: { takeaways: string[] } }).ch;
    expect(ch.takeaways).toHaveLength(3);
    expect(t.spent()).toBeCloseTo(writeCost * 2, 8);
  });

  it('keeps the first draft when the retry is worse, leaving the gate to hold it', async () => {
    const t = setup([shortReply(), 'not json at all']);
    await t.writer.write(t.ctx, t.job);
    expect((t.stored[0] as { ch: { bodyMd: string } }).ch.bodyMd).toMatch(
      /Tiny/,
    );
  });

  it('a rewrite is graded by the cheap model', async () => {
    const prev = Object.assign(new HandbookChapterVersion(), {
      inShort: 'old',
      takeaways: ['a'],
      bodyMd: '## Old',
      wordCount: 900,
    });
    const t = setup(
      [
        goodReply(),
        JSON.stringify({ grade: 'small', whatChanged: 'Clearer example' }),
      ],
      prev,
    );
    await t.writer.write(t.ctx, t.job);
    expect(t.llm.calls.map((c) => c.taskId)).toEqual([
      'handbook-chapter-write',
      'handbook-change-grade',
    ]);
    const meta = (
      t.stored[0] as { meta: { grade: string; whatChanged: string } }
    ).meta;
    expect(meta).toMatchObject({
      grade: 'small',
      whatChanged: 'Clearer example',
    });
  });

  it('an unusable or truncated reply twice fails the chapter with a fixed code, still counting the cost', async () => {
    const t = setup(['nope', { text: goodReply(), stop: 'max_tokens' }]);
    await expect(t.writer.write(t.ctx, t.job)).rejects.toEqual(
      new HandbookProcessingError(HandbookErrorCode.MODEL_OUTPUT_UNUSABLE),
    );
    expect(t.spent()).toBeCloseTo(writeCost * 2, 8);
    expect(t.stored).toHaveLength(0);
  });

  it('a provider error never surfaces its message', async () => {
    const t = setup([
      new Error('echo of the secret prompt'),
      new Error('again'),
    ]);
    await expect(t.writer.write(t.ctx, t.job)).rejects.toThrow(
      new HandbookProcessingError(HandbookErrorCode.PROCESSING_FAILED),
    );
  });
});

describe('HandbookWriterService: revise, don’t rewrite (§7.3)', () => {
  const NEW_POINT =
    'A brand new synthetic point about pairing tests with notes.';
  const MOVED_POINT =
    'Synthetic key point number 2 about trying ideas out early.';
  const reviseReply = (grade: unknown = 'meaningful') =>
    JSON.stringify({
      ...JSON.parse(goodReply()),
      grade,
      whatChanged: 'Now covers pairing tests with notes',
    });
  const previous = (body = '## Why it matters\n\nOld text.') =>
    Object.assign(new HandbookChapterVersion(), {
      title: 'Why small tests work',
      inShort: 'Old in short text that is long enough.',
      bodyMd: body,
      takeaways: ['Old one.', 'Old two.', 'Old three.'],
      glossary: [],
      wordCount: 900,
      noteIds: ['n1', 'n2', 'n3'],
      inputHash: 'x'.repeat(64),
      relatedNodeIds: [],
    });
  /** n4 is new to the chapter; n3 moved to another chapter. */
  function reviseSetup(
    replies: Parameters<typeof setup>[0],
    prev = previous(),
  ) {
    const t = setup(replies, prev);
    const n4: EngineNote = {
      id: 'n4',
      kind: 'example',
      level: 'beginner',
      text: NEW_POINT,
      topicHint: 'trying ideas',
      vector: t.job.noteById.get('n1')!.vector,
    };
    t.job.noteById.set('n4', n4);
    t.job.node.noteIds = ['n1', 'n2', 'n4'];
    t.job.revise = { added: ['n4'], removed: ['n3'] };
    return t;
  }
  const meta = (t: { stored: unknown[] }) =>
    (t.stored[0] as { meta: Record<string, unknown> }).meta;

  it('sends the current chapter and ONLY the added and moved-away key points, never the unchanged ones', async () => {
    const t = reviseSetup([reviseReply()]);
    await t.writer.write(t.ctx, t.job);
    expect(t.llm.calls).toHaveLength(1);
    const call = t.llm.calls[0];
    expect(call.taskId).toBe('handbook-revise');
    expect(call.prompt).toContain('Old text.'); // the current chapter
    expect(call.prompt).toContain(NEW_POINT);
    expect(call.prompt).toContain(MOVED_POINT);
    // Unchanged key points n1 and n2 are never re-sent.
    expect(call.prompt).not.toContain('Synthetic key point number 0');
    expect(call.prompt).not.toContain('Synthetic key point number 1');
    expect(call.system).toMatch(/NEVER REFER TO SOURCES/);
    expect(meta(t)).toMatchObject({
      grade: 'meaningful',
      whatChanged: 'Now covers pairing tests with notes',
      writeKind: 'revise',
      noteIds: ['n1', 'n2', 'n4'],
    });
  });

  it('a revision that fails a quality gate is replaced by a clean full rewrite', async () => {
    const t = reviseSetup([
      JSON.stringify({ ...JSON.parse(shortReply()), grade: 'small' }),
      goodReply(),
      JSON.stringify({ grade: 'meaningful', whatChanged: 'More examples' }),
    ]);
    await t.writer.write(t.ctx, t.job);
    expect(t.llm.calls.map((c) => c.taskId)).toEqual([
      'handbook-revise',
      'handbook-chapter-write',
      'handbook-change-grade',
    ]);
    // The full write reads all the chapter's key points again.
    expect(t.llm.calls[1].prompt).toContain('Synthetic key point number 0');
    expect(meta(t)).toMatchObject({ writeKind: 'write', grade: 'meaningful' });
    expect(t.stored).toHaveLength(1);
  });

  it('an unusable revision falls back to a full write too', async () => {
    const t = reviseSetup([
      'nope',
      'still nope',
      goodReply(),
      '{"grade":"small"}',
    ]);
    await t.writer.write(t.ctx, t.job);
    expect(t.llm.calls.map((c) => c.taskId)).toEqual([
      'handbook-revise',
      'handbook-revise',
      'handbook-chapter-write',
      'handbook-change-grade',
    ]);
  });

  it('a revision without a usable grade asks the cheap grader', async () => {
    const t = reviseSetup([
      reviseReply('enormous'),
      JSON.stringify({
        grade: 'major',
        whatChanged: 'Rewritten around examples',
      }),
    ]);
    await t.writer.write(t.ctx, t.job);
    expect(t.llm.calls.map((c) => c.taskId)).toEqual([
      'handbook-revise',
      'handbook-change-grade',
    ]);
    expect(meta(t)).toMatchObject({ grade: 'major', writeKind: 'revise' });
  });

  it('grading guard: a revision that changes (almost) nothing is small, silent, and the reviser’s claim is ignored', async () => {
    const same = JSON.parse(goodReply());
    const prev = Object.assign(previous(same.bodyMd), {
      inShort: same.inShort,
      takeaways: same.takeaways,
    });
    const t = reviseSetup([reviseReply('major')], prev);
    await t.writer.write(t.ctx, t.job);
    expect(t.llm.calls).toHaveLength(1); // no grader call
    expect(meta(t)).toMatchObject({ grade: 'small', whatChanged: null });
  });

  it('grading guard on a full rewrite: identical text needs no grader call', async () => {
    const same = JSON.parse(goodReply());
    const prev = Object.assign(previous(same.bodyMd), {
      inShort: same.inShort,
      takeaways: same.takeaways,
    });
    const t = setup([goodReply()], prev);
    await t.writer.write(t.ctx, t.job);
    expect(t.llm.calls.map((c) => c.taskId)).toEqual([
      'handbook-chapter-write',
    ]);
    expect(meta(t)).toMatchObject({ grade: 'small', whatChanged: null });
  });

  it('a renamed chapter with unchanged content is re-stored under its new title with no model call', async () => {
    const t = setup([]);
    const prev = previous();
    await t.writer.retitle({ id: 'c1', title: 'A new title' }, prev, 'r');
    expect(t.llm.calls).toHaveLength(0);
    expect(meta(t)).toMatchObject({
      grade: 'small',
      whatChanged: null,
      writeKind: 'retitle',
      hash: prev.inputHash,
    });
  });
});

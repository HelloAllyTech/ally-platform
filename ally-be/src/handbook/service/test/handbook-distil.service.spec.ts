import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { HandbookDistilService, parsePoints } from '../handbook-distil.service';

const PASSAGE =
  'Retrieval augmented generation gives a language model a short list of relevant documents before ' +
  'it answers, so that the answer can lean on facts it was never trained on. The retriever finds ' +
  'passages by meaning rather than by exact words, which is why it copes with differently phrased questions.';

const ok = (points: unknown[]) => ({
  text: JSON.stringify({ points }),
  usage: { inputTokens: 100, outputTokens: 40 },
  stopReason: 'end_turn',
});

function service(reply: () => unknown) {
  const llm = { complete: jest.fn(async () => reply()) };
  return {
    llm,
    svc: new HandbookDistilService(llm as unknown as LlmCompletionService),
  };
}

const chunk = { text: PASSAGE, heading: '' };
const ctx = { handbookId: 'book-1' };

describe('parsePoints', () => {
  it('reads plain, fenced and chatty JSON', () => {
    const body = '{"points":[{"text":"a"}]}';
    expect(parsePoints(body)).toHaveLength(1);
    expect(parsePoints('```json\n' + body + '\n```')).toHaveLength(1);
    expect(
      parsePoints('Here you go: ' + body + ' Hope that helps'),
    ).toHaveLength(1);
  });

  it('returns null for unusable replies', () => {
    expect(parsePoints('not json')).toBeNull();
    expect(parsePoints('{"nope":1}')).toBeNull();
  });
});

describe('HandbookDistilService', () => {
  it('keeps a clean paraphrase and sends only ids as usage metadata', async () => {
    const { svc, llm } = service(() =>
      ok([
        {
          kind: 'mechanism',
          text: 'A model can look things up first: a search step hands it a few fitting documents, and it writes its answer using them, so it can use facts outside its training.',
          topic: 'retrieval augmented generation',
          level: 'intermediate',
        },
      ]),
    );
    const { points, stats } = await svc.distil([chunk], ctx);
    expect(points).toHaveLength(1);
    expect(points[0].kind).toBe('mechanism');
    expect(stats.tokensIn).toBe(100);
    const call = (
      llm.complete.mock.calls as unknown as [Record<string, unknown>][]
    )[0][0];
    expect(call.usageMetadata).toEqual({ handbookId: 'book-1' });
  });

  it('drops lifted wording, source references, and badly sized points', async () => {
    const { svc } = service(() =>
      ok([
        {
          kind: 'claim',
          text: 'The retriever finds passages by meaning rather than by exact words, which is why it copes with differently phrased questions.',
        },
        {
          kind: 'claim',
          text: 'The author explains how retrieval makes answers more reliable for users.',
        },
        { kind: 'claim', text: 'Too short.' },
      ]),
    );
    const { points, stats } = await svc.distil([chunk], ctx);
    expect(points).toHaveLength(0);
    expect(stats.droppedCopy).toBe(1);
    expect(stats.droppedSourceReference).toBe(1);
    expect(stats.droppedShape).toBe(1);
  });

  it('defaults unknown kind and level, and de-duplicates', async () => {
    const text =
      'Search by meaning compares ideas instead of spelling, so a question worded differently still finds the right passage.';
    const { svc } = service(() =>
      ok([
        { kind: 'weird', text, topic: 't', level: 'expert' },
        { kind: 'claim', text, topic: 't', level: 'beginner' },
      ]),
    );
    const { points } = await svc.distil([chunk], ctx);
    expect(points).toHaveLength(1);
    expect(points[0].kind).toBe('claim');
    expect(points[0].level).toBe('beginner');
  });

  it('retries once on an unusable reply, then counts the chunk as skipped', async () => {
    const { svc, llm } = service(() => ({
      text: 'sorry',
      usage: { inputTokens: 1, outputTokens: 1 },
      stopReason: 'end_turn',
    }));
    const { points, stats } = await svc.distil([chunk], ctx);
    expect(points).toEqual([]);
    expect(stats.skippedChunks).toBe(1);
    expect(llm.complete).toHaveBeenCalledTimes(2);
  });

  it('survives a thrown model error without leaking its message', async () => {
    const secret = 'PASSAGE TEXT ECHOED IN ERROR';
    const llm = {
      complete: jest.fn(async () => {
        throw new Error(secret);
      }),
    };
    const svc = new HandbookDistilService(
      llm as unknown as LlmCompletionService,
    );
    const { stats } = await svc.distil([chunk], ctx);
    expect(stats.skippedChunks).toBe(1);
    expect(JSON.stringify(stats)).not.toContain(secret);
  });
});

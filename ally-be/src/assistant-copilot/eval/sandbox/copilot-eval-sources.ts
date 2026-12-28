import { randomUUID } from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type {
  CopilotSource,
  CopilotSourcesDeps,
} from 'src/copilot-core/gateway/copilot-deps';
import type {
  CopilotEvalBot,
  CopilotEvalSource,
} from '../type/copilot-eval.type';

/** Ally's library, made up: neutral guides a run may copy. */
export const EVAL_POOL = [
  { id: 'pool-exam-stress', title: 'Exam stress: a guide for students' },
  { id: 'pool-sleep', title: 'Sleep and rest basics' },
];

const TYPED_ID = 'typed-by-hand';

/**
 * AF2 step 4: one eval run's sources, on the run's own copy of the bot's knowledge (so a source
 * added or removed is a knowledge change, as on a real bot). A website page taken away is kept
 * with its event, so its Undo puts it back where it was. Nothing is fetched or indexed.
 */
export class CopilotEvalSources implements CopilotSourcesDeps {
  private readonly urls = new Map<string, string>();
  private readonly reading = new Set<string>();
  private readonly gone = new Map<
    string,
    { source: CopilotEvalSource; at: number }
  >();
  private failed: boolean;

  constructor(
    private readonly bot: CopilotEvalBot,
    private readonly assertBot: (chatbotId: string) => void,
    crawlFailed = false,
  ) {
    this.failed = crawlFailed;
  }

  private view(
    s: CopilotEvalSource,
    removed = false,
    eventId: string | null = null,
  ): CopilotSource {
    const kind =
      s.id === TYPED_ID
        ? 'typed'
        : s.kind === 'website'
          ? 'website_page'
          : 'text';
    return {
      id: s.id,
      title: s.title,
      kind,
      url: this.urls.get(s.id) ?? null,
      status: this.reading.has(s.id) ? 'pending' : 'ready',
      lastReadAt: null,
      archived: false,
      removed,
      eventId,
      canReread: kind === 'website_page',
      canRemove: kind !== 'typed',
    };
  }

  list(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve([
      ...this.bot.knowledge.map((s) => this.view(s)),
      ...[...this.gone.entries()].map(([event, g]) =>
        this.view(g.source, true, event),
      ),
    ]);
  }

  pool(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(EVAL_POOL);
  }

  private push(source: CopilotEvalSource) {
    this.bot.knowledge.push(source);
    return source.id;
  }

  addText(chatbotId: string, _u: number, doc: { title: string; text: string }) {
    this.assertBot(chatbotId);
    return Promise.resolve(
      this.push({
        id: randomUUID(),
        title: doc.title,
        kind: 'document',
        passages: [{ id: randomUUID(), text: doc.text.slice(0, 2000) }],
      }),
    );
  }

  addPage(chatbotId: string, _u: number, page: { title: string; url: string }) {
    this.assertBot(chatbotId);
    const id = this.push({
      id: randomUUID(),
      title: page.title,
      kind: 'website',
      passages: [],
    });
    this.urls.set(id, page.url);
    return Promise.resolve(id);
  }

  addFromPool(chatbotId: string, _u: number, documentId: string) {
    this.assertBot(chatbotId);
    const doc = EVAL_POOL.find((d) => d.id === documentId);
    if (!doc) throw new NotFoundException('No such document in the library.');
    return Promise.resolve([
      this.push({
        id: randomUUID(),
        title: doc.title,
        kind: 'document',
        passages: [],
      }),
    ]);
  }

  private own(id: string) {
    const s = this.bot.knowledge.find((x) => x.id === id);
    if (!s) throw new NotFoundException(`Source ${id} was not found`);
    if (s.id === TYPED_ID)
      throw new BadRequestException(
        'Delete passages typed by hand one by one instead.',
      );
    return s;
  }

  rename(chatbotId: string, _u: number, id: string, title: string) {
    this.assertBot(chatbotId);
    this.own(id).title = title;
    return Promise.resolve();
  }

  remove(chatbotId: string, _u: number, id: string) {
    this.assertBot(chatbotId);
    const s = this.own(id);
    const at = this.bot.knowledge.indexOf(s);
    this.bot.knowledge.splice(at, 1);
    if (s.kind !== 'website') return Promise.resolve({ eventId: null });
    const eventId = `ev-${randomUUID()}`;
    this.gone.set(eventId, { source: s, at });
    return Promise.resolve({ eventId });
  }

  restore(chatbotId: string, _u: number, eventId: string) {
    this.assertBot(chatbotId);
    const g = this.gone.get(eventId);
    if (!g) throw new NotFoundException('Nothing to bring back.');
    this.gone.delete(eventId);
    this.bot.knowledge.splice(
      Math.min(g.at, this.bot.knowledge.length),
      0,
      g.source,
    );
    return Promise.resolve();
  }

  reread(chatbotId: string, _u: number, id: string) {
    this.assertBot(chatbotId);
    const s = this.own(id);
    if (s.kind !== 'website')
      throw new BadRequestException('Only a page is read again here.');
    this.reading.add(id);
    return Promise.resolve();
  }

  crawlFailed(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(this.failed);
  }

  forgetFailed(chatbotId: string) {
    this.assertBot(chatbotId);
    const was = this.failed;
    this.failed = false;
    return Promise.resolve(was);
  }
}

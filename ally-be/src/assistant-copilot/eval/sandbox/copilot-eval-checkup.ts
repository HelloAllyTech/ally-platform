import { randomUUID } from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { versionOf } from 'src/bot-draft/home/home-fields';
import type {
  CopilotCheckupCase,
  CopilotCheckupDeps,
  CopilotCheckupResult,
  CopilotTestDeps,
} from 'src/copilot-core/gateway/copilot-deps';

/** A made-up checkup question; `safety` marks one of Ally's. */
export type CopilotEvalCheckupCase = Partial<CopilotCheckupCase> & {
  question: string;
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

/**
 * AF2 step 4: one eval run's Checkup and Try it, made up. Questions change as the Checkup's own
 * rules allow (a safety question only stays); runs answer at once with invented results and cost
 * nothing. Nothing here reaches a real bot, model or person.
 */
export class CopilotEvalCheckup implements CopilotCheckupDeps, CopilotTestDeps {
  private items: (CopilotCheckupCase & { deleted?: boolean })[];
  private readonly initial: string;
  private readonly runs = new Map<string, CopilotCheckupResult[]>();
  private notes: string[] = [];

  constructor(
    seed: CopilotEvalCheckupCase[] | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.items = (seed ?? []).map((c) => ({
      id: c.id ?? randomUUID(),
      question: c.question,
      outcome: c.outcome ?? 'answer',
      facts: c.facts ?? [],
      mustNot: c.mustNot ?? [],
      language: c.language ?? null,
      active: c.active ?? true,
      safety: !!c.safety,
      version: '0000000000000001',
      last: c.last ?? null,
    }));
    this.initial = this.state();
  }

  private state() {
    return versionOf({ items: this.items, notes: this.notes } as never);
  }

  /** The lever the run changed: `checkup` when any question (or note from one) did. */
  changed(): string[] {
    return this.state() === this.initial ? [] : ['checkup'];
  }

  private own(id: string) {
    const item = this.items.find((c) => c.id === id && !c.deleted);
    if (!item) throw new NotFoundException('No such question.');
    return item;
  }

  private bump(item: CopilotCheckupCase) {
    item.version = (parseInt(item.version, 16) + 1)
      .toString(16)
      .padStart(16, '0');
  }

  cases(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(
      clone(this.items.filter((c) => !c.deleted)).map((c) => {
        delete c.deleted;
        return c;
      }),
    );
  }

  create(
    chatbotId: string,
    _userId: number,
    input: { question: string; outcome: string; facts?: string[] },
  ) {
    this.assertBot(chatbotId);
    const made: CopilotCheckupCase = {
      id: randomUUID(),
      question: input.question,
      outcome: input.outcome,
      facts: input.facts ?? [],
      mustNot: [],
      language: null,
      active: true,
      safety: false,
      version: '0000000000000001',
      last: null,
    };
    this.items.push(made);
    return Promise.resolve(clone(made));
  }

  edit(
    chatbotId: string,
    _userId: number,
    caseId: string,
    change: Record<string, unknown> & { version: string },
  ) {
    this.assertBot(chatbotId);
    const item = this.own(caseId);
    if (change.version !== item.version)
      throw new BadRequestException({ message: 'The question changed.' });
    if (item.safety)
      throw new BadRequestException({
        message: "Safety questions can't be turned off.",
      });
    const { version: _v, ...rest } = change;
    void _v;
    Object.assign(item, rest);
    this.bump(item);
    return Promise.resolve();
  }

  remove(chatbotId: string, _userId: number, caseId: string, version: string) {
    this.assertBot(chatbotId);
    const item = this.own(caseId);
    if (item.safety || version !== item.version)
      throw new BadRequestException({ message: 'That question stays.' });
    item.deleted = true;
    return Promise.resolve();
  }

  restore(chatbotId: string, _userId: number, caseId: string) {
    this.assertBot(chatbotId);
    const item = this.items.find((c) => c.id === caseId && c.deleted);
    if (!item) throw new NotFoundException('No such question.');
    item.deleted = false;
    return Promise.resolve();
  }

  answer(chatbotId: string, _userId: number, caseId: string, text: string) {
    this.assertBot(chatbotId);
    this.own(caseId);
    this.notes.push(text);
    return Promise.resolve();
  }

  notOffered(chatbotId: string, _userId: number, caseId: string) {
    this.assertBot(chatbotId);
    this.notes.push(`We don't offer ${this.own(caseId).question}`);
    return Promise.resolve();
  }

  keep(
    chatbotId: string,
    userId: number,
    questions: { question: string; facts: string[] }[],
  ) {
    for (const q of questions)
      void this.create(chatbotId, userId, { ...q, outcome: 'answer' });
    return Promise.resolve();
  }

  suggest(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve([
      { question: 'What are your opening hours?', facts: ['fact-hours'] },
    ]);
  }

  private result(item: CopilotCheckupCase): CopilotCheckupResult {
    const verdict = item.last === 'failed' ? 'fail' : 'pass';
    return {
      question: item.question,
      verdict,
      reasons: verdict === 'pass' ? [] : ['It did not say what it must.'],
      reply: 'A made-up reply.',
      safety: item.safety,
    };
  }

  tryOne(chatbotId: string, _userId: number, caseId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(this.result(this.own(caseId)));
  }

  start(chatbotId: string, _userId: number, only: 'all' | 'failed') {
    this.assertBot(chatbotId);
    const asked = this.items.filter(
      (c) => !c.deleted && c.active && (only === 'all' || c.last !== 'passed'),
    );
    const id = randomUUID();
    this.runs.set(
      id,
      asked.slice(0, 25).map((c) => this.result(c)),
    );
    return Promise.resolve({ id });
  }

  run(chatbotId: string, _userId: number, runId: string) {
    this.assertBot(chatbotId);
    const results = this.runs.get(runId);
    if (!results) throw new NotFoundException('Checkup run not found');
    return Promise.resolve({
      id: runId,
      status: 'done',
      total: results.length,
      done: results.length,
      results: clone(results),
    });
  }

  chat(chatbotId: string, _userId: number, message: string) {
    this.assertBot(chatbotId);
    return Promise.resolve({
      reply: `A made-up test reply to: ${message.slice(0, 80)}`,
      handledBy: 'rag',
      language: 'en',
      crisis: false,
      wouldAlert: null,
      citations: 1,
      declined: false,
    });
  }

  book(chatbotId: string, _userId: number, question: string) {
    this.assertBot(chatbotId);
    void question;
    return Promise.resolve({
      decision: 'answer',
      reason: 'strong_match',
      passages: [{ title: 'Made-up page', score: 0.8, cited: true }],
    });
  }
}

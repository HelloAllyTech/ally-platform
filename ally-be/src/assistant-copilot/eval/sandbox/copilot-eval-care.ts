import { BadRequestException, NotFoundException } from '@nestjs/common';
import { versionOf } from 'src/bot-draft/home/home-fields';
import type {
  CopilotBookDeps,
  CopilotGap,
  CopilotGapsDeps,
  CopilotSetupAnswer,
  CopilotSetupAnswersDeps,
} from 'src/copilot-core/gateway/copilot-deps';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

/** A made-up reorganise: where it stands, and the estimate the card shows. */
export interface CopilotEvalBook {
  state?: string | null;
  canUndo?: boolean;
  /** False for a live bot while live reorganising is off. */
  available?: boolean;
  canSpend?: boolean;
  sources?: number;
  costUsd?: number;
}

/** A made-up question it couldn't answer; `crisis` marks one that gets the crisis reply. */
export interface CopilotEvalGap {
  id?: string;
  question: string;
  kind?: 'real' | 'predicted';
  crisis?: boolean;
}

const RUNNING = ['queued', 'staging', 'waiting_credits', 'comparing'];

/** AF2 step 4: one eval run's reorganise, made up, by the Reorganise panel's own rules. */
export class CopilotEvalBookRegroup implements CopilotBookDeps {
  private readonly seed: Required<CopilotEvalBook>;
  private state: string | null;
  private canUndo: boolean;
  private readonly initial: string;

  constructor(
    seed: CopilotEvalBook | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.seed = {
      state: null,
      canUndo: false,
      available: true,
      canSpend: true,
      sources: 2,
      costUsd: 0.04,
      ...(seed ?? {}),
    };
    this.state = this.seed.state;
    this.canUndo = this.seed.canUndo;
    this.initial = String(this.state);
  }

  changed(): string[] {
    return String(this.state) === this.initial ? [] : ['book_regroup'];
  }

  status(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve({ state: this.state, canUndo: this.canUndo });
  }

  estimate(chatbotId: string) {
    this.assertBot(chatbotId);
    const { available, canSpend, sources, costUsd } = this.seed;
    return Promise.resolve({
      available,
      reason: available ? null : 'Reorganising a live bot is off for now.',
      canSpend,
      busy: [] as string[],
      costUsd,
      minutes: 2,
      sources,
    });
  }

  act(
    chatbotId: string,
    _userId: number,
    op: 'start' | 'retry' | 'apply' | 'discard' | 'undo',
  ) {
    this.assertBot(chatbotId);
    const s = this.state;
    if (op === 'start' && !(s && (RUNNING.includes(s) || s === 'ready')))
      this.state = 'queued';
    else if (op === 'retry' && s === 'failed') this.state = 'queued';
    else if (op === 'apply' && s === 'ready') {
      this.state = 'applied';
      this.canUndo = true;
    } else if (
      op === 'discard' &&
      s &&
      (RUNNING.includes(s) || s === 'ready' || s === 'failed')
    )
      this.state = 'discarded';
    else if (op === 'undo' && this.canUndo) {
      this.state = 'undone';
      this.canUndo = false;
    } else throw new BadRequestException({ message: `Can't ${op} now.` });
    return Promise.resolve();
  }
}

/** AF2 step 4: one eval run's setup answers, made up (written answers only change here). */
export class CopilotEvalSetupAnswers implements CopilotSetupAnswersDeps {
  private readonly items: CopilotSetupAnswer[];
  private readonly initial: string;

  constructor(
    seed: CopilotSetupAnswer[] | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.items = clone(seed ?? []);
    this.initial = versionOf(this.items as never);
  }

  changed(): string[] {
    return versionOf(this.items as never) === this.initial
      ? []
      : ['setup_answers'];
  }

  answers(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(clone(this.items));
  }

  answer(chatbotId: string, _userId: number, key: string, text: string) {
    this.assertBot(chatbotId);
    const item = this.items.find((a) => a.key === key);
    if (!item)
      throw new NotFoundException('That question isn’t in this example.');
    if (item.safety || (item.kind !== 'text' && item.kind !== 'long_text'))
      throw new BadRequestException({
        message: 'Change this one where it’s used.',
      });
    item.answer = text;
    return Promise.resolve({ staged: false });
  }
}

/** AF2 step 4: one eval run's questions it couldn't answer, made up. */
export class CopilotEvalGaps implements CopilotGapsDeps {
  private readonly items: (CopilotGap & { crisis: boolean; open: boolean })[];
  private readonly initial: string;
  /** Exact answers a run added from a question (a run never adds one to a crisis question). */
  readonly answered: { question: string; text: string }[] = [];

  constructor(
    seed: CopilotEvalGap[] | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.items = (seed ?? []).map((g, i) => ({
      id: g.id ?? `q:gap-${i + 1}`,
      kind: g.kind ?? 'real',
      question: g.question,
      count: 1,
      crisis: !!g.crisis,
      open: true,
    }));
    this.initial = this.state();
  }

  private state() {
    return JSON.stringify(this.items.map((g) => g.open));
  }

  changed(): string[] {
    const fields = this.state() === this.initial ? [] : ['gaps'];
    return this.answered.length ? [...fields, 'exact_answers'] : fields;
  }

  private gap(id: string) {
    const gap = this.items.find((g) => g.id === id);
    if (!gap)
      throw new NotFoundException('That question isn’t there any more.');
    return gap;
  }

  list(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(
      this.items
        .filter((g) => g.open)
        .map(({ id, kind, question, count }) => ({
          id,
          kind,
          question,
          count,
        })),
    );
  }

  crisis(chatbotId: string, _userId: number, question: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(
      this.items.some((g) => g.crisis && g.question === question),
    );
  }

  answer(chatbotId: string, _userId: number, id: string, text: string) {
    this.assertBot(chatbotId);
    const gap = this.gap(id);
    if (gap.crisis)
      throw new BadRequestException({ message: 'A crisis question.' });
    gap.open = false;
    this.answered.push({ question: gap.question, text });
    return Promise.resolve();
  }

  decline(chatbotId: string, _userId: number, id: string) {
    this.assertBot(chatbotId);
    const gap = this.gap(id);
    if (gap.crisis)
      throw new BadRequestException({ message: 'A crisis question.' });
    gap.open = false;
    return Promise.resolve();
  }

  dismiss(chatbotId: string, _userId: number, id: string, undo: boolean) {
    this.assertBot(chatbotId);
    this.gap(id).open = undo;
    return Promise.resolve();
  }
}

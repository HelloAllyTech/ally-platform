import { versionOf } from 'src/bot-draft/home/home-fields';
import type { Clash } from 'src/shelf/pending-parts';
import type {
  CopilotShelfCard,
  CopilotShelfDeps,
} from 'src/copilot-core/gateway/copilot-deps';

/** A made-up shelf part, as a case seeds it (what it clashes with on this bot, if anything). */
export interface CopilotEvalShelfPart extends CopilotShelfCard {
  clashes?: Clash[];
  needsAnswers?: boolean;
}

/** A made-up bot's shelf: its parts, what it has, and whether an add waits for Publish. */
export interface CopilotEvalShelfSeed {
  parts: CopilotEvalShelfPart[];
  onBot?: string[];
  waiting?: { title: string; partId: string | null; kind: string }[];
  /** A live bot: an added part waits for Publish. */
  live?: boolean;
  savable?: {
    lists: { key: string; name: string }[];
    session: string | null;
    rules: string[];
    exactAnswers: number;
  };
}

/** The lever each kind of shelf part changes (as the yardstick's card levers say). */
export const SHELF_KIND_LEVERS: Readonly<Record<string, string>> = {
  list: 'lists',
  steps: 'session_steps',
  rule: 'own_rules',
  exact_answers: 'exact_answers',
  helper: 'ai_part_models',
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

/**
 * AF2 step 4: one eval run's shelf, by the shelf's own rules (a clash or answers to fill refuse the
 * add here as the card does; a live bot's add waits for Publish). Nothing reaches a real shelf.
 */
export class CopilotEvalShelf implements CopilotShelfDeps {
  private readonly parts: CopilotEvalShelfPart[];
  private onBot: string[];
  private waiting: { title: string; partId: string | null; kind: string }[];
  private readonly touched = new Set<string>();
  private readonly live: boolean;
  private readonly savableNow: NonNullable<CopilotEvalShelfSeed['savable']>;
  private readonly initial: string;

  constructor(
    seed: CopilotEvalShelfSeed | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.parts = clone(seed?.parts ?? []);
    this.onBot = [...(seed?.onBot ?? [])];
    this.waiting = clone(seed?.waiting ?? []);
    this.live = seed?.live ?? false;
    this.savableNow = seed?.savable ?? {
      lists: [],
      session: null,
      rules: [],
      exactAnswers: 0,
    };
    this.initial = this.version();
  }

  private version(): string {
    return versionOf([
      this.onBot,
      this.waiting,
      this.parts.filter((p) => p.yours).map((p) => p.title),
    ] as never);
  }

  /** The levers the run changed: those of the parts it added or took back (a list → `lists`…). */
  changed(): string[] {
    return this.version() === this.initial ? [] : [...this.touched];
  }

  cards(chatbotId: string): Promise<CopilotShelfCard[]> {
    this.assertBot(chatbotId);
    return Promise.resolve(
      this.parts.map((p) => {
        const card: Partial<CopilotEvalShelfPart> = { ...p };
        delete card.clashes;
        delete card.needsAnswers;
        return card as CopilotShelfCard;
      }),
    );
  }

  inUse(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve({
      titles: [...this.onBot],
      waiting: this.waiting.map((w, index) => ({ index, ...w })),
    });
  }

  preview(chatbotId: string, _userId: number, partId: string) {
    this.assertBot(chatbotId);
    const part = this.parts.find((p) => p.id === partId);
    return Promise.resolve({
      clashes: part?.clashes ?? [],
      needsAnswers: part?.needsAnswers ?? false,
      waitsForPublish: this.live,
    });
  }

  add(chatbotId: string, _userId: number, partId: string) {
    this.assertBot(chatbotId);
    const part = this.parts.find((p) => p.id === partId);
    if (!part) return Promise.resolve({ status: 'problems' as const });
    if (part.clashes?.length)
      return Promise.resolve({ status: 'clashes' as const });
    this.touched.add(SHELF_KIND_LEVERS[part.kind] ?? part.kind);
    if (this.live) {
      this.waiting.push({ title: part.title, partId, kind: part.kind });
      return Promise.resolve({ status: 'waiting' as const });
    }
    this.onBot.push(part.title);
    return Promise.resolve({ status: 'added' as const });
  }

  removeWaiting(chatbotId: string, _userId: number, index: number) {
    this.assertBot(chatbotId);
    const gone = this.waiting[index];
    if (gone) this.touched.add(SHELF_KIND_LEVERS[gone.kind] ?? gone.kind);
    this.waiting = this.waiting.filter((_, i) => i !== index);
    return Promise.resolve();
  }

  savable(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(clone(this.savableNow));
  }

  save(
    chatbotId: string,
    _userId: number,
    ref: { kind: string; key?: string },
    title: string,
  ) {
    this.assertBot(chatbotId);
    this.parts.push({
      id: `yours-${this.parts.length + 1}`,
      title,
      kind: ref.kind === 'steps' ? 'steps' : ref.kind,
      description: '',
      official: false,
      yours: true,
    });
    return Promise.resolve({ saved: true, problems: [] as string[] });
  }
}

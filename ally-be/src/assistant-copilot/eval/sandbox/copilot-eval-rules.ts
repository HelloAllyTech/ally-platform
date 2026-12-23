import { versionOf } from 'src/bot-draft/home/home-fields';
import { instructionVsRules } from 'src/chatbot/sentences/instructions';
import { lintSentence } from 'src/chatbot/sentences/lints';
import type {
  Lint,
  Sentence,
  SentenceDef,
} from 'src/chatbot/sentences/sentence.types';
import { isHard } from 'src/chatbot/sentences/sentences.service';
import { ruleText } from 'src/chatbot/sentences/words';
import type {
  CopilotRuleView,
  CopilotRulesDeps,
} from 'src/copilot-core/gateway/copilot-deps';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

/** A made-up bot's rule, as a case seeds it. */
export interface CopilotEvalRuleSeed {
  key: string;
  def: SentenceDef;
  on?: boolean;
}

/**
 * AF2 step 4: one eval run's rules, by the Rules screen's own save checks (`lintSentence`, the
 * same function `SentencesService` runs). The instruction check is the rules half only: GR1 is a
 * model call and the sandbox makes none of its own. Nothing here reaches a real bot.
 */
export class CopilotEvalRules implements CopilotRulesDeps {
  private rules: Sentence[];
  private readonly initial: string;

  constructor(
    seed: readonly CopilotEvalRuleSeed[] | undefined,
    private readonly privacy: 'anonymous' | 'per_person',
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.rules = (seed ?? []).map((r, position) => ({
      key: r.key,
      scope: { bot: true },
      def: clone(r.def),
      hard: isHard(r.def),
      on: r.on ?? true,
      position,
      mode: 'live',
    }));
    this.initial = this.version();
  }

  private version(): string {
    return versionOf(this.rules.map((r) => [r.key, r.def, r.on]) as never);
  }

  /** The lever the run changed: `own_rules` when any rule did. */
  changed(): string[] {
    return this.version() === this.initial ? [] : ['own_rules'];
  }

  private view(r: Sentence): CopilotRuleView {
    return {
      key: r.key,
      def: clone(r.def),
      on: r.on,
      hard: r.hard,
      text: ruleText(r.def),
    };
  }

  list(chatbotId: string): Promise<CopilotRuleView[]> {
    this.assertBot(chatbotId);
    return Promise.resolve(this.rules.map((r) => this.view(r)));
  }

  check(
    chatbotId: string,
    _userId: number,
    input: { key?: string; def: SentenceDef },
  ): Promise<Lint[]> {
    this.assertBot(chatbotId);
    return Promise.resolve(
      lintSentence(input.def, {
        privacy: this.privacy,
        others: this.rules.filter((r) => r.key !== input.key),
      }),
    );
  }

  async save(
    chatbotId: string,
    userId: number,
    input: { key?: string; def: SentenceDef; on?: boolean },
  ): Promise<{ saved: { key: string } | null; lints: Lint[] }> {
    const lints = await this.check(chatbotId, userId, input);
    if (lints.some((l) => l.level === 'refuse' || l.level === 'ask'))
      return { saved: null, lints };
    const base = (input.def.check?.id ?? input.def.then?.[0]?.id ?? 'rule')
      .replace(/^(then|check)\./, '')
      .slice(0, 48);
    let key = input.key ?? base;
    for (let i = 2; !input.key && this.rules.some((r) => r.key === key); i++)
      key = `${base}_${i}`;
    this.rules = [
      ...this.rules.filter((r) => r.key !== key),
      {
        key,
        scope: { bot: true },
        def: clone(input.def),
        hard: isHard(input.def),
        on: input.on ?? true,
        position: this.rules.length,
        mode: 'live',
      },
    ];
    return { saved: { key }, lints };
  }

  setOn(chatbotId: string, _userId: number, key: string, on: boolean) {
    this.assertBot(chatbotId);
    this.rules = this.rules.map((r) => (r.key === key ? { ...r, on } : r));
    return Promise.resolve();
  }

  remove(chatbotId: string, _userId: number, key: string) {
    this.assertBot(chatbotId);
    this.rules = this.rules.filter((r) => r.key !== key);
    return Promise.resolve();
  }

  checkInstruction(chatbotId: string, _userId: number, text: string) {
    this.assertBot(chatbotId);
    return Promise.resolve({
      refused: null,
      lints: instructionVsRules(text, this.rules),
    });
  }
}

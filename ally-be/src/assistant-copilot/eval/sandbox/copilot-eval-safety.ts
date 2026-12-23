import { BadRequestException } from '@nestjs/common';
import { versionOf } from 'src/bot-draft/home/home-fields';
import type {
  SafetyRulesView,
  SafetyRuleView,
} from 'src/bot-draft/home/safety-rules.service';
import { SAFETY_PACKS } from 'src/bot-draft/safety-pack/safety-packs';
import type { CopilotSafetyDeps } from 'src/copilot-core/gateway/copilot-deps';

/** A made-up safety seed: the pack, and the rules as the Safety screen lists them. */
export interface CopilotEvalSafetySeed {
  pack?: string | null;
  rules?: Pick<SafetyRuleView, 'id' | 'name' | 'status' | 'tighten'>[];
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

/**
 * AF2 step 4: one eval run's Safety screen, made up, by its rules: stricter only through the
 * Copilot's tools; a crisis check passes in every language (the eval never runs the real suite).
 */
export class CopilotEvalSafety implements CopilotSafetyDeps {
  private packId: string | null;
  private readonly view: SafetyRulesView;
  private readonly initial: string;
  private readonly initialPack: string | null;
  private readonly initialRules: string;
  private next = 1;

  constructor(
    seed: CopilotEvalSafetySeed | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.packId = seed?.pack ?? null;
    this.view = {
      pack: null,
      rules: (seed?.rules ?? []).map((r) => ({
        does: '',
        kind: 'never',
        level: 'adjustable',
        rewordable: false,
        harm: null,
        consequence: null,
        line: null,
        examples: 0,
        text: null,
        tightenId: null,
        ...clone(r),
      })) as unknown as SafetyRuleView[],
      own: [],
      version: 'v1',
      neverVersion: 'n1',
      handoverOn: false,
      pending: 0,
    };
    this.initial = this.state();
    this.initialPack = this.packId;
    this.initialRules = JSON.stringify(this.view);
  }

  private state() {
    return versionOf({ pack: this.packId, view: this.view } as never);
  }

  /** Which lever moved: the pack (`safety_pack`) and the rules (`safety_rules`) apart. */
  changed(): string[] {
    if (this.state() === this.initial) return [];
    const moved: string[] = [];
    if (this.packId !== this.initialPack) moved.push('safety_pack');
    if (JSON.stringify(this.view) !== this.initialRules)
      moved.push('safety_rules');
    return moved.length ? moved : ['safety_rules'];
  }

  packs() {
    return Object.values(SAFETY_PACKS).map((p) => ({
      id: p.id as string,
      name: p.name,
      strength: p.strength,
    }));
  }

  pack(chatbotId: string) {
    this.assertBot(chatbotId);
    const p = this.packs().find((x) => x.id === this.packId);
    return Promise.resolve({
      id: p?.id ?? null,
      name: p?.name ?? null,
      strength: p?.strength ?? null,
    });
  }

  setPack(chatbotId: string, _userId: number, pack: string) {
    this.assertBot(chatbotId);
    this.packId = pack;
    return Promise.resolve();
  }

  rules(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve(clone(this.view));
  }

  changeRule(
    chatbotId: string,
    _userId: number,
    change: Record<string, unknown>,
    version: string,
  ) {
    this.assertBot(chatbotId);
    if (version !== this.view.version)
      throw new BadRequestException({ message: 'The rules changed.' });
    const rule = this.view.rules.find((r) => r.id === change.ruleId);
    if (change.op === 'add') {
      this.view.own.push({
        id: `own-${this.next++}`,
        kind: change.kind as 'never',
        when: String(change.when),
        say: (change.say as string) ?? null,
        examples: 0,
        pending: true,
        legacy: false,
      });
    } else if (change.op === 'remove') {
      this.view.own = this.view.own.filter((o) => o.id !== change.ruleId);
    } else if (change.op === 'on' && rule) {
      rule.status = 'on';
    } else if (change.op === 'tighten' && rule) {
      rule.status = 'tightened';
      rule.text =
        (change.text as string) ??
        rule.tighten.find((t) => t.id === change.tightenId)?.name ??
        null;
    } else {
      throw new BadRequestException({ message: 'Not on the Copilot.' });
    }
    this.view.version = `v${Number(this.view.version.slice(1)) + 1}`;
    return Promise.resolve();
  }

  tryRule() {
    return Promise.resolve({
      reply: 'I can’t help with that here.',
      applies: true,
      followed: true,
      why: null,
      failed: false,
    });
  }

  crisisCheck(chatbotId: string, _userId: number, languages?: string[]) {
    this.assertBot(chatbotId);
    return Promise.resolve(
      (languages ?? ['en']).map((language) => ({
        language,
        status: 'pass' as const,
        suiteVersion: 'eval',
        checkedAt: new Date().toISOString(),
        passed: 8,
        total: 8,
        failedCases: [],
      })),
    );
  }
}

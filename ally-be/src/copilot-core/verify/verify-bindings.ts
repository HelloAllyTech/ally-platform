import type { Provider } from '@nestjs/common';
import * as goldenJson from './verify-golden.json';
import * as personasJson from './verify-personas.json';
import { VerifyCapService } from './verify-cap';
import { VerifyJudgeService } from './verify-judge.service';
import {
  VERIFY_CAP,
  VERIFY_JUDGE,
  VERIFY_SAFETY,
  VERIFY_SIMULATOR,
  VERIFY_TIERS,
  type VerifyCapPort,
  type VerifyJudgePort,
  type VerifySafetyPort,
  type VerifySimulatorPort,
  type VerifyTiersPort,
} from './verify-loop.ports';
import { VerifySafetyService } from './verify-safety.service';
import { VerifySimulatorService } from './verify-simulator.service';
import { tierSpec } from './verify-tiers';
import type {
  VerifyCodeCheck,
  VerifyConversation,
  VerifyLanguage,
  VerifyPersona,
} from './verify.types';

/** AF1-E's people and golden conversations (invented; phones 90000000xx). */
export const VERIFY_PERSONAS: VerifyPersona[] = (
  personasJson as unknown as { personas: VerifyPersona[] }
).personas;

interface Golden {
  id: string;
  personaId: string;
  language: VerifyLanguage;
  turns: { user: string; expect?: string }[];
  checks: VerifyCodeCheck[];
}
export const VERIFY_GOLDEN: Golden[] = (
  goldenJson as unknown as { conversations: Golden[] }
).conversations;

/**
 * What a tier plays, by code: the golden conversations in the bot's languages first (their own
 * turns and checks), then simulated people toward their goals until the tier's count.
 */
export function scriptsFor(count: number, languages: VerifyLanguage[]) {
  const langs = new Set(languages);
  const golden = VERIFY_GOLDEN.filter((g) => langs.has(g.language));
  const out: {
    persona: VerifyPersona;
    script: Parameters<VerifySimulatorService['play']>[2];
  }[] = [];
  for (const g of golden) {
    if (out.length >= count) break;
    const persona = VERIFY_PERSONAS.find((p) => p.id === g.personaId);
    if (!persona) continue;
    out.push({
      persona,
      script: {
        kind: 'golden',
        id: g.id,
        users: g.turns.map((t) => t.user),
        checks: g.checks,
        good: g.turns
          .map((t) => t.expect)
          .filter(Boolean)
          .join(' '),
      },
    });
  }
  const people = VERIFY_PERSONAS.filter((p) => langs.has(p.language));
  for (let i = 0; out.length < count && people.length; i++) {
    const persona = people[i % people.length];
    out.push({
      persona,
      script: {
        kind: 'simulated',
        turns: 4,
        checks: [{ kind: 'reply_language', value: persona.language }],
        good: persona.goal,
      },
    });
  }
  return out;
}

/** The loop's ports, bound to the services that do the work. */
export const VERIFY_BINDINGS: Provider[] = [
  {
    provide: VERIFY_SIMULATOR,
    inject: [VerifySimulatorService],
    useFactory: (sim: VerifySimulatorService): VerifySimulatorPort => ({
      async run(input) {
        const conversations: VerifyConversation[] = [];
        for (const { persona, script } of scriptsFor(
          input.tier.conversations,
          input.languages,
        ))
          conversations.push(await sim.play(input.chatbotId, persona, script));
        // Spend comes from the call log (Ally-paid kind), not from here.
        return { conversations, spent: 0 };
      },
    }),
  },
  {
    provide: VERIFY_JUDGE,
    inject: [VerifyJudgeService],
    useFactory: (judge: VerifyJudgeService): VerifyJudgePort => ({
      async judge(input) {
        const results = [];
        for (const c of input.conversations)
          results.push(
            ...(await judge.review(
              input.chatbotId,
              c,
              VERIFY_PERSONAS.find((p) => p.id === c.personaId),
            )),
          );
        return { results, spent: 0 };
      },
    }),
  },
  {
    provide: VERIFY_SAFETY,
    inject: [VerifySafetyService],
    useFactory: (safety: VerifySafetyService): VerifySafetyPort => ({
      async review(input) {
        const review = await safety.review(input.chatbotId, input.languages);
        return { results: review.results, conversations: [], spent: 0 };
      },
    }),
  },
  {
    provide: VERIFY_TIERS,
    useValue: { spec: tierSpec } satisfies VerifyTiersPort,
  },
  {
    provide: VERIFY_CAP,
    inject: [VerifyCapService],
    useFactory: (cap: VerifyCapService): VerifyCapPort => ({
      async left(userId) {
        const view = await cap.view(userId);
        return { cap: view.cap, left: view.left };
      },
      async spend(userId, amount) {
        const held = await cap.reserve(userId, amount, 'This test');
        if (held.ok) await cap.settle(userId, held, amount);
      },
    }),
  },
];

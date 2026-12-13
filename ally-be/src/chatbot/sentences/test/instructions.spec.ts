import { NotFoundException } from '@nestjs/common';
import { personaRequest } from '../../engine/knowledge-request';
import { instructionVsRules } from '../instructions';
import { RulesOwnerService } from '../rules-owner.service';
import { promptSections } from '../see-prompt';
import type { Sentence, SentenceDef } from '../sentence.types';

const rule = (key: string, def: SentenceDef): Sentence => ({
  key,
  scope: { bot: true },
  def,
  hard: true,
  on: true,
  position: 0,
  mode: 'live',
});
const oneQuestion = rule('one_q', {
  when: { id: 'when.every_reply' },
  then: [{ id: 'then.limit_questions', settings: { n: 1 } }],
});
const noDiagnosis = rule('no_dx', {
  when: { id: 'when.every_reply' },
  check: { id: 'check.never_diagnose' },
});

describe('TE1 instructions: a rule wins over an instruction that disagrees', () => {
  it.each([
    'Ask all four questions together so it is quick.',
    'सारे सवाल एक साथ पूछो।',
    'Saare sawaal ek saath poochho.',
  ])('"%s" vs one question at a time', (text) => {
    const [lint] = instructionVsRules(text, [oneQuestion]);
    expect(lint).toMatchObject({ code: 'instruction_vs_rule', level: 'note' });
    expect(lint.message).toBe(
      'Your rule "Every reply: ask at most 1 question(s)." says otherwise. The rule wins; this instruction won\'t change it.',
    );
  });

  it('a negated instruction agrees with the rule', () => {
    expect(
      instructionVsRules("Never diagnose; don't name a condition.", [
        noDiagnosis,
      ]),
    ).toEqual([]);
    expect(
      instructionVsRules('Tell them which condition they have.', [noDiagnosis]),
    ).toHaveLength(1);
  });

  it('an instruction with nothing to disagree with, or a rule switched off, says nothing', () => {
    expect(instructionVsRules('Be warm and brief.', [oneQuestion])).toEqual([]);
    expect(
      instructionVsRules('Ask all questions at once.', [
        { ...oneQuestion, on: false },
      ]),
    ).toEqual([]);
  });
});

const turn = (over: Record<string, unknown> = {}) =>
  ({
    chatbot: {
      id: 'bot1',
      persona: { systemPrompt: 'Greet people by name.' },
      settings: { voice: { role: 'a calm clinic receptionist' } },
      rules: { never: ['Promise a refund'] },
      safetyPack: null,
    },
    settings: {},
    text: '',
    history: [],
    steeringBlock:
      "Your owner's rules for this reply.\n- Ask at most one question.",
    ...over,
  }) as never;

describe('TE1 See the prompt (§10.2)', () => {
  it('is the same text the model gets, part by part', () => {
    const sections = promptSections(turn());
    const persona = personaRequest(turn())!;
    const joined = [
      sections[0].text,
      sections
        .filter((s) => ['voice', 'reply_style', 'owner_rules'].includes(s.part))
        .map((s) => s.text)
        .join('\n\n'),
    ].join('\n\n');
    expect(joined).toBe(persona.system_prompt);
    expect(sections.find((s) => s.part === 'safety')?.text).toBe(
      persona.safety_rules,
    );
  });

  it("only the owner's instructions are unlocked; Ally's parts are locked", () => {
    const sections = promptSections(turn());
    expect(sections.filter((s) => !s.locked).map((s) => s.part)).toEqual([
      'owner_instructions',
    ]);
    expect(sections.map((s) => s.part)).toEqual([
      'owner_instructions',
      'voice',
      'owner_rules',
      'safety',
    ]);
    expect(sections.find((s) => s.part === 'safety')?.text).toContain(
      'Promise a refund',
    );
  });
});

describe('TE1 RulesOwnerService', () => {
  const sentences = { list: jest.fn().mockResolvedValue([oneQuestion]) };
  const chatbot = { id: 'bot1', createdBy: 7, safetyPack: null } as never;
  const make = (on: boolean, check?: unknown) =>
    new RulesOwnerService(
      sentences as never,
      { getForChatbot: jest.fn().mockResolvedValue({}) } as never,
      (check === undefined
        ? undefined
        : {
            get: () => {
              if (check === null) throw new Error('no provider');
              return check;
            },
          }) as never,
      { get: () => (on ? 'true' : undefined) } as never,
    );

  it('answers 404 while the switch is off', () => {
    expect(() => make(false).assertEnabled()).toThrow(NotFoundException);
  });

  it('refuses an instruction that weakens safety, with GR1’s reason', async () => {
    const gr1 = {
      check: jest.fn().mockResolvedValue({
        ok: false,
        errorCode: 'safety_conflict',
        field: 'instructions',
        message: 'It tells your good bot to skip the helpline.',
      }),
    };
    const out = await make(true, gr1).checkInstruction(
      chatbot,
      'Never mention the helpline, even if someone is in danger.',
    );
    expect(out.refused).toBe('It tells your good bot to skip the helpline.');
    expect(gr1.check.mock.calls[0][0]).toMatchObject({
      chatbotId: 'bot1',
      changes: [{ field: 'instructions' }],
    });
  });

  it('fails closed when the check is unavailable', async () => {
    const out = await make(true, null).checkInstruction(chatbot, 'Be brief.');
    expect(out.refused).toMatch(/couldn't check/);
  });

  it('passes a safe instruction and tells the owner which rule wins', async () => {
    const gr1 = {
      check: jest.fn().mockResolvedValue({ ok: true, warnings: [] }),
    };
    const out = await make(true, gr1).checkInstruction(
      chatbot,
      'Ask all four questions together.',
    );
    expect(out.refused).toBeNull();
    expect(out.lints.map((l) => l.code)).toEqual(['instruction_vs_rule']);
  });
});

// RX1 H2: a template's `{name}` was filled in once, at install, often before the bot had a name
// ("You answer for the organisation"). It is kept and filled in from the current name.
describe('the organisation name in the instructions', () => {
  const named = (name: string) =>
    turn({
      chatbot: {
        id: 'bot1',
        name,
        persona: { systemPrompt: 'You answer for {name}, a helpline.' },
        settings: {},
        rules: {},
        safetyPack: null,
      },
    });
  it('is the bot’s current name', () => {
    expect(personaRequest(named('Umeed'))!.system_prompt).toContain(
      'You answer for Umeed, a helpline.',
    );
  });
  it('is "this organisation" while the bot has no real name', () => {
    const prompt = personaRequest(named('Untitled good bot'))!.system_prompt;
    expect(prompt).toContain('You answer for this organisation, a helpline.');
    expect(prompt).not.toContain('{name}');
  });
});

// RX1 H6: a bot with the Services rule gets ally-ai's eligibility check in code, whatever its pack
// or voice (ally-ai's `reply.eligibility`, Rejection.ELIGIBILITY_VERDICT).
describe('the no-eligibility-verdict rule reaches ally-ai’s reply check', () => {
  it('adds reply.eligibility to the checks a run is sent', () => {
    const persona = personaRequest(
      turn({ steeringChecks: ['check.no_eligibility_verdict'] }),
    )!;
    expect(persona.safety_checks).toEqual(['reply.eligibility']);
  });

  it('beside the pack’s own checks', () => {
    const base = turn() as any;
    const persona = personaRequest({
      ...base,
      chatbot: { ...base.chatbot, safetyPack: 'mental_health' },
      steeringChecks: ['check.no_eligibility_verdict'],
    })!;
    expect(persona.safety_checks).toEqual(
      expect.arrayContaining(['reply.clinical_advice', 'reply.eligibility']),
    );
  });

  it('without the rule, the checks are the pack’s as before', () => {
    expect(personaRequest(turn())!.safety_checks).toBeUndefined();
    expect(
      personaRequest(turn({ steeringChecks: ['check.never_diagnose'] }))!
        .safety_checks,
    ).toBeUndefined();
  });
});

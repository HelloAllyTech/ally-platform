import { BadRequestException } from '@nestjs/common';
import { mergeFor } from '../../../assistant-copilot/config/lever-merges';
import { LEVER_CATALOGUE } from '../../../assistant-copilot/levers/lever-catalogue';
import { isLever } from '../../../assistant-copilot/levers/lever.types';
import * as registry from '../../../assistant-copilot/service/config-registry.service';
import { PurposeId } from '../../../bot-draft/enum/bot-draft.enum';
import {
  NOT_FROM_A_BOT,
  TEMPLATE_LEVERS,
  alreadySet,
  liveWriteProblem,
  templateLeverIssues,
  templateLeverPlan,
  templateLeversFromBot,
  untouched,
  withName,
} from '../template-levers';
import { validateTemplate } from '../template-validation';
import { TEMPLATES, type UseCaseTemplate } from '../templates';

const HEALTH =
  'This is an automated bot. It is not a crisis service or medical advice: in an emergency, contact your local emergency number.';

const clone = <T>(v: T): T => structuredClone(v);
const helpline = () => clone(TEMPLATES.find((t) => t.id === 'helpline')!);
const errors = (t: unknown) =>
  templateLeverIssues(t as Record<string, unknown>).filter(
    (i) => i.severity === 'error',
  );
const warnings = (t: unknown) =>
  templateLeverIssues(t as Record<string, unknown>).filter(
    (i) => i.severity === 'warning',
  );

describe('template lever presets', () => {
  it('every lever a template may preset is in the catalogue and not retired', () => {
    for (const key of TEMPLATE_LEVERS) {
      const entry = LEVER_CATALOGUE.find((e) => e.key === key);
      expect(entry).toBeDefined();
      expect(isLever(entry!)).toBe(true);
    }
  });

  it('never lets a template preset what is one organisation’s own', () => {
    for (const key of [
      'name',
      'helplines',
      'people',
      'whatsapp',
      'budget',
      'ai_model',
      'time_zone',
      'risk_alerts',
      'crisis_reply',
      'care_team_procedure',
      'instructions',
      'lists',
      'safety_pack',
      'checkups',
      'session_steps',
    ]) {
      expect(TEMPLATE_LEVERS).not.toContain(key);
    }
  });

  it('a template without presets has no issues', () => {
    expect(templateLeverIssues(helpline() as never)).toEqual([]);
  });

  it('accepts presets in each lever’s own shape', () => {
    const t = {
      ...helpline(),
      levers: {
        greeting: 'Hello. I answer questions about {name}.',
        how_it_sounds: 'warm',
        suggested_questions: ['What are your hours?'],
        answer_mode: 'documents_only',
        when_it_doesnt_know: { does: 'say_unknown', says: 'I don’t know.' },
        what_it_keeps: { remembersPeople: false, keepChatsDays: 30 },
        who_can_chat: { whatsapp: 'anyone', chatPage: 'public' },
        start_notice: `${HEALTH} People at the organisation may read this chat.`,
      },
    };
    expect(errors(t)).toEqual([]);
  });

  it('refuses an unknown, retired or organisation-only lever', () => {
    const t = {
      ...helpline(),
      levers: { colour: 'blue', retention: 30, helplines: ['112'] },
    };
    const paths = errors(t).map((i) => [i.path, i.message]);
    expect(paths).toEqual([
      ['levers.colour', expect.stringContaining('no lever')],
      ['levers.retention', expect.stringContaining('now part of')],
      ['levers.helplines', expect.stringContaining('can’t preset')],
    ]);
  });

  it('refuses a value of the wrong shape, naming the part', () => {
    const t = {
      ...helpline(),
      levers: {
        how_it_sounds: 'grumpy',
        suggested_questions: ['x'.repeat(121)],
        what_it_keeps: { remembersPeople: 'yes', keepChatsDays: 2 },
        who_can_chat: { everyone: true },
      },
    };
    const messages = errors(t).map((i) => i.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringContaining('is one of: warm'),
        expect.stringContaining('at most 120 characters'),
        expect.stringContaining('remembersPeople is true or false'),
        expect.stringContaining('keepChatsDays is a number from 7'),
        expect.stringContaining('no part “everyone”'),
      ]),
    );
  });

  it('keeps a planned lever as a warning, and allows a template floor only where the catalogue has one', () => {
    const t = {
      ...helpline(),
      levers: {
        age_check: { on: true, minimumAge: 18, floor: true },
        reply_style: { length: 'short', floor: true },
        reminders: [],
      },
    };
    // Reply style (#566) and the age check (phase 5) are live; reminders are still planned. The age
    // check's catalogue entry has a template floor, so its floor mark is allowed.
    expect(warnings(t).map((i) => i.path)).toEqual(['levers.reminders']);
    expect(errors(t)).toEqual([
      expect.objectContaining({
        path: 'levers.reply_style',
        message: expect.stringContaining('can’t make reply style a floor'),
      }),
    ]);
  });

  it('refuses a start notice the pack or the platform would refuse at install', () => {
    const missingPack = {
      ...helpline(),
      levers: { start_notice: 'An AI bot answers. People may read this.' },
    };
    expect(errors(missingPack)[0].message).toContain(HEALTH);
    const noMeaning = {
      ...helpline(),
      pack: null,
      levers: { start_notice: 'Welcome to our service.' },
    };
    expect(errors(noMeaning)[0].message).toContain('an AI answers');
  });

  it('refuses a success measure the template can’t give', () => {
    const t = {
      ...helpline(),
      lists: [],
      levers: { success_measure: 'booked' },
    };
    expect(errors(t)[0].message).toContain('Booked needs');
    const notSession = {
      ...helpline(),
      purpose: PurposeId.ANSWER,
      levers: { success_measure: 'session_finished' },
    };
    expect(errors(notSession)[0].message).toContain('guided-session');
  });

  it('refuses an 18+ age check on an audience that includes minors', () => {
    const t = {
      ...helpline(),
      levers: {
        audience_age: 'includes_minors',
        age_check: { on: true, minimumAge: 18 },
      },
    };
    expect(errors(t).map((i) => i.path)).toEqual(['levers.age_check']);
  });

  // Good Bots phase 5 (peer decision): on a bot whose people include under-18s, only its owner
  // turns an age check on, so a template that serves them leaves it off at any age.
  it('leaves the age check off on a template that serves under-18s, and agrees with adults only', () => {
    const t = (audience_age: string, age_check: unknown) => ({
      ...helpline(),
      levers: { audience_age, age_check },
    });
    expect(
      errors(t('includes_minors', { on: true, minimumAge: 13 }))[0].message,
    ).toContain('leaves the age check off');
    expect(errors(t('includes_minors', { on: false }))).toEqual([]);
    expect(
      errors(t('adults', { on: true, minimumAge: 16 }))[0].message,
    ).toContain('18 or more');
    expect(errors(t('adults', { on: true, minimumAge: 18 }))).toEqual([]);
    expect(errors(t('unstated', { on: true, minimumAge: 16 }))).toEqual([]);
    expect(errors(t('unstated', { on: true }))[0].message).toContain(
      'say the minimum age',
    );
  });

  it('refuses a live preset the registry’s own write would refuse, even when its shape passes', () => {
    const t = { ...helpline(), levers: { how_it_sounds: 'warm' } };
    expect(errors(t)).toEqual([]);
    const refuse = jest.spyOn(registry, 'parseValue').mockImplementation(() => {
      throw new BadRequestException({
        errorCode: 'invalid_value',
        message: 'Not a tone this good bot can take.',
      });
    });
    try {
      const found = errors(t);
      expect(found.map((i) => i.path)).toEqual(['levers.how_it_sounds']);
      expect(found[0].message).toBe(
        'How it sounds would be refused when a good bot is made: Not a tone this good bot can take.',
      );
    } finally {
      refuse.mockRestore();
    }
  });

  it('checks a merged lever through its merge, with {name} filled and the floor mark dropped', () => {
    // A list of check-ins is not what the follow-ups write takes; the record is.
    expect(
      liveWriteProblem({
        field: 'followUps',
        value: [{ afterHours: 20, wording: 'Hello.' }],
      }),
    ).toMatch(/Follow-ups need/);
    expect(
      liveWriteProblem({
        field: 'followUps',
        value: {
          checkIns: [
            {
              id: 'next_day',
              after: 'session',
              delayHours: 20,
              text: { en: 'Hello from Sahara Trust.' },
            },
          ],
          quietStart: '21:00',
          quietEnd: '08:00',
        },
      }),
    ).toBeNull();
    expect(
      errors({
        ...helpline(),
        levers: {
          audience_age: 'adults',
          age_check: { on: true, minimumAge: 18, floor: true },
          greeting: 'Hello from {name}.',
        },
      }),
    ).toEqual([]);
  });

  it('says a refusal once: a rule that already refused a preset isn’t repeated by the write', () => {
    const found = errors({
      ...helpline(),
      levers: { audience_age: 'unstated', age_check: { on: true } },
    });
    expect(found.map((i) => i.path)).toEqual(['levers.age_check']);
  });

  it('validateTemplate reports lever issues under their lever', () => {
    const t = { ...helpline(), levers: { how_it_sounds: 'grumpy' } };
    expect(
      validateTemplate(t).find((i) => i.path === 'levers.how_it_sounds'),
    ).toEqual(expect.objectContaining({ severity: 'error' }));
  });

  it('lets a template leave Run mode at normal and nothing else', () => {
    const t = (run_mode: string) => ({ ...helpline(), levers: { run_mode } });
    expect(errors(t('normal'))).toEqual([]);
    for (const mode of ['scripted_only', 'safety_only']) {
      expect(errors(t(mode))).toEqual([
        expect.objectContaining({ path: 'levers.run_mode' }),
      ]);
    }
  });

  describe('the install plan', () => {
    const t = {
      ...helpline(),
      levers: {
        greeting: 'Hello from {name}.',
        who_can_chat: { whatsapp: 'anyone', chatPage: 'public' },
        age_check: { on: true, minimumAge: 18, floor: true },
        what_it_keeps: { remembersPeople: false, keepChatsDays: 30 },
        reminders: [],
      },
    } as UseCaseTemplate;

    it('writes live presets to their registry field, with {name} filled', () => {
      const { writes } = templateLeverPlan(t, 'Sahara Trust');
      expect(writes.map((w) => [w.key, w.field, w.asksFirst])).toEqual([
        ['greeting', 'introduction', false],
        ['age_check', 'ageCheck', true],
        ['what_it_keeps', 'memory', true],
        ['who_can_chat', 'accessMode', true],
      ]);
      // The floor mark is the template's own, never the stored value's.
      expect(writes[1].value).toEqual({ on: true, minimumAge: 18 });
      expect(writes[0].value).toBe('Hello from Sahara Trust.');
    });

    it('sends each merged lever a value its own merge accepts, the shape the library writes', () => {
      // The install tests use a stand-in registry; this runs the real split rules a write meets.
      const library = {
        ...helpline(),
        levers: {
          who_can_chat: { whatsapp: 'listed', chatPage: 'organisation' },
          what_it_keeps: {
            remembersPeople: false,
            neverRemember: ['Health details'],
            keepChatsDays: 30,
          },
          how_much_it_reads: 'focused',
          age_check: { on: true, minimumAge: 16, floor: true },
          when_it_doesnt_know: {
            does: 'say_unknown_offer_person',
            says: 'I don’t know that one. Shall I ask a person at {name}?',
          },
        },
      } as UseCaseTemplate;
      const { writes } = templateLeverPlan(library, 'Sahara Trust');
      const merged = writes.filter((w) => mergeFor(w.field));
      expect(merged.map((w) => w.key).sort()).toEqual([
        'age_check',
        'how_much_it_reads',
        'what_it_keeps',
        'when_it_doesnt_know',
        'who_can_chat',
      ]);
      for (const w of merged) {
        const parts = mergeFor(w.field)!.split(w.value, {}, { live: false });
        expect(Object.keys(parts).length).toBeGreaterThan(0);
      }
    });

    it('keeps planned presets for later', () => {
      expect(templateLeverPlan(t, 'X').later).toEqual([
        { key: 'reminders', label: 'Reminders', phase: 'later' },
      ]);
    });

    it('never sends the floor mark to the registry', () => {
      const withFloor = {
        ...t,
        levers: { what_it_keeps: { remembersPeople: true, floor: true } },
      } as unknown as UseCaseTemplate;
      expect(templateLeverPlan(withFloor, 'X').writes[0].value).toEqual({
        remembersPeople: true,
      });
    });
  });

  describe('comparing with what a bot has', () => {
    it('a preset naming some parts is already set when those parts match', () => {
      expect(
        alreadySet(
          { remembersPeople: false, neverRemember: ['x'], keepChatsDays: 30 },
          { remembersPeople: false, keepChatsDays: 30 },
        ),
      ).toBe(true);
      expect(alreadySet('warm', 'formal')).toBe(false);
    });

    it('a bot’s value is untouched when empty or still the lever’s default', () => {
      expect(untouched('greeting', '')).toBe(true);
      expect(untouched('suggested_questions', [])).toBe(true);
      expect(untouched('greeting', 'Our own hello')).toBe(false);
      // Unset parts read as nulls and blanks: nothing the author set.
      expect(untouched('when_it_doesnt_know', { does: null, says: '' })).toBe(
        true,
      );
      expect(untouched('reply_style', { length: null, layout: null })).toBe(
        true,
      );
    });

    it('keeps an author’s choice that happens to equal the default where the default is a choice', () => {
      // Feedback off everywhere turns off the chat page's thumbs, which ask while it is unset.
      expect(untouched('feedback_from_people', null)).toBe(true);
      expect(
        untouched('feedback_from_people', {
          afterAnAnswer: false,
          afterASession: false,
        }),
      ).toBe(false);
      // Unset, it replies with its own words; the default offers a person.
      expect(
        untouched('when_it_doesnt_know', {
          does: 'say_unknown_offer_person',
          says: '',
        }),
      ).toBe(false);
      // Elsewhere the default is what an unset bot does, so it is still filled in.
      expect(untouched('run_mode', 'normal')).toBe(true);
      expect(untouched('age_check', { on: false })).toBe(true);
    });
  });

  it('a bot saved as a template keeps its author’s feedback choice, even when it is off', () => {
    expect(
      templateLeversFromBot({
        feedback_from_people: { afterAnAnswer: false, afterASession: false },
      }),
    ).toEqual({
      feedback_from_people: { afterAnAnswer: false, afterASession: false },
    });
    expect(templateLeversFromBot({ feedback_from_people: null })).toEqual({});
  });

  it('a bot saved as a template keeps the levers it changed, never its organisation’s', () => {
    const levers = templateLeversFromBot({
      greeting: 'Hello from Sunrise.',
      suggested_questions: [],
      who_can_chat: { whatsapp: 'anyone', chatPage: 'public' },
      exact_answers: [{ q: 'fee', a: '₹200' }],
      topics_to_avoid: ['Medicine doses'],
    });
    expect(levers).toEqual({
      greeting: 'Hello from Sunrise.',
      topics_to_avoid: ['Medicine doses'],
    });
    for (const key of NOT_FROM_A_BOT) expect(levers).not.toHaveProperty(key);
  });

  it('fills {name} in every string of a value', () => {
    expect(withName({ a: '{name} here', b: ['{name}'], c: 3 }, 'Asha')).toEqual(
      { a: 'Asha here', b: ['Asha'], c: 3 },
    );
  });
});

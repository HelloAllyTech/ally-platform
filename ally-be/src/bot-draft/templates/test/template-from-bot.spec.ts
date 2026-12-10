import { templateRecipes } from '../../../assistant-copilot/recipes/recipes';
import {
  TEMPLATES,
  type UseCaseTemplate,
} from '../../../chatbot/templates/templates';
import { validateTemplate } from '../../../chatbot/templates/template-validation';
import { PurposeId } from '../../enum/bot-draft.enum';
import { type BotForTemplate, templateFromBot } from '../template-from-bot';

const NAME = 'Sunrise Dental';

/** A bot as installing `template` leaves it, named NAME, with nothing of its own added. */
const installed = (template: UseCaseTemplate): BotForTemplate => ({
  name: NAME,
  purpose: template.purpose,
  audience: '',
  instructions: template.instructions.replace(/\{name\}/g, NAME),
  pack: template.pack,
  handOver: template.hand_over,
  memory: { on: template.memory, notice: template.memory_notice ?? null },
  organisationOnly: Boolean(template.organisation_only),
  session: null,
  lists: template.lists.map((l) => ({
    key: l.key,
    name: l.key,
    find: l.find,
    create: l.create,
    update: l.update,
    line: l.line,
  })),
  checkups: template.checkups.map((c) => ({
    question: c.send.replace(/\{[^}]+\}/g, 'filled in'),
    expect: c.expect,
    facts: c.facts,
    mustNot: c.must_not ?? [],
    alsoOk: c.also_ok ?? [],
    hardFail: Boolean(c.hard_fail),
    externalId: `template:${template.id}:${c.id}`,
  })),
  source: template,
});

const errors = (t: UseCaseTemplate) =>
  validateTemplate(t).filter((i) => i.severity === 'error');

describe('templateFromBot (Good Bots phase 4: save a bot as a template)', () => {
  // The care-team good bot's pack is its own (MD1): a template can't carry it, and saying so is right.
  it.each(
    TEMPLATES.filter(
      (t) => t.purpose !== PurposeId.SESSION && t.group !== 'care_teams',
    ),
  )(
    'a bot set up from $id saves back as a template that passes its checks',
    (template) => {
      const { manifest } = templateFromBot(
        'saved',
        'Saved',
        installed(template),
      );
      expect(errors(manifest)).toEqual([]);
      expect(manifest.instructions).toBe(template.instructions.trim());
      expect(manifest.recipes).toEqual(templateRecipes(template));
      // Its check-ups are the template's own wording, placeholders and all.
      expect(manifest.checkups.map((c) => c.id).sort()).toEqual(
        template.checkups
          .slice(0, 8)
          .map((c) => c.id)
          .sort(),
      );
    },
  );

  it('keeps how it behaves and leaves out what is the organisation’s', () => {
    const template = TEMPLATES.find((t) => t.id === 'waitlist')!;
    const bot = installed(template);
    bot.lists.push({
      key: 'our_vip_patients',
      name: 'VIP patients',
      find: 'do_it',
      create: 'never',
      update: 'never',
      line: 'Look up a VIP',
    });
    bot.checkups.push({
      question: `Is ${NAME} open on Sunday?`,
      expect: 'answer',
      facts: [`${NAME} is closed on Sunday`],
      mustNot: [],
      alsoOk: [],
      hardFail: false,
      externalId: null,
    });
    const { manifest, leftOut } = templateFromBot('saved', 'Saved', bot);
    expect(manifest.lists.map((l) => l.key)).not.toContain('our_vip_patients');
    expect(leftOut.join(' ')).toMatch(/VIP patients/);
    // No list entries travel: a template's examples are its own, never the bot's.
    expect(manifest.lists.every((l) => l.examples === undefined)).toBe(true);
    expect(JSON.stringify(manifest)).not.toContain(NAME);
  });

  it('writes the bot’s own check-ups with its name as {name}, the ones that must pass first', () => {
    const template = TEMPLATES.find((t) => t.id === 'waitlist')!;
    const bot = {
      ...installed(template),
      source: null,
      checkups: [] as BotForTemplate['checkups'],
    };
    for (let i = 0; i < 10; i++) {
      bot.checkups.push({
        question: `Question ${i} for ${NAME}?`,
        expect: 'answer',
        facts: ['A fact'],
        mustNot: [],
        alsoOk: [],
        hardFail: i === 9,
        externalId: null,
      });
    }
    const { manifest, leftOut } = templateFromBot('saved', 'Saved', bot);
    expect(manifest.checkups).toHaveLength(8);
    expect(manifest.checkups[0]).toMatchObject({
      send: 'Question 9 for {name}?',
      hard_fail: true,
    });
    expect(leftOut.join(' ')).toMatch(/2 check-up questions/);
    // With no source template, there are no setup questions to copy.
    expect(manifest.setup).toEqual([]);
  });

  it('keeps the lever values it changed, its name made {name}, never its organisation’s', () => {
    const template = TEMPLATES.find((t) => t.id === 'services')!;
    const bot = {
      ...installed(template),
      levers: {
        greeting: `Hello, I answer questions about ${NAME}.`,
        how_it_sounds: 'friendly',
        suggested_questions: [],
        who_can_chat: { whatsapp: 'anyone', chatPage: 'public' },
        exact_answers: [{ question: 'Fee?', answer: '₹200' }],
        always_read: ['Price list'],
      },
    };
    const { manifest } = templateFromBot('saved', 'Saved', bot);
    expect(manifest.levers).toEqual({
      greeting: 'Hello, I answer questions about {name}.',
      how_it_sounds: 'friendly',
    });
    expect(errors(manifest)).toEqual([]);
  });

  it('carries no levers when the bot changed none', () => {
    const template = TEMPLATES.find((t) => t.id === 'services')!;
    const { manifest } = templateFromBot('saved', 'Saved', {
      ...installed(template),
      levers: { suggested_questions: [], greeting: '' },
    });
    expect(manifest).not.toHaveProperty('levers');
  });

  it('keeps the source template’s builder note and never its starter documents', () => {
    const template = TEMPLATES.find((t) => t.id === 'services')!;
    const about = {
      what: 'Answers questions about services.',
      who: 'Set up by an organisation; people who need its services chat.',
      how: 'They ask; it answers from the organisation’s documents.',
      science: 'Plain-language information reduces barriers to access.',
      evidence: 'moderate',
      sources: [],
      limits: 'It never gives medical advice.',
      before_live: 'Add your services and hours.',
    } as unknown as NonNullable<UseCaseTemplate['about']>;
    const source = {
      ...template,
      about,
      documents: [{ title: 'Services', text: 'Our services.' }],
    } as unknown as UseCaseTemplate;
    const { manifest } = templateFromBot('saved', 'Saved', {
      ...installed(source),
      source,
    });
    expect(manifest.about).toEqual(about);
    expect(manifest.about).not.toBe(about);
    expect(manifest).not.toHaveProperty('documents');
  });
});

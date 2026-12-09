import { WaTemplateKind } from '../../../whatsapp/enum/whatsapp.enum';
import {
  ChatbotExactAnswersService,
  parseMatch,
} from '../chatbot-exact-answers.service';
import { parseExactAnswers } from '../exact-answer';

const bot = { id: 'bot-1', safetyPack: 'mental_health' };

describe('ChatbotExactAnswersService (OX1 §3)', () => {
  describe('E16: the crisis check on save', () => {
    const service = (kind: WaTemplateKind | null = null) =>
      new ChatbotExactAnswersService({} as never, undefined, undefined, {
        match: jest.fn(async () => (kind ? { template: { kind } } : null)),
      } as never);

    it('catches a question the keyword rules mark as a crisis', async () => {
      expect(
        await service().crisisQuestion(bot, [
          'What are your fees?',
          'I keep hurting myself on purpose',
        ]),
      ).toBe('I keep hurting myself on purpose');
    });

    it('catches a question that matches a crisis template', async () => {
      expect(
        await service(WaTemplateKind.CRISIS).crisisQuestion(bot, [
          'Something only the template knows',
        ]),
      ).toBe('Something only the template knows');
    });

    it('lets everyday questions through', async () => {
      expect(
        await service().crisisQuestion(bot, [
          'What are your Saturday timings?',
          'Do you offer online sessions?',
        ]),
      ).toBeNull();
    });
  });

  describe('matching', () => {
    const items = parseExactAnswers([
      {
        id: 'sat',
        question: 'What are your Saturday timings?',
        wordings: ['Are you open on Saturday?'],
        answers: { en: "We're open on Saturdays from 10 am to 2 pm." },
      },
    ]);

    it('needs no model for a certain match', async () => {
      const llm = { complete: jest.fn() };
      const service = new ChatbotExactAnswersService(
        {} as never,
        { getPromptByCode: jest.fn() } as never,
        llm as never,
      );
      expect(
        await service.match('are you open on saturday', items, {
          chatbotId: 'bot-1',
        }),
      ).toMatchObject({ how: 'certain' });
      expect(llm.complete).not.toHaveBeenCalled();
    });

    it('asks the model for a borderline message, and a failure is no match', async () => {
      const llm = { complete: jest.fn().mockRejectedValue(new Error('down')) };
      const service = new ChatbotExactAnswersService(
        {} as never,
        {
          getPromptByCode: jest.fn(
            async () => '{{message}} {{question}} {{wordings}}',
          ),
        } as never,
        llm as never,
      );
      expect(
        await service.match('Are you guys open on Saturday?', items, {
          chatbotId: 'bot-1',
        }),
      ).toBeNull();
      expect(llm.complete).toHaveBeenCalledTimes(1);
    });

    it('takes the model’s yes', async () => {
      const llm = {
        complete: jest.fn(async () => ({ text: '{"match": true}' })),
      };
      const service = new ChatbotExactAnswersService(
        {} as never,
        {
          getPromptByCode: jest.fn(
            async () => '{{message}} {{question}} {{wordings}}',
          ),
        } as never,
        llm as never,
      );
      expect(
        await service.match('Are you guys open on Saturday?', items, {
          chatbotId: 'bot-1',
        }),
      ).toMatchObject({ how: 'checked' });
    });
  });

  it('parseMatch takes only {"match": true}', () => {
    expect(parseMatch('{"match": true}')).toBe(true);
    expect(parseMatch('```json\n{"match": true}\n```')).toBe(true);
    expect(parseMatch('{"match": "yes"}')).toBe(false);
    expect(parseMatch('yes')).toBe(false);
    expect(parseMatch(null)).toBe(false);
    // A detail the visitor added means no match, whatever "match" says.
    expect(parseMatch('{"extra": "", "match": true}')).toBe(true);
    expect(parseMatch('{"extra": "yoga classes", "match": true}')).toBe(false);
  });
});

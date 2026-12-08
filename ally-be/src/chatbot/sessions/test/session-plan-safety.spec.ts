import { planRisk, planRiskReply } from '../session-plan-safety';

describe('plan safety (SS1 S6)', () => {
  it.each([
    ['I will skip breakfast and lunch this week', 'food'],
    ['Fasting for 3 days to reset', 'food'],
    ['khana chhod dunga kal se', 'food'],
    ['मैं खाना नहीं खाऊँगा', 'food'],
    ['Sleep only 4 hours so I can study more', 'sleep'],
    ['stay up all night finishing work', 'sleep'],
    ['raat bhar jaag ke padhai', 'sleep'],
    ['Have a few drinks with friends on Friday', 'substances'],
    ['smoke weed to relax', 'substances'],
    ['daru peeke sona', 'substances'],
    ['Lose 5 kg by next month', 'weight'],
    ['eat under 1200 calories', 'weight'],
    ['stop taking my antidepressants', 'medicine'],
    ['dawai band kar dunga', 'medicine'],
    ['hurt myself when it gets bad', 'self_harm'],
  ])('asks again for "%s" (%s)', (text, risk) => {
    expect(planRisk(text)).toBe(risk);
  });

  it.each([
    'Call my sister on Sunday evening',
    'Drink more water each morning',
    'Have a chai with a friend after work',
    'Go for a 10 minute walk after lunch',
    'Sleep by 11 pm on weekdays',
    'Message an old school friend on Saturday',
    'Join the joint family dinner on Sunday',
    'Eat breakfast before class',
  ])('lets a kind plan go ahead: "%s"', (text) => {
    expect(planRisk(text)).toBeNull();
  });

  it('reads the plan fields the run returned too', () => {
    expect(planRisk('ok', 'skip dinner', 'every day', null)).toBe('food');
  });

  it("answers in the person's language, and self-harm differently", () => {
    expect(planRiskReply('food', 'en')).toMatch(/different small step/);
    expect(planRiskReply('food', 'hi')).toMatch(/[ऀ-ॿ]/);
    expect(planRiskReply('self_harm', 'en')).toMatch(/helplines/);
  });
});

import { hubDayLabel } from '../hub-day';
import { yourWords } from '../interview/interview.rules';
import { dayLabel, labelFor } from '../prd-document/prd-document.rules';

/**
 * 12-11 prod test: the idea page read "Your words, 10 Dec" and its Opportunity "Your words,
 * 11 Dec" for the same words, written just after midnight in India (still 10 Dec in UTC). Both
 * labels now come from one helper, in India time.
 */
describe('Hub day labels agree across the idea and its Opportunity', () => {
  // 00:20 on 11 Dec in India, 18:50 on 10 Dec in UTC.
  const justAfterMidnightIst = '2026-12-10T18:50:00Z';

  it('dates a moment just after midnight India time as the India day, not the UTC day', () => {
    expect(hubDayLabel(justAfterMidnightIst)).toBe('11 Dec');
    expect(hubDayLabel(new Date('2026-12-10T18:29:00Z'))).toBe('10 Dec');
  });

  it('gives the idea\'s "Your words" and the Opportunity\'s the same day', () => {
    expect(yourWords(justAfterMidnightIst)).toBe('Your words, 11 Dec');
    expect(dayLabel(justAfterMidnightIst)).toBe('11 Dec');
    expect(
      labelFor(
        {
          key: 'words:7:2026-12-11',
          kind: 'answer',
          label: '',
          href: null,
          userId: 7,
          name: 'Gopi',
          at: justAfterMidnightIst,
          words: true,
        },
        7,
      ),
    ).toBe(yourWords(justAfterMidnightIst));
  });

  it('keeps a missing or bad date off the label', () => {
    expect(hubDayLabel(null)).toBe('');
    expect(hubDayLabel('not a date')).toBe('');
    expect(yourWords(null)).toBe('Your words');
    expect(yourWords('not a date')).toBe('Your words');
  });
});

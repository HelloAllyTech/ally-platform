import { parseOpeningHours } from '../hours-answer';

/** RX1 H4: setup's "When is it open?" read exactly, or not at all. */
describe('parseOpeningHours', () => {
  const Z = 'Asia/Kolkata';
  const read = (text: string) => {
    const h = parseOpeningHours(text, Z);
    return h ? `${h.days.join('')} ${h.from}-${h.to}` : null;
  };

  it.each([
    ['Mon–Sat 10am–7pm', '123456 10:00-19:00'],
    ['Monday to Friday, 9:30 am to 5:30 pm', '12345 09:30-17:30'],
    ['Mon-Fri 09:00-18:00', '12345 09:00-18:00'],
    ['Mon - Fri, 10 AM - 6 PM', '12345 10:00-18:00'],
    ['daily 8am to 10pm', '0123456 08:00-22:00'],
    ['Open every day, 9 a.m. to 9 p.m.', '0123456 09:00-21:00'],
    ['24/7', '0123456 00:00-23:59'],
    ['24x7, all days', '0123456 00:00-23:59'],
    ['Round the clock', '0123456 00:00-23:59'],
    ['Mon-Sat 10am-6pm, Sunday closed', '123456 10:00-18:00'],
    ['10am to 6pm, Monday to Sunday except Sunday', '123456 10:00-18:00'],
    ['Weekdays 10-6pm', '12345 10:00-18:00'],
    ['Tue, Thu and Sat 4pm - 8pm', '246 16:00-20:00'],
    ['Somvar se Shanivar subah 10 se shaam 6 baje tak', '123456 10:00-18:00'],
    ['Mon se Sat, 10 baje se shaam 7 baje tak', '123456 10:00-19:00'],
    ['सोमवार से शनिवार subah 9 se shaam 5', '123456 09:00-17:00'],
    ['Weekends 10:00 to 14:00', '06 10:00-14:00'],
    ['Mon–Fri 9am–5pm, Saturdays off', '12345 09:00-17:00'],
    ['Mon to Sat 12 noon to 8 pm', '123456 12:00-20:00'],
    ['Every day from 6pm to midnight', '0123456 18:00-23:59'],
  ])('reads %p', (text, expected) => {
    expect(read(text)).toBe(expected);
  });

  it.each([
    // 10 am to 6 pm, or 10 pm to 6 am?
    'Mon–Fri 10–6',
    // No days.
    '10am to 6pm',
    // Two different spans don't fit one set of hours.
    'Mon–Fri 9am–5pm, Sat 10am–2pm',
    // Past midnight.
    'Every night 10pm to 6am',
    // 10 am or 10 pm to 11 pm.
    'Daily 10-11pm',
    // No time at all.
    'Monday to Saturday',
    'Weekdays, office hours',
    // Something else with a number in it.
    'Mon-Sat 10am-7pm, call 9876543210',
    'Whenever someone is free',
    '',
  ])('gives nothing for %p', (text) => {
    expect(read(text)).toBeNull();
  });

  it('keeps the zone it is given', () => {
    expect(parseOpeningHours('Mon-Fri 9am-5pm', 'Europe/London')).toEqual({
      timeZone: 'Europe/London',
      days: [1, 2, 3, 4, 5],
      from: '09:00',
      to: '17:00',
    });
  });
});

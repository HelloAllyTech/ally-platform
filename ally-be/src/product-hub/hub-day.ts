/**
 * The one day label every Product Hub source chip carries ("Your words, 9 Dec", "Locked 9 Dec"),
 * written by ally-be into labels it stores or returns, so it can't follow each viewer's clock:
 * it is the team's day, India time. 12-11: the idea's "Your words" chips were dated in UTC and the
 * Opportunity's in India time, so one moment just after midnight IST read "10 Dec" on the idea
 * and "11 Dec" on the Opportunity. Both now come from here. Dates the admin dashboard formats
 * itself use its `shortDate`, in the viewer's own time zone.
 */
export const HUB_TIME_ZONE = 'Asia/Kolkata';

/** "9 Dec", in India time; '' for a missing or bad date. */
export const hubDayLabel = (d: Date | string | null | undefined): string => {
  if (d == null) return '';
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return '';
  return t.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: HUB_TIME_ZONE,
  });
};

import { ListFieldType } from '../../enum/list.enum';
import { READY_MADE } from '../ready-made-lists';

/**
 * FX15 B-C13: the Events form had one start time and no end time or second day. Events has an
 * optional end, after the start: "when", the find tool's exact time and the nearest look all
 * read a list's first date and time, which stays the start.
 */
describe('Events has an end (FX15 B-C13)', () => {
  const events = READY_MADE.flatMap((item) => item.lists).find(
    (l) => l.key === 'events',
  )!;
  const dated = events.fields.filter((f) => f.type === ListFieldType.DATETIME);

  it('starts first, then an optional end', () => {
    expect(dated.map((f) => f.key)).toEqual(['starts_at', 'ends_at']);
    expect(dated[1].required).toBeFalsy();
  });
});

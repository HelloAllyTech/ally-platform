import { oneRowPerSameChange } from '../service/change-event.service';

// SV3-29 (E-13): a rename is one waiting row, not "Name" twice.
describe('SV3-29 oneRowPerSameChange', () => {
  const row = (field: string, group: string | null, after: string) => ({
    field,
    detail: group ? { group, lever: 'name' } : null,
    before: 'MT Sakhi',
    after,
  });

  it('keeps one row of a lever change whose parts say the same', () => {
    const rows = [
      row('assistantName', 'g1', 'MT Sakhi Kendra'),
      row('name', 'g1', 'MT Sakhi Kendra'),
    ];
    expect(oneRowPerSameChange(rows as never[])).toHaveLength(1);
  });

  it('keeps parts that differ, and rows of no group', () => {
    const rows = [
      row('assistantName', 'g1', 'Sakhi'),
      row('name', 'g1', 'MT Sakhi Kendra'),
      row('tone', null, 'warm'),
      row('tone', null, 'warm'),
    ];
    expect(oneRowPerSameChange(rows as never[])).toHaveLength(4);
  });
});

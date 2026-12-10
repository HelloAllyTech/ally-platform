import { readFileSync } from 'fs';
import { join } from 'path';
import {
  CONFIG_FIELDS,
  isOutsideStaged,
  isStagedField,
  needsConfirm,
} from '../config/config-fields';

/**
 * Good Bots phase 2: `docs/good-bots-what-waits-for-apply.md` says, for every setting, what happens
 * to a change on a live good bot. This keeps that table true to the code, both ways.
 */

// Written through to a live bot as saved (`LIVE_WRITE_THROUGH` in working-copy.service.ts).
const LIVE_WHEN_SAVED = new Set(['audience', 'purpose', 'purposeNote']);

const classOf = (name: string): string => {
  const field = CONFIG_FIELDS.find((f) => f.name === name)!;
  if (field.readOnly) return 'Read-only here';
  if (field.reachesNoOne) return 'Live when saved: reaches no one';
  if (field.emergency) {
    return 'Live when saved: an emergency switch (less safe needs a confirm)';
  }
  if (field.liveSafety) {
    return 'Live when saved: a safety check (less strict needs a confirm)';
  }
  if (isStagedField(field) || isOutsideStaged(field)) {
    return needsConfirm(field, true)
      ? 'Confirm, then waits for Apply'
      : 'Waits for Apply';
  }
  return LIVE_WHEN_SAVED.has(field.key)
    ? 'Live when saved'
    : 'Saved; reaches people at the next go-live';
};

const documented = (): Map<string, string> => {
  const text = readFileSync(
    join(__dirname, '../../../docs/good-bots-what-waits-for-apply.md'),
    'utf8',
  );
  const rows = new Map<string, string>();
  for (const line of text.split('\n')) {
    const row = /^\| `(\w+)` \| [^|]+ \| ([^|]+) \|$/.exec(line.trim());
    if (row) rows.set(row[1], row[2].trim());
  }
  return rows;
};

describe('what waits for Apply on a live good bot', () => {
  const current = CONFIG_FIELDS.filter((f) => !f.retired);

  it('documents every setting, and only settings that exist', () => {
    expect([...documented().keys()].sort()).toEqual(
      current.map((f) => f.name).sort(),
    );
  });

  it.each(current.map((f) => [f.name]))(
    '%s is in its documented class',
    (name) => {
      expect([name, documented().get(name)]).toEqual([name, classOf(name)]);
    },
  );
});

import { BadRequestException } from '@nestjs/common';
import {
  cleanAnchor,
  cleanNoteBody,
  mergeLast,
  mergePrefs,
  mergeProgress,
  parsePrefs,
  parseSyncBody,
  parseTimestamp,
  sanitiseStoredPrefs,
} from '../handbook-reader.util';

const NOW = new Date('2026-12-01T12:00:00Z');
const at = (iso: string) => new Date(iso);
const C1 = '9f4d1e0a-5b0c-4a45-8f4e-0a1b2c3d4e5f';
const C2 = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

describe('parseTimestamp', () => {
  it('accepts an ISO date', () => {
    expect(parseTimestamp('2026-11-30T10:00:00.000Z', NOW).toISOString()).toBe(
      '2026-11-30T10:00:00.000Z',
    );
  });

  it('clamps a date far in the future to now, so a skewed clock cannot win every merge', () => {
    expect(parseTimestamp('2099-01-01T00:00:00Z', NOW)).toEqual(NOW);
  });

  it('allows a little clock skew', () => {
    const ahead = new Date(NOW.getTime() + 60_000).toISOString();
    expect(parseTimestamp(ahead, NOW).toISOString()).toBe(ahead);
  });

  it.each([
    ['not a date'],
    [''],
    [12345],
    [null],
    [undefined],
    ['0001-01-01T00:00:00Z'],
    ['1999-12-31T23:59:59Z'],
    ['2026-11-30T10:00:00Z'.padEnd(60, '0')],
  ])('refuses %p', (raw) => {
    expect(() => parseTimestamp(raw, NOW)).toThrow(BadRequestException);
  });
});

describe('parsePrefs', () => {
  it('keeps known settings and drops ones this server does not know', () => {
    expect(
      parsePrefs({ theme: 'sepia', size: 20, navCollapsed: true, future: 1 }),
    ).toEqual({ theme: 'sepia', size: 20, navCollapsed: true });
  });

  it.each([
    [{ theme: 'neon' }],
    [{ size: 17 }],
    [{ size: '20' }],
    [{ font: 'comic' }],
    [{ depth: 'deep' }],
    [{ width: 'huge' }],
    [{ spacing: 'tight' }],
    [{ navCollapsed: 'yes' }],
    [[]],
    ['theme'],
    [null],
  ])('refuses %p', (raw) => {
    expect(() => parsePrefs(raw)).toThrow(BadRequestException);
  });

  it('does not read settings off the prototype', () => {
    expect(parsePrefs(JSON.parse('{"__proto__": {"theme": "dark"}}'))).toEqual(
      {},
    );
  });

  it('sanitiseStoredPrefs keeps the good keys when one stored key is bad', () => {
    expect(sanitiseStoredPrefs({ theme: 'dark', size: 99 })).toEqual({
      theme: 'dark',
    });
    expect(sanitiseStoredPrefs('nope')).toEqual({});
  });
});

describe('mergePrefs', () => {
  const stored = { theme: 'dark', size: 18 } as const;

  it('merges key by key; the newest write wins', () => {
    const r = mergePrefs({
      stored: { ...stored },
      storedAt: at('2026-11-01T00:00:00Z'),
      incoming: { size: 22 },
      incomingAt: at('2026-11-02T00:00:00Z'),
      firstSync: false,
    });
    expect(r.prefs).toEqual({ theme: 'dark', size: 22 });
    expect(r.changed).toBe(true);
    expect(r.updatedAt).toEqual(at('2026-11-02T00:00:00Z'));
  });

  it('ignores a set older than what is stored', () => {
    const r = mergePrefs({
      stored: { ...stored },
      storedAt: at('2026-11-05T00:00:00Z'),
      incoming: { size: 24 },
      incomingAt: at('2026-11-02T00:00:00Z'),
      firstSync: false,
    });
    expect(r.prefs).toEqual(stored);
    expect(r.changed).toBe(false);
  });

  it('treats a set with no date as written just now', () => {
    const r = mergePrefs({
      stored: { ...stored },
      storedAt: at('2026-11-05T00:00:00Z'),
      incoming: { size: 24 },
      incomingAt: null,
      firstSync: false,
    });
    expect(r.prefs.size).toBe(24);
  });

  it('on a first sync only fills what the account has not set', () => {
    const r = mergePrefs({
      stored: { ...stored },
      storedAt: at('2026-11-01T00:00:00Z'),
      incoming: { theme: 'light', font: 'serif' },
      incomingAt: at('2026-11-09T00:00:00Z'),
      firstSync: true,
    });
    expect(r.prefs).toEqual({ theme: 'dark', size: 18, font: 'serif' });
    expect(r.changed).toBe(true);
  });

  it('on a first sync an account with the same keys is left alone', () => {
    const r = mergePrefs({
      stored: { ...stored },
      storedAt: at('2026-11-01T00:00:00Z'),
      incoming: { theme: 'light' },
      incomingAt: null,
      firstSync: true,
    });
    expect(r.prefs).toEqual(stored);
    expect(r.changed).toBe(false);
    expect(r.updatedAt).toEqual(at('2026-11-01T00:00:00Z'));
  });

  it('is a no-op when nothing was sent', () => {
    const r = mergePrefs({
      stored: { ...stored },
      storedAt: null,
      incoming: {},
      incomingAt: null,
      firstSync: false,
    });
    expect(r.changed).toBe(false);
  });

  it('reports unchanged when the same value is sent again', () => {
    const r = mergePrefs({
      stored: { ...stored },
      storedAt: at('2026-11-01T00:00:00Z'),
      incoming: { theme: 'dark' },
      incomingAt: at('2026-11-02T00:00:00Z'),
      firstSync: false,
    });
    expect(r.changed).toBe(false);
  });
});

describe('mergeLast', () => {
  const old = { chapterId: C1, at: at('2026-11-01T00:00:00Z') };
  const newer = { chapterId: C2, at: at('2026-11-02T00:00:00Z') };

  it('keeps the newest', () => {
    expect(mergeLast(old, newer)).toBe(newer);
    expect(mergeLast(newer, old)).toBe(newer);
  });
  it('takes whichever exists', () => {
    expect(mergeLast(null, old)).toBe(old);
    expect(mergeLast(old, null)).toBe(old);
    expect(mergeLast(null, null)).toBeNull();
  });
  it('keeps the stored one on a tie', () => {
    const tie = { chapterId: C2, at: old.at };
    expect(mergeLast(old, tie)).toBe(old);
  });
});

describe('mergeProgress', () => {
  const stored = { readRevision: 2, readAt: at('2026-11-10T00:00:00Z') };

  it('inserts when nothing is stored', () => {
    const incoming = { readRevision: 1, readAt: at('2026-11-01T00:00:00Z') };
    expect(mergeProgress(undefined, incoming, false)).toBe(incoming);
  });

  it('last write wins by readAt', () => {
    const later = { readRevision: 3, readAt: at('2026-11-11T00:00:00Z') };
    expect(mergeProgress(stored, later, false)).toBe(later);
  });

  it('an older write never overwrites a newer one', () => {
    const earlier = { readRevision: 5, readAt: at('2026-11-09T00:00:00Z') };
    expect(mergeProgress(stored, earlier, false)).toBeNull();
  });

  it('"mark as unread" (revision 0, newer date) sticks', () => {
    const unread = { readRevision: 0, readAt: at('2026-11-12T00:00:00Z') };
    expect(mergeProgress(stored, unread, false)).toBe(unread);
  });

  it('on the same instant keeps the higher revision', () => {
    const tieHigher = { readRevision: 4, readAt: stored.readAt };
    expect(mergeProgress(stored, tieHigher, false)).toEqual(tieHigher);
    const tieLower = { readRevision: 1, readAt: stored.readAt };
    expect(mergeProgress(stored, tieLower, false)).toBeNull();
  });

  describe('first sign-in merge (union)', () => {
    it('takes the highest revision read, even from an older write', () => {
      const olderHigher = {
        readRevision: 5,
        readAt: at('2026-11-01T00:00:00Z'),
      };
      expect(mergeProgress(stored, olderHigher, true)).toEqual({
        readRevision: 5,
        readAt: stored.readAt,
      });
    });

    it('keeps a higher stored revision and takes the later date', () => {
      const newerLower = {
        readRevision: 1,
        readAt: at('2026-11-20T00:00:00Z'),
      };
      expect(mergeProgress(stored, newerLower, true)).toEqual({
        readRevision: 2,
        readAt: at('2026-11-20T00:00:00Z'),
      });
    });

    it('changes nothing when the device has nothing new', () => {
      const same = { readRevision: 1, readAt: at('2026-11-01T00:00:00Z') };
      expect(mergeProgress(stored, same, true)).toBeNull();
    });
  });
});

describe('parseSyncBody', () => {
  it('parses a full upload', () => {
    const p = parseSyncBody(
      {
        firstSync: true,
        prefs: { theme: 'dark' },
        prefsUpdatedAt: '2026-11-30T00:00:00Z',
        progress: { [C1]: { readRevision: 2, readAt: '2026-11-29T00:00:00Z' } },
        bookmarks: [C2, C2.toUpperCase(), 'not-an-id'],
        last: { chapterId: C1, at: '2026-11-30T01:00:00Z' },
      },
      NOW,
    );
    expect(p.firstSync).toBe(true);
    expect(p.prefs).toEqual({ theme: 'dark' });
    expect(p.progress.get(C1)).toEqual({
      readRevision: 2,
      readAt: at('2026-11-29T00:00:00Z'),
    });
    // Duplicates (any case) collapse and ids that are not ids are ignored silently.
    expect(p.bookmarks).toEqual([C2]);
    expect(p.last?.chapterId).toBe(C1);
  });

  it('an empty body is a valid no-op', () => {
    const p = parseSyncBody({}, NOW);
    expect(p).toMatchObject({
      firstSync: false,
      prefs: {},
      bookmarks: [],
      last: null,
    });
    expect(p.progress.size).toBe(0);
  });

  it('ignores progress keys that are not chapter ids, but still validates their values', () => {
    const p = parseSyncBody(
      {
        progress: { nope: { readRevision: 1, readAt: '2026-11-29T00:00:00Z' } },
      },
      NOW,
    );
    expect(p.progress.size).toBe(0);
    expect(() =>
      parseSyncBody(
        { progress: { nope: { readRevision: -1, readAt: 'x' } } },
        NOW,
      ),
    ).toThrow(BadRequestException);
  });

  it.each([
    ['a non-object body', 'x'],
    ['an array body', []],
    ['a non-boolean firstSync', { firstSync: 'yes' }],
    ['progress that is an array', { progress: [] }],
    ['a progress entry that is a number', { progress: { [C1]: 3 } }],
    [
      'a fractional revision',
      {
        progress: {
          [C1]: { readRevision: 1.5, readAt: '2026-11-29T00:00:00Z' },
        },
      },
    ],
    [
      'a negative revision',
      {
        progress: {
          [C1]: { readRevision: -1, readAt: '2026-11-29T00:00:00Z' },
        },
      },
    ],
    [
      'a huge revision',
      {
        progress: {
          [C1]: { readRevision: 1e9, readAt: '2026-11-29T00:00:00Z' },
        },
      },
    ],
    [
      'a string revision',
      {
        progress: {
          [C1]: { readRevision: '1', readAt: '2026-11-29T00:00:00Z' },
        },
      },
    ],
    [
      'a progress entry with no date',
      { progress: { [C1]: { readRevision: 1 } } },
    ],
    ['bookmarks that are not an array', { bookmarks: C1 }],
    ['a bookmark that is not a string', { bookmarks: [1] }],
    ['a bad prefs value', { prefs: { theme: 'neon' } }],
    ['a bad prefsUpdatedAt', { prefsUpdatedAt: 'yesterday' }],
    ['last without a chapter id', { last: { at: '2026-11-29T00:00:00Z' } }],
    ['last with a bad date', { last: { chapterId: C1, at: 'x' } }],
  ])('refuses %s', (_name, body) => {
    expect(() => parseSyncBody(body, NOW)).toThrow(BadRequestException);
  });

  it('caps the number of entries in one upload', () => {
    const progress = Object.fromEntries(
      Array.from({ length: 1001 }, (_, i) => [
        `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        { readRevision: 1, readAt: '2026-11-29T00:00:00Z' },
      ]),
    );
    expect(() => parseSyncBody({ progress }, NOW)).toThrow(BadRequestException);
    const bookmarks = Array.from({ length: 1001 }, () => C1);
    expect(() => parseSyncBody({ bookmarks }, NOW)).toThrow(
      BadRequestException,
    );
  });

  it('accepts exactly the cap', () => {
    const bookmarks = Array.from(
      { length: 1000 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    );
    expect(parseSyncBody({ bookmarks }, NOW).bookmarks).toHaveLength(1000);
  });

  it('clamps a future readAt instead of refusing it', () => {
    const p = parseSyncBody(
      {
        progress: { [C1]: { readRevision: 1, readAt: '2099-01-01T00:00:00Z' } },
      },
      NOW,
    );
    expect(p.progress.get(C1)?.readAt).toEqual(NOW);
  });
});

describe('cleanAnchor', () => {
  it('stores the quote verbatim, whitespace and all', () => {
    expect(
      cleanAnchor({
        exact: ' a quote\nacross lines ',
        prefix: 'before ',
        suffix: ' after',
      }),
    ).toEqual({
      exact: ' a quote\nacross lines ',
      prefix: 'before ',
      suffix: ' after',
    });
  });

  it('prefix and suffix are optional', () => {
    expect(cleanAnchor({ exact: 'x' })).toEqual({
      exact: 'x',
      prefix: '',
      suffix: '',
    });
  });

  it('counts characters, not bytes or UTF-16 units', () => {
    expect(() => cleanAnchor({ exact: '😀'.repeat(300) })).not.toThrow();
    expect(() => cleanAnchor({ exact: '😀'.repeat(301) })).toThrow(
      BadRequestException,
    );
  });

  it('enforces 300 / 60 / 60', () => {
    expect(() => cleanAnchor({ exact: 'a'.repeat(300) })).not.toThrow();
    expect(() => cleanAnchor({ exact: 'a'.repeat(301) })).toThrow(
      BadRequestException,
    );
    expect(() =>
      cleanAnchor({ exact: 'a', prefix: 'p'.repeat(60) }),
    ).not.toThrow();
    expect(() => cleanAnchor({ exact: 'a', prefix: 'p'.repeat(61) })).toThrow(
      BadRequestException,
    );
    expect(() => cleanAnchor({ exact: 'a', suffix: 's'.repeat(61) })).toThrow(
      BadRequestException,
    );
  });

  it.each([
    [undefined],
    [null],
    ['text'],
    [{}],
    [{ exact: '' }],
    [{ exact: '   ' }],
    [{ exact: 5 }],
    [{ exact: 'a', prefix: 5 }],
    [{ exact: 'a\u0000b' }],
    [{ exact: 'a', prefix: 'x\u0007' }],
  ])('refuses %p', (raw) => {
    expect(() => cleanAnchor(raw)).toThrow(BadRequestException);
  });
});

describe('cleanNoteBody', () => {
  it('trims and strips control and bidi characters', () => {
    expect(cleanNoteBody('  hello‮ there \u0007 ')).toBe('hello there');
  });
  it('empty becomes null', () => {
    expect(cleanNoteBody('   ')).toBeNull();
    expect(cleanNoteBody(undefined)).toBeNull();
    expect(cleanNoteBody(null)).toBeNull();
  });
  it('refuses a non-string', () => {
    expect(() => cleanNoteBody(5)).toThrow(BadRequestException);
  });
  it('allows 2,000 characters and refuses 2,001, never truncating', () => {
    expect(cleanNoteBody('a'.repeat(2000))).toHaveLength(2000);
    expect(() => cleanNoteBody('a'.repeat(2001))).toThrow(BadRequestException);
  });
  it('never puts the text in the error', () => {
    let error: unknown;
    try {
      cleanNoteBody('SENTINEL-PRIVATE-TEXT'.repeat(200));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BadRequestException);
    expect(
      JSON.stringify((error as BadRequestException).getResponse()),
    ).not.toContain('SENTINEL');
  });
});

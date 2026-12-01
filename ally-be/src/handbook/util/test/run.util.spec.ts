import { HandbookRunStatus as S } from '../../enum/handbook.enum';
import {
  canTransition,
  changeReason,
  diffSnapshots,
  estimateCost,
  mayStartNext,
  restoreGrade,
  RESUMABLE,
  sameSnapshot,
  SnapshotRow,
  suggestedCap,
  summarise,
  TERMINAL,
} from '../run.util';

const row = (
  id: string,
  cv: string | null,
  extra: Partial<SnapshotRow> = {},
): SnapshotRow => ({
  nodeId: id,
  parentId: 'p',
  type: cv === null ? 'section' : 'chapter',
  slug: id,
  title: id,
  position: 0,
  level: 'beginner',
  prerequisiteIds: [],
  chapterVersionId: cv,
  ...extra,
});

describe('handbook run state machine and money', () => {
  it('allows only the documented transitions', () => {
    expect(canTransition(S.PREVIEWED, S.RUNNING)).toBe(true);
    expect(canTransition(S.RUNNING, S.PAUSED_CAP)).toBe(true);
    expect(canTransition(S.RUNNING, S.HELD)).toBe(true);
    expect(canTransition(S.RUNNING, S.FAILED)).toBe(true);
    for (const s of RESUMABLE) expect(canTransition(s, S.RUNNING)).toBe(true);
    for (const s of TERMINAL) {
      for (const to of Object.values(S))
        expect(canTransition(s, to)).toBe(false);
    }
    expect(canTransition(S.DONE, S.RUNNING)).toBe(false); // a finished run is never re-run
    expect(canTransition(S.PREVIEWED, S.DONE)).toBe(false);
    expect(canTransition(S.HELD, S.CANCELLED)).toBe(true);
  });

  it('stops before a chapter once spent + in-flight reservations reach the cap', () => {
    expect(mayStartNext(0, 10, 0, 1)).toBe(true);
    expect(mayStartNext(9.5, 10, 0, 1)).toBe(true);
    expect(mayStartNext(10, 10, 0, 1)).toBe(false);
    expect(mayStartNext(8.5, 10, 2, 1)).toBe(false); // two chapters already being written
    expect(mayStartNext(1e6, null, 9, 9)).toBe(true); // no cap
  });

  it('estimates a range from the shared pricing table, zero for nothing to do', () => {
    const e = estimateCost({
      chaptersToWrite: 100,
      notesPerChapter: 10,
      outlineChapters: 100,
      outlineSections: 4,
      rewrites: 0,
      writeModel: 'gpt-5-mini',
      cheapModel: 'gpt-4o-mini',
    });
    expect(e.chapters).toBe(100);
    expect(e.lowUsd).toBeGreaterThan(0);
    expect(e.highUsd).toBeGreaterThan(e.lowUsd);
    const none = estimateCost({
      chaptersToWrite: 0,
      notesPerChapter: 0,
      outlineChapters: 0,
      outlineSections: 0,
      rewrites: 0,
      writeModel: 'gpt-5-mini',
      cheapModel: 'gpt-4o-mini',
    });
    expect(none).toEqual({ lowUsd: 0, highUsd: 0, chapters: 0 });
    expect(suggestedCap(3.2, 10)).toBe(10);
    expect(suggestedCap(12.1, 10)).toBe(16);
  });

  it('two snapshots of the same book are the same; any reader-visible change is not', () => {
    const a = [
      row('s', null),
      row('c1', 'v1'),
      row('c2', 'v2', { prerequisiteIds: ['c1'] }),
    ];
    expect(sameSnapshot(a, [...a].reverse())).toBe(true);
    expect(sameSnapshot(a, [a[0], row('c1', 'v9'), a[2]])).toBe(false);
    expect(
      sameSnapshot(a, [a[0], row('c1', 'v1', { title: 'New' }), a[2]]),
    ).toBe(false);
    expect(sameSnapshot(a, a.slice(0, 2))).toBe(false);
  });

  it('summarises added / updated / merged / removed chapters', () => {
    const prev = [
      row('c1', 'v1'),
      row('c2', 'v2'),
      row('c3', 'v3'),
      row('c4', 'v4'),
    ];
    const next = [row('c1', 'v1'), row('c2', 'v2b'), row('c5', 'v5')];
    const changes = diffSnapshots(prev, next, new Set(['c4']));
    expect(summarise(changes)).toEqual({
      added: 1,
      updated: 1,
      merged: 1,
      removed: 1,
    });
    expect(summarise(diffSnapshots(null, next))).toEqual({
      added: 3,
      updated: 0,
      merged: 0,
      removed: 0,
    });
  });

  it('grades a restore small when readers saw nearly the same text', () => {
    const text =
      'models learn patterns from many examples and improve over time with feedback';
    expect(restoreGrade(text, text + ' indeed')).toBe('small');
    expect(
      restoreGrade(
        text,
        'an entirely different chapter about something else altogether now',
      ),
    ).toBe('meaningful');
    expect(restoreGrade(text, null)).toBe('meaningful');
  });

  it('writes one plain reason line', () => {
    expect(changeReason(3, 0, false)).toBe('3 new key points');
    expect(changeReason(1, 2, false)).toBe(
      '1 new key point, 2 key points removed',
    );
    expect(changeReason(0, 0, true)).toBe('Rewritten in the new voice');
  });
});

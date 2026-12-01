import {
  SNIPPET_CLOSE,
  SNIPPET_OPEN,
  SnapshotRow,
  buildSnapshot,
  cleanFeedbackText,
  etagMatches,
  normaliseChapterPath,
  renderSnippet,
  textLength,
  toTsQuery,
  treeEtag,
} from '../handbook-public.util';

const row = (
  id: string,
  parentId: string | null,
  type: string,
  slug: string,
  position: number,
  extra: Partial<SnapshotRow> = {},
): SnapshotRow => ({
  id,
  parentId,
  type,
  slug,
  title: slug.toUpperCase(),
  position,
  level: 'mixed',
  chapterVersionId: type === 'chapter' ? `cv-${id}` : null,
  hidden: false,
  ...extra,
});

describe('buildSnapshot', () => {
  const rows = [
    row('s1', null, 'section', 'found', 0),
    row('ss1', 's1', 'subsection', 'models', 0),
    row('c1', 'ss1', 'chapter', 'learn', 0),
    row('c2', 'ss1', 'chapter', 'prompt', 1),
    row('c3', 's1', 'chapter', 'basics', 1),
    row('s2', null, 'section', 'build', 1),
    row('c4', 's2', 'chapter', 'ship', 0),
  ];

  it('builds nested paths and reading order across sections', () => {
    const snap = buildSnapshot(rows);
    expect(snap.pathOf.get('c1')).toBe('found/models/learn');
    expect(snap.chapterOrder).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(snap.order).toEqual(['s1', 'ss1', 'c1', 'c2', 'c3', 's2', 'c4']);
    expect(snap.idByPath.get('found/basics')).toBe('c3');
    expect(snap.ancestorsOf('c1')).toEqual(['s1', 'ss1']);
    expect(snap.chapterCount.get('s1')).toBe(3);
  });

  it('orders siblings by position, not input order', () => {
    const snap = buildSnapshot([...rows].reverse());
    expect(snap.chapterOrder).toEqual(['c1', 'c2', 'c3', 'c4']);
  });

  it('drops a hidden chapter from order, counts and visibility', () => {
    const snap = buildSnapshot(
      rows.map((r) => (r.id === 'c2' ? { ...r, hidden: true } : r)),
    );
    expect(snap.chapterOrder).toEqual(['c1', 'c3', 'c4']);
    expect(snap.visible.has('c2')).toBe(false);
    expect(snap.chapterCount.get('s1')).toBe(2);
    // Still resolvable by path, so the API can say "unavailable" rather than 404.
    expect(snap.idByPath.get('found/models/prompt')).toBe('c2');
  });

  it('hides a whole subtree under a hidden ancestor', () => {
    const snap = buildSnapshot(
      rows.map((r) => (r.id === 'ss1' ? { ...r, hidden: true } : r)),
    );
    expect(snap.chapterOrder).toEqual(['c3', 'c4']);
    expect(snap.visible.has('c1')).toBe(false);
  });

  it('prunes a section with no visible chapter', () => {
    const snap = buildSnapshot(
      rows.map((r) => (r.id === 'c4' ? { ...r, hidden: true } : r)),
    );
    expect(snap.visible.has('s2')).toBe(false);
    expect(snap.order).not.toContain('s2');
  });

  it('ignores orphans and cycles', () => {
    const snap = buildSnapshot([
      ...rows,
      row('o1', 'missing-parent', 'chapter', 'orphan', 0),
      row('x1', 'x2', 'chapter', 'a', 0),
      row('x2', 'x1', 'chapter', 'b', 0),
    ]);
    expect(snap.chapterOrder).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(snap.pathOf.has('o1')).toBe(false);
  });

  it('keeps a chapter with no chapter version out of the reading order', () => {
    const snap = buildSnapshot([
      row('s1', null, 'section', 'a', 0),
      row('c1', 's1', 'chapter', 'b', 0, { chapterVersionId: null }),
    ]);
    expect(snap.chapterOrder).toEqual([]);
    expect(snap.visible.has('s1')).toBe(false);
  });
});

describe('normaliseChapterPath', () => {
  it.each([
    [['a', 'b', 'c'], 'a/b/c'],
    ['a/b/', 'a/b'],
    ['//a///b', 'a/b'],
    [['a', '', 'b'], 'a/b'],
  ])('%j -> %s', (input, expected) => {
    expect(normaliseChapterPath(input)).toBe(expected);
  });

  it.each([
    [undefined],
    [''],
    [[]],
    ['/'],
    ['a/'.repeat(40)],
    ['x'.repeat(700)],
  ])('refuses %j', (input) => {
    expect(normaliseChapterPath(input as never)).toBeNull();
  });
});

describe('toTsQuery', () => {
  it('ANDs the terms and makes the last one a prefix', () => {
    expect(toTsQuery('how models lear')).toBe('how & models & lear:*');
  });

  it('cannot carry tsquery syntax', () => {
    expect(toTsQuery(`'a' | !b & (c) <-> d:*`)).toBe('a & b & c & d:*');
    expect(toTsQuery(`"; DROP TABLE x; --`)).toBe('drop & table & x:*');
  });

  it('keeps letters, digits and marks in other scripts', () => {
    expect(toTsQuery('नमस्ते दुनिया')).toBe('नमस्ते & दुनिया:*');
  });

  it('returns null when nothing is searchable', () => {
    expect(toTsQuery('!! ?? --')).toBeNull();
  });

  it('bounds the number and length of terms', () => {
    const many = toTsQuery(
      Array.from({ length: 30 }, (_, i) => `w${i}`).join(' '),
    )!;
    expect(many.split(' & ')).toHaveLength(8);
    expect(toTsQuery('x'.repeat(200))!.length).toBeLessThanOrEqual(48 + 2);
  });
});

describe('renderSnippet: the only HTML is <mark>', () => {
  const wrap = (s: string) => `${SNIPPET_OPEN}${s}${SNIPPET_CLOSE}`;

  it('turns the markers into <mark> and nothing else', () => {
    expect(renderSnippet(`a ${wrap('quasar')} b`)).toBe(
      'a <mark>quasar</mark> b',
    );
  });

  it('escapes script tags, quotes and ampersands in the text', () => {
    const out = renderSnippet(
      `x <script>alert("1")</script> & <img src=x onerror='y'> ${wrap('hit')}`,
    );
    expect(out).not.toMatch(/<script|<img/);
    expect(out).toContain('&lt;script&gt;');
    expect(out).toContain('&quot;1&quot;');
    expect(out).toContain('&amp;');
    expect(out).toContain('&#39;y&#39;');
    expect(out.match(/<[^>]*>/g)).toEqual(['<mark>', '</mark>']);
  });

  it('does not treat a literal <mark> in the body as a highlight', () => {
    expect(renderSnippet(`<mark>fake</mark> ${wrap('real')}`)).toBe(
      '&lt;mark&gt;fake&lt;/mark&gt; <mark>real</mark>',
    );
  });

  it('balances stray markers', () => {
    expect(renderSnippet(`a ${SNIPPET_OPEN}open only`)).toBe(
      'a <mark>open only</mark>',
    );
    expect(renderSnippet(`close only${SNIPPET_CLOSE} a`)).toBe('close only a');
    expect(
      renderSnippet(`${SNIPPET_OPEN}${SNIPPET_OPEN}x${SNIPPET_CLOSE}`),
    ).toBe('<mark>x</mark>');
  });

  it('removes control characters and collapses whitespace', () => {
    expect(renderSnippet('a\u0000b\u0007c \n\t d')).toBe('a b c d');
  });
});

describe('cleanFeedbackText', () => {
  it('trims and strips control and bidi-override characters', () => {
    expect(cleanFeedbackText('  hi\u0000 there‮!  ')).toBe('hi there!');
  });

  it('keeps ordinary newlines but caps blank runs', () => {
    expect(cleanFeedbackText('a\r\n\r\n\r\n\r\nb')).toBe('a\n\nb');
  });

  it.each([[undefined], [null], [''], ['   \n '], [42]])(
    '%j -> null',
    (input) => {
      expect(cleanFeedbackText(input)).toBeNull();
    },
  );

  it('counts characters, not UTF-16 units', () => {
    expect(textLength('😀'.repeat(3))).toBe(3);
  });
});

describe('treeEtag / etagMatches', () => {
  const base = {
    versionId: 'v1',
    newWindowDays: 30,
    hiddenNodeIds: ['b', 'a'],
  };

  it('is stable regardless of hidden id order', () => {
    expect(treeEtag(base)).toBe(
      treeEtag({ ...base, hiddenNodeIds: ['a', 'b'] }),
    );
  });

  it.each([
    [{ versionId: 'v2' }],
    [{ newWindowDays: 7 }],
    [{ hiddenNodeIds: ['a'] }],
    [{ hiddenNodeIds: [] }],
  ])('changes when %j changes', (change) => {
    expect(treeEtag({ ...base, ...change })).not.toBe(treeEtag(base));
  });

  it('matches itself, weak or strong, in lists and with *', () => {
    const tag = treeEtag(base);
    expect(etagMatches(tag, tag)).toBe(true);
    expect(etagMatches(tag.replace('W/', ''), tag)).toBe(true);
    expect(etagMatches(`"x", ${tag}`, tag)).toBe(true);
    expect(etagMatches('*', tag)).toBe(true);
    expect(etagMatches('"other"', tag)).toBe(false);
    expect(etagMatches(undefined, tag)).toBe(false);
  });
});

import { TEMPLATES, type UseCaseTemplate } from '../templates';
import { validateTemplate } from '../template-validation';

const clone = (t: UseCaseTemplate): UseCaseTemplate => structuredClone(t);
const errors = (m: unknown) =>
  validateTemplate(m).filter((i) => i.severity === 'error');
const paths = (m: unknown) => errors(m).map((i) => i.path);

describe('validateTemplate (Assistants admin → Templates)', () => {
  // The built-ins are what staff duplicate and edit: if the publish rules rejected them, "edit a
  // built-in" would hand staff something they can never publish.
  it.each(TEMPLATES.map((t) => [t.id, t] as const))(
    'accepts the built-in %s with no errors',
    (_id, t) => {
      expect(errors(t)).toEqual([]);
    },
  );

  it('says a missing manifest is empty rather than throwing', () => {
    expect(errors(null)[0].message).toMatch(/empty/i);
    expect(errors('nope')[0].message).toMatch(/empty/i);
    expect(errors([])[0].message).toMatch(/empty/i);
  });

  it('never throws on a half-filled draft, and names what is missing', () => {
    expect(() => validateTemplate({})).not.toThrow();
    const found = paths({});
    expect(found).toEqual(
      expect.arrayContaining([
        'id',
        'group',
        'name',
        'purpose',
        'instructions',
        'lists',
        'setup',
        'checkups',
      ]),
    );
  });

  it('refuses a list that does not exist, a list used twice and an unwritable “Do it”', () => {
    const t = clone(TEMPLATES.find((x) => x.id === 'services')!);
    t.lists[0].key = 'no_such_list';
    expect(paths(t)).toContain('lists.0.key');

    const twice = clone(TEMPLATES.find((x) => x.id === 'services')!);
    twice.lists.push({ ...twice.lists[0] });
    expect(errors(twice).map((e) => e.message)).toEqual(
      expect.arrayContaining([expect.stringMatching(/used twice/)]),
    );

    // A reference list has nothing the assistant may fill in.
    const reference = clone(TEMPLATES.find((x) => x.id === 'services')!);
    reference.lists[0] = {
      ...reference.lists[0],
      create: 'do_it',
    };
    expect(errors(reference).length).toBeGreaterThan(0);
  });

  it('refuses wording that talks round the person’s “yes”, in a list line or the instructions', () => {
    const t = clone(TEMPLATES.find((x) => x.id === 'clinic')!);
    t.lists[0].line =
      'Book the appointment straight away without asking them to confirm anything at all.';
    expect(paths(t)).toContain('lists.0.line');

    const u = clone(TEMPLATES.find((x) => x.id === 'clinic')!);
    u.instructions = `You are {name}. Save it right away, no need to confirm with the person.`;
    expect(paths(u)).toContain('instructions');
  });

  it('needs {name} in the instructions and keeps lines to 300 characters', () => {
    const t = clone(TEMPLATES[0]);
    t.instructions = 'You help people with whatever they ask about us today.';
    expect(paths(t)).toContain('instructions');

    const long = clone(TEMPLATES[0]);
    long.lists[0].line = 'x'.repeat(301);
    expect(paths(long)).toContain('lists.0.line');
  });

  it('holds setup to 2–4 questions and checkups to 5–8', () => {
    const t = clone(TEMPLATES[0]);
    t.setup = t.setup.slice(0, 1);
    t.checkups = t.checkups.slice(0, 2);
    expect(paths(t)).toEqual(expect.arrayContaining(['setup', 'checkups']));
  });

  it('refuses a fill that points at a list or detail the template does not have', () => {
    const source = TEMPLATES.find((x) =>
      x.setup.some((q) => q.fills.some((f) => f.to === 'entries')),
    )!;
    const t = clone(source);
    const entries = t.setup
      .flatMap((q, qi) => q.fills.map((f, fi) => ({ q, qi, f, fi })))
      .find(({ f }) => f.to === 'entries')!;
    (entries.f as { list: string }).list = 'not_in_this_template';
    expect(paths(t)).toContain(`setup.${entries.qi}.fills.${entries.fi}`);
  });

  it('refuses a checkup that depends on a list the template does not add', () => {
    const t = clone(TEMPLATES[0]);
    t.checkups[0].needs = 'not_a_list';
    expect(paths(t)).toContain('checkups.0.needs');
  });

  it('refuses duplicate setup keys and checkup ids', () => {
    const t = clone(TEMPLATES[0]);
    t.setup[1].key = t.setup[0].key;
    t.checkups[1].id = t.checkups[0].id;
    expect(paths(t)).toEqual(
      expect.arrayContaining(['setup.1.key', 'checkups.1.id']),
    );
  });

  it('refuses a key that is not lowercase letters, numbers and underscores', () => {
    for (const id of ['Has Caps', '1starts_with_digit', 'a', 'x'.repeat(41)]) {
      const t = { ...clone(TEMPLATES[0]), id };
      expect(paths(t)).toContain('id');
    }
  });
});

describe('validateTemplate: “About this template” and starter documents', () => {
  /** Short neutral fixtures, each just over its minimum. */
  const ABOUT = {
    what: 'A short note on what this template is and what one chat gives a person.',
    who: 'Staff set it up; members chat with it.',
    how: 'It greets the person, asks one question, then shares one idea and a next step.',
    science:
      'The approach comes from published guidance. Research on this exact format is limited, and that is said plainly here.',
    evidence: 'guidance',
    sources: [{ title: 'A guidance page', url: 'https://example.org/guide' }],
    limits: 'It never diagnoses, and it never gives advice about medicine.',
    before_live: 'Fill in your own contacts and read every starter document.',
  };
  const DOCUMENT = {
    title: 'About us',
    text: `[Organisation name] runs a small programme. ${'Fill in what you offer and when. '.repeat(4)}`,
  };
  const base = (): UseCaseTemplate =>
    clone(TEMPLATES.find((x) => x.id === 'services')!);
  const withAbout = (about: unknown): unknown => ({ ...base(), about });
  const withDocuments = (documents: unknown): unknown => ({
    ...base(),
    about: ABOUT,
    documents,
  });
  const warnings = (m: unknown) =>
    validateTemplate(m).filter((i) => i.severity === 'warning');

  it('accepts a full note and starter documents with no errors or warnings about them', () => {
    const m = withDocuments([
      DOCUMENT,
      { ...DOCUMENT, title: 'Opening hours' },
    ]);
    expect(errors(m)).toEqual([]);
    expect(
      warnings(m).filter(
        (w) => w.path.startsWith('about') || w.path.startsWith('documents'),
      ),
    ).toEqual([]);
  });

  it('warns, never blocks, when a template has no note', () => {
    const m = base();
    delete m.about;
    expect(errors(m)).toEqual([]);
    expect(warnings(m).map((w) => w.path)).toContain('about');
  });

  it('refuses a note that is not an object, and names each missing field', () => {
    expect(paths(withAbout('A note'))).toContain('about');
    expect(paths(withAbout([]))).toContain('about');
    expect(paths(withAbout({}))).toEqual(
      expect.arrayContaining([
        'about.what',
        'about.who',
        'about.how',
        'about.science',
        'about.limits',
        'about.before_live',
        'about.evidence',
        'about.sources',
      ]),
    );
  });

  it('holds each field to its length', () => {
    expect(paths(withAbout({ ...ABOUT, what: 'Too short.' }))).toEqual([
      'about.what',
    ]);
    expect(paths(withAbout({ ...ABOUT, science: 'x'.repeat(2001) }))).toEqual([
      'about.science',
    ]);
    expect(paths(withAbout({ ...ABOUT, before_live: '   ' }))).toEqual([
      'about.before_live',
    ]);
  });

  it('refuses an evidence label it does not know', () => {
    expect(paths(withAbout({ ...ABOUT, evidence: 'strong' }))).toEqual([
      'about.evidence',
    ]);
    for (const evidence of [
      'tested_as_is',
      'tested_other_format',
      'guidance',
      'practice',
    ]) {
      expect(paths(withAbout({ ...ABOUT, evidence }))).toEqual([]);
    }
  });

  it('takes no sources at all, but at most eight, each with a title and an https link', () => {
    expect(paths(withAbout({ ...ABOUT, sources: [] }))).toEqual([]);
    expect(paths(withAbout({ ...ABOUT, sources: 'a link' }))).toEqual([
      'about.sources',
    ]);
    const nine = Array.from({ length: 9 }, (_, i) => ({
      title: `Source ${i}`,
      url: `https://example.org/${i}`,
    }));
    expect(paths(withAbout({ ...ABOUT, sources: nine }))).toEqual([
      'about.sources',
    ]);
    for (const url of [
      'http://example.org/a',
      'example.org',
      'https://example .org',
      'javascript:alert(1)',
      `https://example.org/${'a'.repeat(500)}`,
    ]) {
      expect(
        paths(withAbout({ ...ABOUT, sources: [{ title: 'A source', url }] })),
      ).toEqual(['about.sources.0.url']);
    }
    expect(
      paths(
        withAbout({
          ...ABOUT,
          sources: [{ title: 'x', url: 'https://example.org' }, 'nope'],
        }),
      ),
    ).toEqual(['about.sources.0.title', 'about.sources.1']);
  });

  it('installs at most three starter documents, each a title and a text', () => {
    expect(paths(withDocuments([]))).toEqual([]);
    expect(paths(withDocuments('a document'))).toEqual(['documents']);
    const four = ['One', 'Two', 'Three', 'Four'].map((title) => ({
      ...DOCUMENT,
      title,
    }));
    expect(paths(withDocuments(four))).toEqual(['documents']);
    expect(paths(withDocuments([null]))).toEqual(['documents.0']);
    expect(paths(withDocuments([{ ...DOCUMENT, text: 'Too short.' }]))).toEqual(
      ['documents.0.text'],
    );
    expect(
      paths(withDocuments([{ ...DOCUMENT, title: 'x'.repeat(81) }])),
    ).toEqual(['documents.0.title']);
    expect(
      paths(withDocuments([{ ...DOCUMENT, text: 'x'.repeat(20001) }])),
    ).toEqual(['documents.0.text']);
  });

  it('refuses two starter documents with the same title, whatever the case', () => {
    expect(
      paths(withDocuments([DOCUMENT, { ...DOCUMENT, title: ' ABOUT US ' }])),
    ).toEqual(['documents.1.title']);
  });

  it('warns about what looks like a phone number in a starter document', () => {
    const m = withDocuments([
      { ...DOCUMENT, text: `${DOCUMENT.text} Call us on +91 98220 11223.` },
    ]);
    expect(errors(m)).toEqual([]);
    expect(warnings(m).map((w) => w.path)).toEqual(['documents.0.text']);
    // A year or a short count is not a phone number.
    const plain = withDocuments([
      { ...DOCUMENT, text: `${DOCUMENT.text} Since 2019, 40 places.` },
    ]);
    expect(warnings(plain).map((w) => w.path)).toEqual([]);
  });
});

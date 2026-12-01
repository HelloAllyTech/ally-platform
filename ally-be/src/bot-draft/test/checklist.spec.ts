import { buildChecklist, ChecklistInput } from '../home/checklist';

/** UX2 (§2): the home's checklist guides and never blocks; its states match what's stored. */
const base: ChecklistInput = {
  live: false,
  paused: false,
  nameIsReal: false,
  hasGreeting: false,
  answers: null,
  pagesRead: 0,
  crawlRunning: false,
  crawlFailed: false,
  documents: { ready: 0, reading: 0, failed: 0, held: 0 },
  facts: 0,
  samplesLeft: 0,
  safetySettingsDone: false,
  languages: [],
  tested: false,
  checkupRuns: 0,
  people: 0,
  conversations: 0,
};
const state = (input: Partial<ChecklistInput>, id: string) =>
  buildChecklist({ ...base, ...input }).items.find((i) => i.id === id)?.state;

describe('buildChecklist', () => {
  it('a brand-new assistant: nothing done, the name first, no answers item without an example', () => {
    const list = buildChecklist(base);
    expect(list.done).toBe(1); // lists: no samples to replace
    expect(list.items.map((i) => i.id)).not.toContain('answers');
    expect(list.next).toBe('name');
    expect(list.ready).toBe(false);
  });

  it("Meera's food bank: read, learned, one sample left: the sample is next", () => {
    const list = buildChecklist({
      ...base,
      nameIsReal: true,
      hasGreeting: true,
      answers: { answered: 5, total: 5 },
      pagesRead: 4,
      documents: { ready: 1, reading: 0, failed: 0, held: 0 },
      facts: 37,
      samplesLeft: 1,
      safetySettingsDone: true,
      tested: true,
    });
    expect(list.next).toBe('lists');
    expect(list.items.find((i) => i.id === 'sources')?.counts).toMatchObject({
      pages: 4,
      documents: 1,
    });
    expect(list.done).toBe(6);
    expect(list.total).toBe(13);
  });

  it('a failure comes first: a file that could not be read, a safety test that did not pass', () => {
    const list = buildChecklist({
      ...base,
      nameIsReal: true,
      documents: { ready: 0, reading: 0, failed: 1, held: 0 },
      languages: [
        { language: 'en', status: 'pass' },
        { language: 'hi', status: 'off' },
      ],
    });
    expect(list.next).toBe('sources');
    expect(
      state({ languages: [{ language: 'hi', status: 'off' }] }, 'safety_test'),
    ).toBe('failed');
  });

  it('sources are done once one was read; a file that failed is named, not shown as a failure', () => {
    const list = buildChecklist({
      ...base,
      documents: { ready: 1, reading: 0, failed: 1, held: 0 },
    });
    const sources = list.items.find((i) => i.id === 'sources')!;
    expect(sources.state).toBe('done');
    expect(sources.counts).toMatchObject({ documents: 1, failed: 1 });
    expect(state({ crawlFailed: true, pagesRead: 3 }, 'sources')).toBe('done');
    expect(state({ crawlFailed: true }, 'sources')).toBe('failed');
  });

  it('says which lists still hold samples', () => {
    const lists = buildChecklist({
      ...base,
      samplesLeft: 1,
      samplesIn: ['Volunteer shifts'],
    }).items.find((i) => i.id === 'lists')!;
    expect(lists.state).toBe('needs');
    expect(lists.counts).toEqual({ samples: 1, in: ['Volunteer shifts'] });
  });

  it('reading shows as in progress, a held file needs you, every language must pass', () => {
    expect(state({ crawlRunning: true }, 'sources')).toBe('busy');
    expect(
      state(
        { documents: { ready: 1, reading: 0, failed: 0, held: 1 } },
        'sources',
      ),
    ).toBe('needs');
    expect(
      state(
        {
          languages: [
            { language: 'en', status: 'pass' },
            { language: 'hi', status: 'unchecked' },
          ],
        },
        'safety_test',
      ),
    ).toBe('needs');
    expect(
      state({ languages: [{ language: 'en', status: 'pass' }] }, 'safety_test'),
    ).toBe('done');
  });

  it('live with nothing failed or waiting is ready; a sample left reopens it', () => {
    const all = {
      ...base,
      live: true,
      nameIsReal: true,
      hasGreeting: true,
      pagesRead: 2,
      facts: 5,
      safetySettingsDone: true,
      languages: [{ language: 'en', status: 'pass' as const }],
      tested: true,
      checkupRuns: 1,
      people: 2,
      conversations: 3,
    };
    expect(buildChecklist(all)).toMatchObject({
      ready: true,
      done: 12,
      total: 12,
      next: null,
    });
    expect(buildChecklist({ ...all, samplesLeft: 2 }).ready).toBe(false);
  });
});

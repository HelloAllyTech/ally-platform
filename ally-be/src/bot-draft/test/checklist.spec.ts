import { withHelpline } from '../home/checklist.service';
import {
  buildChecklist,
  checklistSummary,
  ChecklistInput,
} from '../home/checklist';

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
  safetySettings: {
    done: 0,
    total: 4,
    missing: ['audience_age', 'human_contact', 'purpose', 'safety_terms'],
  },
  languages: [],
  tested: false,
  commonQuestionsRun: false,
  learnedChecked: false,
  shared: false,
  people: 0,
  conversations: 0,
};
const allSafe = { done: 4, total: 4, missing: [] };
const item = (input: Partial<ChecklistInput>, id: string) =>
  buildChecklist({ ...base, ...input }).items.find((i) => i.id === id)!;
const state = (input: Partial<ChecklistInput>, id: string) =>
  item(input, id).state;

describe('buildChecklist', () => {
  it('a brand-new assistant: nothing done, no answers item without an example', () => {
    const list = buildChecklist(base);
    expect(list.done).toBe(1); // lists: no samples to replace
    expect(list.items.map((i) => i.id)).not.toContain('answers');
    // UX3: safety comes before the rest (brief: failed → paused or nobody → safety → the rest).
    expect(list.next).toBe('safety');
    expect(buildChecklist({ ...base, safetySettings: allSafe }).next).toBe(
      'safety_test',
    );
    expect(
      buildChecklist({
        ...base,
        safetySettings: allSafe,
        languages: [{ language: 'en', status: 'pass' }],
      }).next,
    ).toBe('name');
    expect(list.ready).toBe(false);
  });

  it("Meera's food bank: read, learned, one sample left: the safety test, then the sample", () => {
    const list = buildChecklist({
      ...base,
      nameIsReal: true,
      hasGreeting: true,
      answers: { answered: 5, total: 5 },
      pagesRead: 4,
      documents: { ready: 1, reading: 0, failed: 0, held: 0 },
      facts: 37,
      samplesLeft: 1,
      safetySettings: allSafe,
      learnedChecked: true,
      tested: true,
    });
    expect(list.next).toBe('safety_test');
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

  it('U1, U6: sources read with one that failed are done with a note, a website named as a website', () => {
    const list = buildChecklist({
      ...base,
      documents: { ready: 9, reading: 0, failed: 1, held: 0 },
    });
    const sources = list.items.find((i) => i.id === 'sources')!;
    expect(sources.state).toBe('noted');
    expect(sources.counts).toMatchObject({
      documents: 9,
      failed: 1,
      websiteFailed: 0,
    });
    // Counted as done, and never the next step.
    expect(list.done).toBe(2);
    expect(list.next).not.toBe('sources');
    const site = item(
      {
        crawlFailed: true,
        documents: { ready: 1, reading: 0, failed: 0, held: 0 },
      },
      'sources',
    );
    expect(site.state).toBe('noted');
    expect(site.counts).toMatchObject({
      documents: 1,
      failed: 0,
      websiteFailed: 1,
    });
    expect(state({ crawlFailed: true, pagesRead: 3 }, 'sources')).toBe('noted');
    expect(state({ pagesRead: 3 }, 'sources')).toBe('done');
    // Red only when nothing could be read.
    expect(state({ crawlFailed: true }, 'sources')).toBe('failed');
  });

  it('U2: skipped answers are done with a note, never the next step', () => {
    const list = buildChecklist({
      ...base,
      safetySettings: allSafe,
      languages: [{ language: 'en', status: 'pass' }],
      nameIsReal: true,
      hasGreeting: true,
      answers: { answered: 1, total: 4 },
    });
    const answers = list.items.find((i) => i.id === 'answers')!;
    expect(answers.state).toBe('noted');
    expect(answers.counts).toEqual({ answered: 1, total: 4, skipped: 3 });
    expect(list.next).not.toBe('answers');
    expect(state({ answers: { answered: 4, total: 4 } }, 'answers')).toBe(
      'done',
    );
  });

  it('U9: safety settings say how many of the four are done and which is missing', () => {
    const partly = item(
      {
        safetySettings: { done: 3, total: 4, missing: ['safety_terms'] },
      },
      'safety',
    );
    expect(partly.state).toBe('needs');
    expect(partly.counts).toEqual({
      done: 3,
      total: 4,
      missing: ['safety_terms'],
    });
    expect(state({}, 'safety')).toBe('todo');
    expect(state({ safetySettings: allSafe }, 'safety')).toBe('done');
  });

  it('U16: what it learned ticks on "Looks right", not because facts exist', () => {
    expect(state({ facts: 31, pagesRead: 2 }, 'learned')).toBe('todo');
    expect(item({ facts: 31 }, 'learned').counts).toEqual({ facts: 31 });
    expect(state({ facts: 31, learnedChecked: true }, 'learned')).toBe('done');
    expect(state({ pagesRead: 2 }, 'learned')).toBe('busy');
  });

  it('U4: each test ticks only its own item', () => {
    // The safety test passing changes only the safety test.
    const safetyOnly = buildChecklist({
      ...base,
      languages: [{ language: 'en', status: 'pass' }],
    });
    const of = (id: string) => safetyOnly.items.find((i) => i.id === id)!.state;
    expect(of('safety_test')).toBe('done');
    expect(of('try_it')).toBe('todo');
    expect(of('common_questions')).toBe('todo');
    expect(state({ tested: true }, 'try_it')).toBe('done');
    expect(state({ tested: true }, 'common_questions')).toBe('todo');
    expect(state({ commonQuestionsRun: true }, 'common_questions')).toBe(
      'done',
    );
    expect(state({ commonQuestionsRun: true }, 'try_it')).toBe('todo');
  });

  it('FIX-14DEC 4: Try it ticks once real people have chatted, not only on the owner trying', () => {
    expect(state({ conversations: 7 }, 'try_it')).toBe('done');
    expect(state({ conversations: 0 }, 'try_it')).toBe('todo');
  });

  it('U5: sharing the link ticks on the owner sharing it, not only on a chat', () => {
    expect(state({ shared: true }, 'share')).toBe('done');
    expect(state({ shared: true }, 'first_chat')).toBe('todo');
    expect(state({ conversations: 1 }, 'share')).toBe('done');
    expect(state({}, 'share')).toBe('todo');
  });

  it('U3: NEXT is what stops people: paused, then nobody can chat, then safety', () => {
    const later = {
      ...base,
      nameIsReal: true,
      hasGreeting: true,
      answers: { answered: 1, total: 4 },
      pagesRead: 2,
      facts: 5,
      learnedChecked: true,
      samplesLeft: 1,
      safetySettings: allSafe,
      languages: [{ language: 'en', status: 'pass' as const }],
    };
    // On with nobody invited: who can use it, not the sample or the answers.
    expect(buildChecklist({ ...later, live: true }).next).toBe('who');
    // Paused: turn it on.
    expect(buildChecklist({ ...later, paused: true, people: 1 }).next).toBe(
      'turn_on',
    );
    // A language not tested yet comes before a sample.
    expect(
      buildChecklist({
        ...later,
        live: true,
        people: 1,
        languages: [
          { language: 'en', status: 'pass' },
          { language: 'hi', status: 'unchecked' },
        ],
      }).next,
    ).toBe('safety_test');
    // A failure still comes first.
    expect(
      buildChecklist({
        ...later,
        paused: true,
        pagesRead: 0,
        crawlFailed: true,
      }).next,
    ).toBe('sources');
    // Otherwise the first that needs you, then the first not started.
    expect(buildChecklist({ ...later, live: true, people: 1 }).next).toBe(
      'lists',
    );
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
      learnedChecked: true,
      safetySettings: allSafe,
      languages: [{ language: 'en', status: 'pass' as const }],
      tested: true,
      commonQuestionsRun: true,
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
    // FX1 N32 (TF2): never "Ready" while nobody can chat.
    expect(buildChecklist({ ...all, people: 0 }).ready).toBe(false);
    // A note doesn't stop it being ready.
    expect(
      buildChecklist({
        ...all,
        crawlFailed: true,
        answers: { answered: 2, total: 4 },
      }),
    ).toMatchObject({ ready: true, done: 13, total: 13, next: null });
  });

  it('U12, U14: the list card summary names the first problem, never a done item', () => {
    const failed = checklistSummary(
      buildChecklist({ ...base, crawlFailed: true }),
    );
    expect(failed.problem?.id).toBe('sources');
    expect(failed.problem?.state).toBe('failed');
    const noted = checklistSummary(
      buildChecklist({
        ...base,
        pagesRead: 2,
        documents: { ready: 0, reading: 0, failed: 1, held: 0 },
      }),
    );
    expect(noted.problem?.state).toBe('noted');
    const fine = checklistSummary(buildChecklist({ ...base, pagesRead: 2 }));
    expect(fine).toMatchObject({ problem: null, total: 12 });
  });
});

describe('a helpline waiting for confirmation (FX1 S4)', () => {
  it('is the first safety setting still to do, only while one waits', () => {
    const settings = { done: 3, total: 4, missing: ['safety_terms'] };
    expect(withHelpline(settings, true)).toEqual({
      done: 3,
      total: 5,
      missing: ['helpline', 'safety_terms'],
    });
    expect(withHelpline(settings, false)).toBe(settings);
  });
});

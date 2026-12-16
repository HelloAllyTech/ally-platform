import {
  endUserNames,
  HubPrivacyFence,
  scrubNames,
} from '../privacy/hub-privacy-fence';

/**
 * The Hub's data fence (12-16): no end user's personal data reaches a model. The cases are
 * invented, shaped like what prod held (an end user's work email in a Roadmap idea, a team
 * member's test account, a roleplay character's name).
 */
const ROWS = [
  // End users (a customer's domain, webmail).
  { name: 'Meera Kulkarni', email: '[email]' },
  { name: 'Rahul Dev Sharma', email: '[email]' },
  // A team member, with a second account outside the team domain: still the team's.
  { name: 'Gauri Lokhande', email: '[email]' },
  { name: 'Gauri Lokhande', email: '[email]' },
  // Too short or one word: never a name to match.
  { name: 'Ira', email: '[email]' },
  { name: 'Al Bo', email: '[email]' },
  { name: null, email: '[email]' },
];

function fence(rows = ROWS) {
  const db = { query: jest.fn(async () => rows) };
  return { f: new HubPrivacyFence(db as never), db };
}

describe('Hub privacy fence performance repro', () => {
  it('scrubs a run-sized megabyte of text within the 2 second budget while still removing the sensitive name', async () => {
    const rows = Array.from({ length: 100_000 }, (_, i) => ({
      name: `Learner${i} Surname${i}`,
      email: `l${i}@customer-org.org`,
    }));
    const { f } = fence([...rows, ...ROWS]);
    await f.ready();
    const note =
      'Counsellors lose practice work when the network drops; Meera Kulkarni says the offline mode should save drafts. ';
    const text = note.repeat(Math.ceil(1_000_000 / note.length));

    const started = Date.now();
    const out = f.scrub(text);
    const ms = Date.now() - started;

    expect(out).toContain('[person] says the offline mode should save drafts.');
    expect(ms).toBeLessThan(2000);
  });
});

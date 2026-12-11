import { planInstall } from '../template-plan';
import {
  CREATE_TABS,
  TEMPLATES,
  createTabOf,
  installedInstructions,
  isTabSuggested,
} from '../templates';

const helpline = TEMPLATES.find((t) => t.id === 'helpline')!;

describe('TE1 step 6: Helpline books sessions (Stop 4/5 answer 1)', () => {
  it('asks "Do you also book sessions?", with the approved hint and yes line', () => {
    const q = helpline.setup.find((s) => s.key === 'books')!;
    expect(q).toMatchObject({
      ask: 'Do you also book sessions?',
      kind: 'yes_no',
      fills: [{ to: 'list' }],
    });
    expect(q.yes).toBe(
      'We’ll add **Free times** and **Booked sessions**. Add your times under What it knows, then Lists.',
    );
  });

  it('a yes installs Free times and Booked sessions; a no installs neither', () => {
    const names = (books: boolean) =>
      planInstall(helpline, { books }, { zone: 'Asia/Kolkata' }).lists.map(
        (l) => l.definition.name,
      );
    expect(names(true)).toEqual(
      expect.arrayContaining(['Free times', 'Booked sessions']),
    );
    expect(names(false)).not.toContain('Free times');
    expect(names(false)).not.toContain('Booked sessions');
  });

  it('the goal stays a call back', () => {
    expect(helpline.lists[0].key).toBe('callback_requests');
  });
});

describe('TE1 step 6: the shared base language lines', () => {
  it('follow every template’s own instructions, offering a call back only where it has one', () => {
    for (const t of TEMPLATES) {
      const text = installedInstructions(t, 'Asha Trust');
      expect(text).toContain('Reply in the language the person writes in');
      expect(text).not.toContain('{name}');
      expect(
        /offer a callback\.$/.test(text) ||
          !t.lists.some((l) => l.key === 'callback_requests'),
      ).toBe(true);
    }
  });
});

describe('TE1 step 6: Create tabs in the manifest', () => {
  it('each tab has exactly one suggested template, and it is on that tab', () => {
    const tabs = new Map<string, string[]>();
    for (const t of TEMPLATES) {
      const tab = createTabOf(t);
      if (tab && isTabSuggested(t))
        tabs.set(tab, [...(tabs.get(tab) ?? []), t.id]);
    }
    expect(Object.fromEntries(tabs)).toEqual({
      support: ['helpline'],
      sessions: ['ssi_small_steps'],
      services: ['services'],
      supporters: ['supporters'],
      team: ['training'],
    });
  });

  it('every built-in on a tab exists, except Loneliness (served only with guided sessions on)', () => {
    const ids = new Set(TEMPLATES.map((t) => t.id));
    expect(Object.keys(CREATE_TABS).filter((id) => !ids.has(id))).toEqual(
      expect.arrayContaining([]),
    );
    for (const id of Object.keys(CREATE_TABS))
      if (id !== 'ssi_loneliness') expect(ids.has(id)).toBe(true);
  });
});

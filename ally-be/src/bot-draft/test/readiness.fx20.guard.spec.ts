import { buildChecklist, ChecklistInput, isDone } from '../home/checklist';
import { listReadiness } from '../../chatbot/lists/list-purpose';

/**
 * FX20 D4 guard (T20-6, T20-12, D-18): one readiness rule. On a scripted setup with one list the
 * bot can't use, the Lists item, "N left to do", the Turn on button and `ready` all agree; with
 * the list fixed, they all agree the other way. The part list's ✓ and the Copilot read this same
 * checklist (web `partRows`, AF1's Copilot status), so a list can't be ✓ here and "can't use" there.
 */
const setup: ChecklistInput = {
  live: false,
  paused: false,
  nameIsReal: true,
  hasGreeting: true,
  answers: null,
  pagesRead: 3,
  crawlRunning: false,
  crawlFailed: false,
  documents: { ready: 1, reading: 0, failed: 0, held: 0 },
  facts: 4,
  samplesLeft: 0,
  safetySettings: { done: 4, total: 4, missing: [] },
  languages: [{ language: 'en', status: 'pass' }],
  tested: true,
  // Optional items left undone: they must not hide Turn on (T20-12).
  commonQuestionsRun: false,
  learnedChecked: false,
  shared: false,
  people: 0,
  conversations: 0,
};

const registrations = {
  key: 'registrations',
  agent_read: true,
  agent_write: true,
  fields: [{ agent_write: true }],
};
const shelfDefault = { find: 'do_it', create: 'never', update: 'never' };
const switchedOn = { find: 'do_it', create: 'do_it', update: 'do_it' };

const leftToDo = (input: ChecklistInput) =>
  buildChecklist(input).items.filter((i) => !isDone(i.state)).length;

describe('one readiness rule (FX20 D4)', () => {
  it('a list the bot fills, with Add and Change off, is not ready', () => {
    expect(listReadiness(registrations, shelfDefault)).toBe('cant_do_its_job');
    expect(listReadiness(registrations, switchedOn)).toBe('ready');
    expect(listReadiness({ ...registrations, fields: [] }, switchedOn)).toBe(
      'no_fields',
    );
    expect(
      listReadiness(
        { key: 'faq', agent_read: true, agent_write: false, fields: [{}] },
        { find: 'never', create: 'never', update: 'never' },
      ),
    ).toBe('cant_do_its_job');
  });

  it('with one unusable list, every reader says not done', () => {
    const input = { ...setup, unusableLists: ['Registrations'] };
    const list = buildChecklist(input);
    const lists = list.items.find((i) => i.id === 'lists')!;
    expect(lists.state).toBe('needs');
    expect(lists.counts).toMatchObject({ unusable: ['Registrations'] });
    expect(list.canTurnOn).toBe(false);
    expect(list.next).not.toBe('turn_on');
    expect(leftToDo(input)).toBe(leftToDo(setup) + 1);
  });

  it('with the list usable, the Turn on button shows though optional items are left', () => {
    const list = buildChecklist({ ...setup, unusableLists: [] });
    expect(list.items.find((i) => i.id === 'lists')!.state).toBe('done');
    expect(list.canTurnOn).toBe(true);
    expect(list.items.find((i) => i.id === 'turn_on')!.state).toBe('todo');
  });

  it('never offers Turn on while a safety item is open or failed', () => {
    expect(
      buildChecklist({
        ...setup,
        safetySettings: { done: 3, total: 4, missing: ['purpose'] },
      }).canTurnOn,
    ).toBe(false);
    expect(
      buildChecklist({
        ...setup,
        languages: [{ language: 'en', status: 'off' }],
      }).canTurnOn,
    ).toBe(false);
    expect(buildChecklist({ ...setup, live: true }).canTurnOn).toBe(false);
  });
});

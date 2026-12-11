import {
  availableConfigFields,
  CONFIG_FIELDS,
  type ConfigFieldDef,
} from '../../config/config-fields';
import { familyOf, LEVER_MERGES } from '../../config/lever-merges';
import { leverForField } from '../lever-catalogue';
import {
  LEVER_GROUP_INFO,
  leverGroupOf,
  leverGroupViews,
} from '../lever-groups';
import { LEVER_GROUPS } from '../lever.types';

/** Every field the registry serves with every platform switch on. */
const SERVED = availableConfigFields({
  sessions: true,
  sessionCrisis: true,
  sessionResults: true,
  sessionCheckIn: true,
  practiceStep: true,
});

describe('the form’s eight groups', () => {
  it('names each group once, in catalogue order, with a question', () => {
    const views = leverGroupViews();
    expect(views.map((g) => g.id)).toEqual([...LEVER_GROUPS]);
    expect(Object.keys(LEVER_GROUP_INFO).sort()).toEqual(
      [...LEVER_GROUPS].sort(),
    );
    for (const view of views) {
      expect([view.id, view.label.trim().length > 0]).toEqual([view.id, true]);
      expect([view.id, view.question]).toEqual([
        view.id,
        expect.stringMatching(/^[A-Z].*\?$/),
      ]);
    }
    expect(new Set(views.map((g) => g.label)).size).toBe(views.length);
  });

  it('serves every field the registry offers, including those behind a switch', () => {
    expect(SERVED.map((f) => f.name)).toEqual(
      expect.arrayContaining(['session', 'alwaysRead']),
    );
  });

  it('maps every field the registry serves to exactly one group, through the lever that owns it', () => {
    for (const field of SERVED) {
      const main = familyOf(field.name)?.main ?? field.name;
      // Owned by a lever: never the fallback.
      const lever = leverForField(main);
      expect([field.name, Boolean(lever)]).toEqual([field.name, true]);
      // One answer: the merge's main field and the field's own catalogue entry agree.
      expect([field.name, leverForField(field.name)?.group]).toEqual([
        field.name,
        lever!.group,
      ]);
      const group = leverGroupOf(field);
      expect([field.name, group]).toEqual([field.name, lever!.group]);
      expect(LEVER_GROUPS).toContain(group);
    }
  });

  it('puts every part of a merged lever in its lever’s group', () => {
    for (const merge of LEVER_MERGES) {
      const main = CONFIG_FIELDS.find((f) => f.name === merge.main)!;
      for (const part of merge.fields) {
        const def = CONFIG_FIELDS.find((f) => f.name === part)!;
        expect([part, leverGroupOf(def)]).toEqual([part, leverGroupOf(main)]);
      }
    }
  });

  it('keeps the group of the entry a field was cut from', () => {
    const topics = CONFIG_FIELDS.find((f) => f.name === 'topics')!;
    expect(leverForField('topics')).toBeNull();
    expect(leverGroupOf(topics)).toBe('answers');
  });

  it('falls back to the group nearest its registry group for a field no lever owns', () => {
    const unknown = (group: ConfigFieldDef['group']) =>
      leverGroupOf({ name: 'notInTheCatalogue', group });
    expect(unknown('personality')).toBe('about');
    expect(unknown('answering')).toBe('answers');
    expect(unknown('knowledge')).toBe('knowledge');
    expect(unknown('safety')).toBe('safety_privacy');
    expect(unknown('channels')).toBe('channels');
    expect(unknown('settings')).toBe('running');
  });

  it('files a few fields where a builder looks for them, not where the registry put them', () => {
    const groupOf = (name: string) =>
      leverGroupOf(CONFIG_FIELDS.find((f) => f.name === name)!);
    expect(groupOf('purpose')).toBe('answers');
    expect(groupOf('prechat')).toBe('conversations');
    expect(groupOf('handover')).toBe('actions');
    expect(groupOf('memory')).toBe('safety_privacy');
    expect(groupOf('retrieval')).toBe('knowledge');
    expect(groupOf('model')).toBe('running');
  });
});

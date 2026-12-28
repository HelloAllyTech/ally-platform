import { DEFAULT_WHATSAPP_SETTINGS } from '../../whatsapp/type/whatsapp-settings.type';
import {
  availableConfigFields,
  CONFIG_FIELDS,
  configField,
  labelNow,
} from '../config/config-fields';
import { familyOf, LEVER_MERGES, mergeFor } from '../config/lever-merges';
import { LEVER_CATALOGUE } from '../levers/lever-catalogue';
import { isLever, isRetired, type Lever } from '../levers/lever.types';

const ctx = {
  live: false,
  platformRetrieval: DEFAULT_WHATSAPP_SETTINGS.retrieval,
};

/** The catalogue's live lever written through a registry field. */
const leverWrittenBy = (field: string): Readonly<Lever> | undefined =>
  LEVER_CATALOGUE.filter(isLever).find(
    (entry) => entry.status.kind === 'live' && entry.status.fields[0] === field,
  ) as Readonly<Lever> | undefined;

describe('lever merges agree with the lever catalogue (Good Bots phase 1)', () => {
  it.each(LEVER_MERGES.map((merge) => [merge.main, merge]))(
    '%s is the lever the catalogue names, with the fields it says merged into it',
    (_main, merge) => {
      const lever = leverWrittenBy(merge.main)!;
      expect(lever).toBeDefined();
      expect(configField(merge.main)!.label).toBe(lever.label);
      const absorbed = LEVER_CATALOGUE.filter(isRetired).flatMap((entry) =>
        entry.status.kind === 'merged_into' && entry.status.into === lever.key
          ? entry.status.fields
          : [],
      );
      expect(merge.fields.slice(1).sort()).toEqual([...absorbed].sort());
    },
  );

  it.each(LEVER_MERGES.map((merge) => [merge.main, merge]))(
    '%s reads in the shape the catalogue gives its value',
    (_main, merge) => {
      const lever = leverWrittenBy(merge.main)!;
      const value = merge.compose({}, ctx);
      switch (lever.value.kind) {
        case 'parts':
          // The chat page look stays the page's own stored value, read-only.
          if (merge.main === 'pageLook') break;
          expect(Object.keys(value as object).sort()).toEqual(
            Object.keys(lever.value.parts).sort(),
          );
          for (const part of merge.form ?? []) {
            expect(Object.keys(lever.value.parts)).toContain(part.key);
          }
          break;
        case 'choice':
          expect([...lever.value.values, 'custom', null]).toContain(value);
          break;
        case 'list':
          expect(Array.isArray(value)).toBe(true);
          break;
      }
    },
  );

  it('retires every field a lever took in, and nothing else', () => {
    for (const field of CONFIG_FIELDS) {
      const family = familyOf(field.name);
      if (field.retired && 'into' in field.retired) {
        expect(family?.main).toBe(field.retired.into);
        const entry = LEVER_CATALOGUE.filter(isRetired).find((e) =>
          e.status.fields.includes(field.name),
        );
        expect(entry?.status).toMatchObject({ kind: 'merged_into' });
      } else if (field.retired) {
        const entry = LEVER_CATALOGUE.filter(isRetired).find((e) =>
          e.status.fields.includes(field.name),
        );
        expect(entry?.status).toMatchObject({ kind: 'cut' });
      } else if (family && family.main !== field.name) {
        throw new Error(
          `${field.name} is a part of ${family.main} but not retired`,
        );
      }
    }
    expect(availableConfigFields().some((f) => f.retired)).toBe(false);
  });

  it('labels a History row on a retired field with the lever it moved into', () => {
    expect(labelNow('assistantName', 'Name it uses in chat')).toBe('Name');
    expect(labelNow('retentionDays', 'How long chats are kept')).toBe(
      'What it keeps',
    );
    expect(labelNow('whatsappAccess', 'Who can chat on WhatsApp')).toBe(
      'Who can chat',
    );
    // A cut field and a field that is still its own keep the label they were recorded with.
    expect(labelNow('topics', 'Topics')).toBe('Topics');
    expect(labelNow('tone', 'Tone')).toBe('Tone');
    expect(labelNow(null, null)).toBeNull();
  });
});

describe('lever merges: values', () => {
  it('SV3-34: a name that arrives as JSON text is read as one, never stored as the name (E-34)', () => {
    const name = mergeFor('name')!;
    const stored = { name: 'Old', assistantName: 'Old' };
    const out = name.split(
      '{"name":"Saathi Helpline","nameInChat":null}',
      stored,
      ctx,
    ) as Record<string, unknown>;
    expect(out.name).toBe('Saathi Helpline');
    expect(JSON.stringify(out)).not.toContain('nameInChat');
  });

  it('writes reply style part by part; null clears a part, and nothing set stores nothing (phase 5)', () => {
    const style = mergeFor('replyStyle')!;
    const stored = { replyStyle: { length: 'short', emoji: false } };
    expect(style.compose(stored, ctx)).toEqual({
      length: 'short',
      layout: null,
      emoji: false,
      readingLevel: null,
      splitOnWhatsApp: null,
    });
    expect(style.split({ readingLevel: 'simple' }, stored, ctx)).toEqual({
      replyStyle: { length: 'short', emoji: false, readingLevel: 'simple' },
    });
    expect(style.split({ length: null, emoji: null }, stored, ctx)).toEqual({
      replyStyle: null,
    });
    expect(style.split({ length: 'short' }, stored, ctx)).toEqual({});
    expect(() => style.split({ length: 'tiny' }, stored, ctx)).toThrow(
      /length is one of/,
    );
  });

  it('writes feedback from people whole: an unnamed part keeps its value, or is off; null clears it (phase 5)', () => {
    const feedback = mergeFor('feedback')!;
    expect(feedback.compose({}, ctx)).toEqual({
      afterAnAnswer: null,
      afterASession: null,
    });
    // Not set: the part named, and the other off (the catalogue's default).
    expect(feedback.split({ afterASession: true }, {}, ctx)).toEqual({
      feedback: { afterAnAnswer: false, afterASession: true },
    });
    // Both off is a setting of its own (the chat page's thumbs stop), not "not set".
    expect(
      feedback.split({ afterAnAnswer: false, afterASession: false }, {}, ctx),
    ).toEqual({ feedback: { afterAnAnswer: false, afterASession: false } });
    // The unset value read back changes nothing.
    expect(
      feedback.split({ afterAnAnswer: null, afterASession: null }, {}, ctx),
    ).toEqual({});
    const stored = { feedback: { afterAnAnswer: true, afterASession: false } };
    expect(feedback.compose(stored, ctx)).toEqual(stored.feedback);
    expect(feedback.split({ afterASession: true }, stored, ctx)).toEqual({
      feedback: { afterAnAnswer: true, afterASession: true },
    });
    expect(feedback.split({ afterAnAnswer: true }, stored, ctx)).toEqual({});
    expect(feedback.split(null, stored, ctx)).toEqual({ feedback: null });
    expect(
      feedback.split({ afterAnAnswer: null, afterASession: null }, stored, ctx),
    ).toEqual({ feedback: null });
    expect(() => feedback.split({ afterAll: true }, stored, ctx)).toThrow(
      /no part called afterAll/,
    );
    expect(() => feedback.split({ afterAnAnswer: 1 }, stored, ctx)).toThrow(
      /afterAnAnswer is true or false/,
    );
    expect(feedback.form?.map((part) => part.label)).toEqual([
      'After an answer',
      'After a session',
    ]);
  });

  it('keeps a lever value’s untouched parts as they are', () => {
    const keeps = mergeFor('memory')!;
    const stored = {
      memory: { on: true, neverStore: ['address'], defaults: ['diagnosis'] },
      retentionDays: 60,
    };
    expect(keeps.split({ keepChatsDays: 30 }, stored, ctx)).toEqual({
      retentionDays: 30,
    });
    expect(keeps.split({ remembersPeople: false }, stored, ctx)).toEqual({
      memory: { on: false, neverStore: ['address'] },
    });
    expect(keeps.compose({ memory: null, retentionDays: null }, ctx)).toEqual({
      remembersPeople: false,
      neverRemember: [],
      keepChatsDays: 90,
    });
  });

  it('shows WhatsApp’s own column before the bot’s mode', () => {
    const who = mergeFor('accessMode')!;
    expect(
      who.compose(
        {
          accessMode: 'anyone',
          whatsappAccess: 'listed',
          pageAccess: 'public',
        },
        ctx,
      ),
    ).toEqual({ whatsapp: 'listed', chatPage: 'public' });
    expect(
      who.compose({ accessMode: 'anyone', whatsappAccess: null }, ctx),
    ).toEqual({ whatsapp: 'anyone', chatPage: null });
  });

  it('keeps the hand-over’s hours and first-name switch when a part changes', () => {
    const reach = mergeFor('handover')!;
    const handover = {
      replyWithin: 'a few hours',
      hours: { zone: 'Asia/Kolkata' },
      autoHandBackHours: 12,
      autoHandBackMinutes: 30,
      emailAfterMinutes: 15,
      showFirstName: false,
    };
    expect(
      reach.split({ handBackAfterMinutes: 60, email: '' }, { handover }, ctx),
    ).toEqual({ handover: { ...handover, autoHandBackMinutes: 60 } });
  });

  it('turns a confirm card asked on a retired field into a change to the lever', () => {
    expect(
      familyOf('whatsappAccess')!.asLever('whatsappAccess', 'anyone'),
    ).toEqual({ whatsapp: 'anyone' });
    expect(
      familyOf('humanContact')!.asLever('humanContact', {
        phone: '+91 98765 43210',
      }),
    ).toEqual({ phone: '+91 98765 43210', email: '', link: '' });
    expect(familyOf('retentionDays')!.asLever('retentionDays', 30)).toEqual({
      keepChatsDays: 30,
    });
    expect(familyOf('declineText')!.asLever('declineText', 'Sorry')).toEqual({
      says: 'Sorry',
    });
  });
});

describe('when it doesn’t know: an unknown mode tells the model how to repair (FX15 F8)', () => {
  it('names what each mode does and how to send the author’s own line', () => {
    const decline = mergeFor('noAnswerMode')!;
    // Seen in the donors run: `does: "say"` with the author's line failed and was never repaired.
    expect(() =>
      decline.split({ does: 'say', says: 'Please call us.' }, {}, ctx),
    ).toThrow(
      /say_unknown \(Say it doesn’t know\).*\{ does: null, says: "<the line>" \}/,
    );
  });
});

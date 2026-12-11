import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { HOME_FIELDS } from '../../../bot-draft/home/home-fields';
import {
  MAX_NEVER_STORE_CHARS,
  MAX_OWNER_NEVER_STORE,
} from '../../../chatbot/memory/never-store';
import { WHATSAPP_INTERACTIVE_LIMITS } from '../../../whatsapp/type/whatsapp-provider.interface';
import { CONFIG_FIELDS, configField } from '../../config/config-fields';
import {
  fieldsBehind,
  LEVER_CATALOGUE,
  leverEntry,
  leverForField,
  leversIn,
  ownFields,
} from '../lever-catalogue';
import {
  isLever,
  isRetired,
  type Lever,
  LEVER_GROUPS,
  LEVER_KEYS,
  type LeverPhase,
  type LeverValue,
  WHATSAPP_LIMITS,
  type WhatsAppLimit,
} from '../lever.types';

const levers = LEVER_CATALOGUE.filter(isLever);
const PHASES: readonly LeverPhase[] = [1, 2, 3, 4, 5, 'later'];
const phaseRank = (phase: LeverPhase) => (phase === 'later' ? 99 : phase);

/** Why a value doesn't fit a lever's value type, or null. Null values mean "not set". */
function misfit(type: LeverValue, value: unknown, path: string): string | null {
  if (value === null || value === undefined) return null;
  switch (type.kind) {
    case 'boolean':
      return typeof value === 'boolean' ? null : `${path} is not yes or no`;
    case 'choice':
      return type.values.includes(value as string)
        ? null
        : `${path} "${String(value)}" is not one of ${type.values.join(', ')}`;
    case 'number':
      return typeof value === 'number' && value >= type.min && value <= type.max
        ? null
        : `${path} ${String(value)} is outside ${type.min} to ${type.max}`;
    case 'text':
      return typeof value === 'string' && value.length <= type.maxChars
        ? null
        : `${path} is not text of at most ${type.maxChars} characters`;
    case 'list':
      return Array.isArray(value) && value.length <= type.maxItems
        ? null
        : `${path} is not a list of at most ${type.maxItems}`;
    case 'parts': {
      if (typeof value !== 'object' || Array.isArray(value)) {
        return `${path} is not a set of parts`;
      }
      for (const [part, v] of Object.entries(
        value as Record<string, unknown>,
      )) {
        const partType = type.parts[part];
        if (!partType) return `${path}.${part} is not a part`;
        const why = misfit(partType, v, `${path}.${part}`);
        if (why) return why;
      }
      return null;
    }
    case 'collection':
      return null;
  }
}

/** Why a value type is malformed, or null. */
function malformed(type: LeverValue, path: string): string | null {
  switch (type.kind) {
    case 'choice':
      return type.values.length >= 2 &&
        new Set(type.values).size === type.values.length
        ? null
        : `${path}: a choice needs two or more different values`;
    case 'number':
      return type.min <= type.max ? null : `${path}: min is above max`;
    case 'text':
      return type.maxChars > 0 ? null : `${path}: no length cap`;
    case 'list':
      return type.maxItems > 0 ? null : `${path}: no item cap`;
    case 'parts': {
      const names = Object.keys(type.parts);
      if (!names.length) return `${path}: no parts`;
      for (const name of names) {
        const why = malformed(type.parts[name], `${path}.${name}`);
        if (why) return why;
      }
      return null;
    }
    default:
      return null;
  }
}

describe('the lever catalogue', () => {
  describe('keys and groups', () => {
    it('has every key once, and only the declared keys', () => {
      const keys = LEVER_CATALOGUE.map((e) => e.key);
      expect(new Set(keys).size).toBe(keys.length);
      expect(new Set(LEVER_KEYS).size).toBe(LEVER_KEYS.length);
      expect([...keys].sort()).toEqual([...LEVER_KEYS].sort());
    });

    it('lists entries in group order, and every group has a live lever', () => {
      const order = LEVER_CATALOGUE.map((e) => LEVER_GROUPS.indexOf(e.group));
      expect(order).toEqual([...order].sort((a, b) => a - b));
      for (const group of LEVER_GROUPS) {
        expect([
          group,
          leversIn(group).some((l) => l.status.kind === 'live'),
        ]).toEqual([group, true]);
      }
    });

    it('finds an entry by its key', () => {
      expect(leverEntry('greeting')?.label).toBe('Greeting');
    });
  });

  describe('today’s registry fields', () => {
    it('places every field in exactly one entry', () => {
      const owners = new Map<string, string[]>();
      for (const entry of LEVER_CATALOGUE) {
        for (const field of ownFields(entry)) {
          owners.set(field, [...(owners.get(field) ?? []), entry.key]);
        }
      }
      const unplaced = CONFIG_FIELDS.map((f) => f.name).filter(
        (n) => !owners.has(n),
      );
      expect(unplaced).toEqual([]);
      const twice = [...owners].filter(([, keys]) => keys.length > 1);
      expect(twice).toEqual([]);
    });

    it('names no field the registry doesn’t have', () => {
      const stale = LEVER_CATALOGUE.flatMap((e) =>
        ownFields(e).filter((field) => !configField(field)),
      );
      expect(stale).toEqual([]);
    });

    it('resolves every field that wasn’t cut to a lever', () => {
      for (const field of CONFIG_FIELDS) {
        const owner = LEVER_CATALOGUE.find((e) =>
          ownFields(e).includes(field.name),
        )!;
        const lever = leverForField(field.name);
        if (owner.status.kind === 'cut') {
          expect([field.name, lever]).toEqual([field.name, null]);
        } else {
          expect([field.name, Boolean(lever)]).toEqual([field.name, true]);
          expect(fieldsBehind(lever!.key)).toContain(field.name);
        }
      }
      expect(leverForField('assistantName')?.key).toBe('name');
      expect(fieldsBehind('who_can_chat').sort()).toEqual(
        ['accessMode', 'pageAccess', 'whatsappAccess'].sort(),
      );
    });

    it('never makes a field free that asks for a confirm today', () => {
      for (const field of CONFIG_FIELDS.filter((f) => f.confirm)) {
        const lever = leverForField(field.name);
        if (!lever) continue;
        expect([field.name, lever.control.class]).not.toEqual([
          field.name,
          'free',
        ]);
      }
    });

    it('keeps an owner-only field owner-only', () => {
      for (const field of CONFIG_FIELDS.filter((f) => f.role === 'author')) {
        const lever = leverForField(field.name)!;
        expect([field.name, lever.control.tighten]).toEqual([
          field.name,
          'owner',
        ]);
        expect(['owner', 'nobody']).toContain(lever.control.loosen);
      }
    });

    it('marks a lever that raises cost wherever a field behind it does', () => {
      for (const field of CONFIG_FIELDS.filter((f) => f.costRaising)) {
        expect([field.name, leverForField(field.name)!.cost.effect]).toEqual([
          field.name,
          'can_raise',
        ]);
      }
    });

    it('treats a lever as reply-changing wherever a field behind it shapes answers', () => {
      for (const field of CONFIG_FIELDS.filter((f) => f.affectsAnswers)) {
        const lever = leverForField(field.name);
        if (!lever) continue;
        expect([field.name, lever.affectsReplies]).toEqual([field.name, true]);
      }
    });

    // Good Bots phase 2: Approve tests a change before and after only where it can alter a reply
    // (the registry's affectsAnswers); a lever the catalogue calls reply-changing must have such a
    // field behind it, or its card would never be tested.
    it('treats a lever as reply-changing only where a field behind it shapes answers', () => {
      for (const lever of levers) {
        const fields = fieldsBehind(lever.key).filter((name) =>
          configField(name),
        );
        if (!fields.length) continue;
        expect([lever.key, lever.affectsReplies]).toEqual([
          lever.key,
          fields.some((name) => Boolean(configField(name)?.affectsAnswers)),
        ]);
      }
    });

    it('waits for the same platform switch as the fields behind it', () => {
      for (const lever of levers) {
        const behind = fieldsBehind(lever.key);
        // A lever with no field of its own (a practice step is a kind of session step) may wait
        // for a switch of its own.
        if (!behind.length && lever.needsSwitch) continue;
        const switches = new Set(
          behind.map((name) => configField(name)?.needs),
        );
        switches.delete(undefined);
        expect([lever.key, [...switches]]).toEqual([
          lever.key,
          lever.needsSwitch ? [lever.needsSwitch] : [],
        ]);
      }
    });
  });

  describe('merged and cut entries', () => {
    it('points a merged setting at a lever in the same group', () => {
      for (const entry of LEVER_CATALOGUE) {
        if (entry.status.kind !== 'merged_into') continue;
        const into = leverEntry(entry.status.into);
        expect([entry.key, Boolean(into && isLever(into))]).toEqual([
          entry.key,
          true,
        ]);
        expect([entry.key, into!.group]).toEqual([entry.key, entry.group]);
      }
    });

    it('says what a retired entry did, and what covers a cut one', () => {
      for (const entry of LEVER_CATALOGUE) {
        if (!isRetired(entry)) continue;
        expect(entry.was.trim()).not.toBe('');
        if (entry.status.kind === 'cut')
          expect(entry.status.instead.trim()).not.toBe('');
      }
    });
  });

  describe('each lever’s entry is complete', () => {
    it('says what it changes, the words that point to it and how to see it', () => {
      for (const lever of levers) {
        expect([lever.key, lever.changes.trim().endsWith('.')]).toEqual([
          lever.key,
          true,
        ]);
        expect([lever.key, lever.whenToUse.length >= 2]).toEqual([
          lever.key,
          true,
        ]);
        expect([lever.key, lever.howToSee.length >= 1]).toEqual([
          lever.key,
          true,
        ]);
        expect([lever.key, lever.cost.note.trim() !== '']).toEqual([
          lever.key,
          true,
        ]);
      }
    });

    it('has well-formed values and a default that fits them', () => {
      for (const lever of levers) {
        expect([lever.key, malformed(lever.value, lever.key)]).toEqual([
          lever.key,
          null,
        ]);
        if ('value' in lever.default) {
          expect([
            lever.key,
            misfit(lever.value, lever.default.value, lever.key),
          ]).toEqual([lever.key, null]);
        } else {
          expect(lever.default.from.trim()).not.toBe('');
        }
      }
    });

    it('says where a live lever with no registry field is changed today', () => {
      for (const lever of levers) {
        if (lever.status.kind !== 'live' || lever.status.fields.length)
          continue;
        expect([lever.key, Boolean(lever.status.today?.trim())]).toEqual([
          lever.key,
          true,
        ]);
      }
    });

    it('shows a reply-changing lever in a reply', () => {
      for (const lever of levers.filter((l) => l.affectsReplies)) {
        const inAReply = lever.howToSee.some((p) => p.by !== 'screen');
        expect([lever.key, inAReply]).toEqual([lever.key, true]);
      }
    });
  });

  describe('works with', () => {
    it('names only levers that exist, never itself or a retired entry', () => {
      for (const lever of levers) {
        const w = lever.worksWith;
        const named = [
          ...(w?.needs ?? []),
          ...(w?.overrides ?? []),
          ...(w?.conflictsWith ?? []),
        ];
        for (const key of named) {
          const other = leverEntry(key);
          expect([lever.key, key, Boolean(other && isLever(other))]).toEqual([
            lever.key,
            key,
            true,
          ]);
          expect(key).not.toBe(lever.key);
        }
      }
    });
  });

  describe('who may change it', () => {
    it('never lets a safety lever be free, or a builder loosen it', () => {
      for (const lever of levers.filter((l) => l.group === 'safety_privacy')) {
        expect(['confirm', 'floor_bound', 'ally_only']).toContain(
          lever.control.class,
        );
        expect([lever.key, lever.control.loosen]).not.toEqual([
          lever.key,
          'builder',
        ]);
        if (
          lever.control.loosen !== 'ally' &&
          lever.control.class !== 'ally_only'
        ) {
          expect([lever.key, Boolean(lever.control.loosening)]).toEqual([
            lever.key,
            true,
          ]);
        }
      }
    });

    it('gives a floor-bound lever its floor, naming real packs', () => {
      const packs = Object.values(SafetyPackId);
      for (const lever of levers) {
        if (lever.control.class === 'floor_bound') {
          expect([lever.key, (lever.floors ?? []).length > 0]).toEqual([
            lever.key,
            true,
          ]);
        }
        for (const floor of lever.floors ?? []) {
          expect(floor.rule.trim()).not.toBe('');
          if (floor.setBy === 'pack') {
            expect(floor.packs.length).toBeGreaterThan(0);
            for (const pack of floor.packs) expect(packs).toContain(pack);
          }
        }
      }
    });

    it('needs a click for anything that can raise cost', () => {
      for (const lever of levers.filter((l) => l.cost.effect === 'can_raise')) {
        expect([lever.key, lever.control.class]).not.toEqual([
          lever.key,
          'free',
        ]);
      }
    });

    it('leaves Ally-only levers to Ally', () => {
      for (const lever of levers.filter(
        (l) => l.control.class === 'ally_only',
      )) {
        expect([
          lever.key,
          lever.control.tighten,
          lever.control.loosen,
        ]).toEqual([lever.key, 'ally', 'ally']);
      }
    });
  });

  describe('status', () => {
    it('names a phase for every planned lever and every planned extension', () => {
      for (const lever of levers) {
        const { status } = lever;
        if (status.kind === 'planned') expect(PHASES).toContain(status.phase);
        if (status.next) {
          expect(PHASES).toContain(status.next.phase);
          expect(status.next.adds.trim()).not.toBe('');
          if (status.kind === 'planned') {
            expect(phaseRank(status.next.phase)).toBeGreaterThan(
              phaseRank(status.phase),
            );
          }
        }
      }
    });

    it('plans the added levers, and leaves reminders and voice replies for later', () => {
      const phaseOf = (key: Lever['key']) => {
        const entry = leverEntry(key);
        return entry?.status.kind === 'planned'
          ? entry.status.phase
          : entry?.status.kind;
      };
      // Good Bots phase 2 built it; rated helpful waits for feedback from people.
      expect(phaseOf('success_measure')).toBe('live');
      // Good Bots phase 5 built it.
      expect(phaseOf('reply_style')).toBe('live');
      expect(phaseOf('run_mode')).toBe('live');
      expect(phaseOf('risk_ladder')).toBe('live');
      expect(phaseOf('age_check')).toBe('live');
      expect(phaseOf('feedback_from_people')).toBe('live');
      expect(phaseOf('session_library')).toBe('live');
      expect(phaseOf('follow_ups')).toBe('live');
      // Live behind its switch (and the output screen's): `needsSwitch: 'practiceStep'`.
      expect(phaseOf('practice_step')).toBe('live');
      expect(leverEntry('practice_step')).toMatchObject({
        needsSwitch: 'practiceStep',
      });
      expect(phaseOf('commands')).toBe(1);
      expect(phaseOf('reminders')).toBe('later');
      expect(phaseOf('voice_replies')).toBe('later');
    });
  });

  describe('channels', () => {
    it('uses WhatsApp’s limits: 3 reply buttons, 20-character labels, 10 list rows of 24', () => {
      expect(WHATSAPP_LIMITS).toEqual({
        replyButtons: 3,
        buttonLabelChars: 20,
        listRows: 10,
        listRowChars: 24,
      });
      expect(WHATSAPP_LIMITS.replyButtons).toBe(
        WHATSAPP_INTERACTIVE_LIMITS.buttons,
      );
      expect(WHATSAPP_LIMITS.listRows).toBe(WHATSAPP_INTERACTIVE_LIMITS.rows);
    });

    it('applies every lever somewhere, and names WhatsApp limits only where it runs', () => {
      for (const lever of levers) {
        const { whatsapp, web, whatsappLimits } = lever.channels;
        expect([lever.key, whatsapp !== null || web !== null]).toEqual([
          lever.key,
          true,
        ]);
        if (whatsappLimits?.length) {
          expect([lever.key, whatsapp !== null]).toEqual([lever.key, true]);
        }
      }
    });

    it('names each WhatsApp limit its taps can run into', () => {
      for (const lever of levers) {
        const { taps, whatsapp } = lever.channels;
        if (!taps || whatsapp === null) continue;
        const needed: WhatsAppLimit[] = [];
        if (taps.maxChoices > WHATSAPP_LIMITS.replyButtons)
          needed.push('replyButtons');
        if (taps.maxChoices > WHATSAPP_LIMITS.listRows) needed.push('listRows');
        if (taps.maxLabelChars > WHATSAPP_LIMITS.buttonLabelChars) {
          needed.push('buttonLabelChars');
        }
        if (taps.maxLabelChars > WHATSAPP_LIMITS.listRowChars)
          needed.push('listRowChars');
        for (const limit of needed) {
          expect([lever.key, lever.channels.whatsappLimits ?? []]).toEqual([
            lever.key,
            expect.arrayContaining([limit]),
          ]);
        }
      }
    });
  });

  describe('limits written here match the code that enforces them', () => {
    const parse = (field: keyof typeof HOME_FIELDS, value: unknown) =>
      (HOME_FIELDS[field] as { parse: (v: unknown) => unknown }).parse(value);
    const partsOf = (key: Lever['key']) => {
      const lever = leverEntry(key) as Lever;
      return lever.value.kind === 'parts' ? lever.value.parts : {};
    };
    const capOf = (type: LeverValue | undefined) =>
      type?.kind === 'text' ? type.maxChars : -1;

    it.each([
      ['name', 'name', capOf(partsOf('name').name)],
      ['assistantName', 'name', capOf(partsOf('name').nameInChat)],
      [
        'introduction',
        'greeting',
        capOf((leverEntry('greeting') as Lever).value),
      ],
      [
        'disclaimer',
        'start_notice',
        capOf((leverEntry('start_notice') as Lever).value),
      ],
      [
        'crisisText',
        'crisis_reply',
        capOf((leverEntry('crisis_reply') as Lever).value),
      ],
      ['busyText', 'fixed_messages', capOf(partsOf('fixed_messages').busy)],
      [
        'unknownNumberText',
        'fixed_messages',
        capOf(partsOf('fixed_messages').unknownNumber),
      ],
      [
        'unsupportedMediaText',
        'fixed_messages',
        capOf(partsOf('fixed_messages').cantRead),
      ],
      [
        'archivedMessage',
        'fixed_messages',
        capOf(partsOf('fixed_messages').whileOff),
      ],
    ] as const)('%s takes %s’s cap', (field, _lever, cap) => {
      expect(cap).toBeGreaterThan(0);
      expect(() => parse(field, 'x'.repeat(cap))).not.toThrow();
      expect(() => parse(field, 'x'.repeat(cap + 1))).toThrow();
    });

    it('caps topics to avoid as the home field does', () => {
      const type = (leverEntry('topics_to_avoid') as Lever).value;
      if (type.kind !== 'list') throw new Error('topics to avoid is a list');
      const many = Array.from(
        { length: type.maxItems },
        (_, i) => `topic ${i}`,
      );
      expect(() => parse('avoidTopics', many)).not.toThrow();
      expect(() => parse('avoidTopics', [...many, 'one more'])).toThrow();
      expect(() =>
        parse('avoidTopics', ['x'.repeat(type.maxCharsEach! + 1)]),
      ).toThrow();
    });

    it('caps what it must never remember as memory does', () => {
      const never = partsOf('what_it_keeps').neverRemember;
      expect(never).toEqual(
        expect.objectContaining({
          maxItems: MAX_OWNER_NEVER_STORE,
          maxCharsEach: MAX_NEVER_STORE_CHARS,
        }),
      );
    });
  });
});

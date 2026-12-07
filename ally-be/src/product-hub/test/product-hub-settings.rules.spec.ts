import {
  assertKey,
  cleanAreas,
  cleanCriteria,
  cleanHolder,
  cleanMatrix,
  cleanReminderDays,
  ProductHubRuleError,
  sameCriteria,
  type CriterionInput,
} from '../service/product-hub-settings.rules';

const TAG = '11111111-1111-4111-8111-111111111111';
const ARCHIVED_TAG = '22222222-2222-4222-8222-222222222222';

const crit = (over: Partial<CriterionInput> = {}): CriterionInput => ({
  label: 'Names the user group',
  check: 'Which users, not users in general.',
  answeredBy: 'idea_owner',
  evidenceRule: 'answer',
  required: true,
  ...over,
});

describe('Product Hub settings rules', () => {
  describe('keys', () => {
    it.each(['feature', 'platform_health', 'a1'])('accepts %s', (key) => {
      expect(assertKey(key, 'type')).toBe(key);
    });
    it.each(['', 'Feature', '1st', 'has space', 'dash-key', 'x'.repeat(61)])(
      'refuses %p',
      (key) => {
        expect(() => assertKey(key, 'type')).toThrow(ProductHubRuleError);
      },
    );
  });

  describe('criteria', () => {
    const live = new Set([TAG]);

    it('gives keys from labels, de-duplicated, and keeps the order', () => {
      const out = cleanCriteria(
        [crit(), crit({ label: 'Names the user group!' })],
        live,
      );
      expect(out.map((c) => c.key)).toEqual([
        'names_the_user_group',
        'names_the_user_group_2',
      ]);
      expect(out.map((c) => c.position)).toEqual([0, 1]);
    });

    it('keeps an explicit key, and refuses two checks with the same one', () => {
      expect(
        cleanCriteria([crit({ key: 'who_it_affects' })], live)[0].key,
      ).toBe('who_it_affects');
      expect(() =>
        cleanCriteria([crit({ key: 'a' }), crit({ key: 'a' })], live),
      ).toThrow('share the key');
    });

    it('needs at least one check, and at least one required', () => {
      expect(() => cleanCriteria([], live)).toThrow('at least one check');
      expect(() => cleanCriteria([crit({ required: false })], live)).toThrow(
        'must be required',
      );
    });

    it('needs a label and a plain-words check', () => {
      expect(() => cleanCriteria([crit({ label: '  ' })], live)).toThrow(
        "can't be empty",
      );
      expect(() => cleanCriteria([crit({ check: '' })], live)).toThrow(
        'plain-words check',
      );
    });

    it('needs a live tag exactly when expertise answers it', () => {
      expect(() =>
        cleanCriteria([crit({ answeredBy: 'expertise' })], live),
      ).toThrow('Choose which expertise');
      expect(() =>
        cleanCriteria(
          [crit({ answeredBy: 'expertise', expertiseTagId: ARCHIVED_TAG })],
          live,
        ),
      ).toThrow('archived');
      expect(
        cleanCriteria(
          [crit({ answeredBy: 'expertise', expertiseTagId: TAG })],
          live,
        )[0].expertiseTagId,
      ).toBe(TAG);
      // An idea-owner check drops a stray tag id.
      expect(
        cleanCriteria([crit({ expertiseTagId: TAG })], live)[0].expertiseTagId,
      ).toBeNull();
    });

    it('lets a check keep an archived tag it already had', () => {
      const known = new Set([TAG, ARCHIVED_TAG]);
      const out = cleanCriteria(
        [crit({ answeredBy: 'expertise', expertiseTagId: ARCHIVED_TAG })],
        live,
        known,
        new Set([ARCHIVED_TAG]),
      );
      expect(out[0].expertiseTagId).toBe(ARCHIVED_TAG);
    });

    it('compares two lists field by field, ignoring position', () => {
      const a = cleanCriteria([crit()], live);
      const b = cleanCriteria([crit()], live);
      expect(sameCriteria(a, b)).toBe(true);
      expect(
        sameCriteria(
          a,
          cleanCriteria([crit({ evidenceRule: 'source' })], live),
        ),
      ).toBe(false);
    });
  });

  describe('matrix', () => {
    const ctx = {
      types: [
        { id: 't1', name: 'Feature', archived: false },
        { id: 't2', name: 'Bug', archived: false },
        { id: 't3', name: 'Old', archived: true },
      ],
      pieces: [
        { id: 'p1', name: 'Opportunity case', archived: false },
        { id: 'p2', name: 'Design doc', archived: false },
        { id: 'p3', name: 'Retired', archived: true },
      ],
    };

    it('drops not-used cells and keeps the rest', () => {
      const out = cleanMatrix(
        [
          { typeId: 't1', pieceId: 'p1', requirement: 'required' },
          { typeId: 't1', pieceId: 'p2', requirement: 'required_if_ui' },
          { typeId: 't2', pieceId: 'p1', requirement: 'required' },
          { typeId: 't2', pieceId: 'p2', requirement: 'not_used' },
        ],
        ctx,
      );
      expect(out).toHaveLength(3);
    });

    it('refuses a type with zero required pieces', () => {
      expect(() =>
        cleanMatrix(
          [
            { typeId: 't1', pieceId: 'p1', requirement: 'required' },
            { typeId: 't2', pieceId: 'p2', requirement: 'required_if_ui' },
          ],
          ctx,
        ),
      ).toThrow('Bug needs at least one required piece');
    });

    it('does not ask an archived type for a required piece', () => {
      expect(() =>
        cleanMatrix(
          [
            { typeId: 't1', pieceId: 'p1', requirement: 'required' },
            { typeId: 't2', pieceId: 'p1', requirement: 'required' },
          ],
          ctx,
        ),
      ).not.toThrow();
    });

    it('refuses an archived piece, an unknown id and a repeated cell', () => {
      const base = [
        { typeId: 't1', pieceId: 'p1', requirement: 'required' as const },
        { typeId: 't2', pieceId: 'p1', requirement: 'required' as const },
      ];
      expect(() =>
        cleanMatrix(
          [...base, { typeId: 't1', pieceId: 'p3', requirement: 'optional' }],
          ctx,
        ),
      ).toThrow('archived');
      expect(() =>
        cleanMatrix(
          [...base, { typeId: 'tx', pieceId: 'p1', requirement: 'optional' }],
          ctx,
        ),
      ).toThrow('no longer exists');
      expect(() => cleanMatrix([...base, base[0]], ctx)).toThrow('twice');
    });
  });

  describe('decisions', () => {
    it('allows only the roles PRD §7.3 lets a decision move to', () => {
      expect(
        cleanHolder(
          'assign_leader',
          { kind: 'role', role: 'product_owner' },
          'holder',
        ),
      ).toEqual({ kind: 'role', role: 'product_owner', userId: null });
      expect(() =>
        cleanHolder(
          'reassign_agent_idea',
          { kind: 'role', role: 'idea_owner' },
          'holder',
        ),
      ).toThrow("can't make this decision");
      expect(() =>
        cleanHolder(
          'edit_settings',
          { kind: 'role', role: 'older_idea_owner' },
          'holder',
        ),
      ).toThrow("can't make this decision");
    });

    it('lets a person hold any decision, and needs a real user id', () => {
      expect(
        cleanHolder(
          'reassign_agent_idea',
          { kind: 'person', userId: 7 },
          'holder',
        ),
      ).toEqual({ kind: 'person', role: null, userId: 7 });
      expect(() =>
        cleanHolder('drop_idea', { kind: 'person', userId: 0 }, 'backup'),
      ).toThrow('Choose the person who is the backup');
    });
  });

  describe('people and general', () => {
    it('trims areas and drops case-insensitive repeats', () => {
      expect(cleanAreas([' Learn ', 'learn', 'Helpline'])).toEqual([
        'Learn',
        'Helpline',
      ]);
      expect(cleanAreas(undefined)).toEqual([]);
    });

    it('keeps the reminder delay to whole working days from 1 to 20', () => {
      expect(cleanReminderDays(2)).toBe(2);
      expect(() => cleanReminderDays(0)).toThrow();
      expect(() => cleanReminderDays(1.5)).toThrow();
      expect(() => cleanReminderDays(21)).toThrow();
    });
  });
});

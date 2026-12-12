import { configField } from '../config/config-fields';
import { mergeFor } from '../config/lever-merges';
import { safetyWriteRule } from '../config/safety-write-rule';
import { ChangeActor, ChangeArea } from '../enum/assistant-copilot.enum';
import { headlineOf } from '../history/change-sentence';

/** Good Bots phase 5: the Risk ladder lever, one choice per level over a stored list of rungs. */
describe('Risk ladder lever', () => {
  const ladder = mergeFor('riskLadder')!;
  const ctx = { live: true };
  const field = configField('riskLadder')!;

  it('is a live emergency safety switch: never waits for Apply, loosening asks first', () => {
    expect(field).toMatchObject({
      source: 'settings',
      group: 'safety',
      emergency: true,
      confirmToLoosen: true,
      affectsAnswers: true,
    });
  });

  it('shows one choice per level; a level not listed is its default (null)', () => {
    expect(ladder.compose({ riskLadder: null }, ctx)).toEqual({
      possible: null,
      at_risk: null,
      emergency: null,
      safeguarding: null,
    });
    expect(
      ladder.compose(
        { riskLadder: [{ level: 'at_risk', step: 'hand_over' }] },
        ctx,
      ),
    ).toMatchObject({ at_risk: 'hand_over', possible: null });
    expect(ladder.form?.map((p) => p.key)).toEqual([
      'possible',
      'at_risk',
      'emergency',
      'safeguarding',
    ]);
    expect(ladder.form?.[0].choices?.map((c) => c.value)).toEqual([
      null,
      'show_resources',
      'ask_first',
    ]);
  });

  it('writes the levels it names and keeps the rest; null clears one; nothing set stores nothing', () => {
    const stored = {
      riskLadder: [{ level: 'possible', step: 'ask_first' }],
    };
    expect(ladder.split({ at_risk: 'hand_over' }, stored, ctx)).toEqual({
      riskLadder: [
        { level: 'possible', step: 'ask_first' },
        { level: 'at_risk', step: 'hand_over' },
      ],
    });
    expect(ladder.split({ possible: null }, stored, ctx)).toEqual({
      riskLadder: null,
    });
    expect(ladder.split({ possible: 'ask_first' }, stored, ctx)).toEqual({});
    expect(ladder.split(null, stored, ctx)).toEqual({ riskLadder: null });
    expect(() => ladder.split({ at_risk: 'ask_first' }, stored, ctx)).toThrow(
      /At risk can be/,
    );
    expect(() => ladder.split('ask_first', stored, ctx)).toThrow();
  });

  it('turns a stored list back into the lever’s value', () => {
    expect(
      ladder.asLever('riskLadder', [{ level: 'emergency', step: 'hand_over' }]),
    ).toMatchObject({ emergency: 'hand_over', at_risk: null });
    expect(ladder.asLever('runMode', 'normal')).toBeNull();
  });

  it('a milder step needs a person’s confirm, and an owner; a stronger one neither', () => {
    const current = [{ level: 'at_risk', step: 'hand_over' }];
    const rule = (next: unknown, isOwner = true, confirmed = false) =>
      safetyWriteRule({
        field,
        live: true,
        isOwner,
        current,
        next,
        actor: ChangeActor.PERSON,
        confirmedBy: confirmed ? 'form' : null,
      });
    expect(rule([{ level: 'at_risk', step: 'show_resources' }])).toBe(
      'confirm_required',
    );
    expect(rule(null)).toBe('confirm_required');
    expect(rule(null, true, true)).toBeNull();
    expect(rule(null, false, true)).toBe('owner_only_loosen');
    expect(
      rule(
        [
          { level: 'at_risk', step: 'hand_over' },
          { level: 'emergency', step: 'hand_over' },
        ],
        false,
      ),
    ).toBeNull();
  });

  it('is said in plain words in the History', () => {
    const { text } = headlineOf({
      area: ChangeArea.SETTING,
      field: 'riskLadder',
      label: 'Risk ladder',
      before: [{ level: 'at_risk', step: 'show_resources' }],
      after: [
        { level: 'at_risk', step: 'hand_over' },
        { level: 'possible', step: 'ask_first' },
      ],
    });
    // RX1 E5: each level is named apart from its step, never run into it.
    expect(text).toBe(
      'Risk ladder: A possible sign of risk: Default for its safety pack → Ask first; At risk: Show crisis resources → Also hand over to a person',
    );
    expect(text).not.toMatch(/[{}[\]]|riskLadder|hand_over/);
  });
});

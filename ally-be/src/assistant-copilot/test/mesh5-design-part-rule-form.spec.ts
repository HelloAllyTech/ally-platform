import { DESIGN_PART, PART_RULE_FORM } from '../models/design-part.tools';

/**
 * MESH5 browser check: with only "rules: [{ key, def }]" the Copilot wrote `def` as prose and every
 * designed rule was refused ("A rule needs a when"). The tool now spells out the form and the
 * registry's ids, leaving out the ones a part may never carry.
 */
describe('MESH5: design_part tells the model how a rule is written', () => {
  const body = (
    DESIGN_PART.input_schema as {
      properties: { body: { description: string } };
    }
  ).properties.body.description;

  it('gives the def form and the registry ids a part may use', () => {
    expect(body).toContain(PART_RULE_FORM);
    expect(PART_RULE_FORM).toContain(
      'def: { when: { id, settings? }, then: [{ id, settings? }] }',
    );
    for (const id of [
      'when.row_added',
      'when.message_arrives',
      'then.ask_detail',
      'then.set_cell',
    ])
      expect(PART_RULE_FORM).toContain(id);
    expect(PART_RULE_FORM).toContain('settings: detail');
  });

  it('never offers what a part may not carry: distress, protective steps, sending, safety checks', () => {
    for (const id of [
      'when.person_upset',
      'then.show_support',
      'then.pause_kindly',
      'then.stop_offers',
      'then.hand_over',
      'then.tell_staff',
      'check.never_diagnose',
    ])
      expect(PART_RULE_FORM).not.toContain(id);
  });
});

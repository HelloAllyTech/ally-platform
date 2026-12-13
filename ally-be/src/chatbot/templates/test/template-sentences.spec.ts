import { lintSentence } from '../../sentences/lints';
import type { Sentence } from '../../sentences/sentence.types';
import { checkById } from '../../sentences/registry';
import { planText } from '../../sentences/words';
import { TEMPLATE_SENTENCES, templateSentences } from '../template-sentences';
import { TEMPLATES } from '../templates';

describe('TE1 step 7: the rules a template installs', () => {
  it.each(Object.entries(TEMPLATE_SENTENCES))(
    '%s: every rule passes the save checks beside the others',
    (id, rules) => {
      expect(TEMPLATES.some((t) => t.id === id)).toBe(true);
      const all: Sentence[] = rules.map((r, i) => ({
        key: r.key,
        scope: { bot: true },
        def: r.def,
        hard: true,
        on: true,
        position: i,
        mode: 'live',
      }));
      for (const r of all) {
        const lints = lintSentence(r.def, {
          privacy: 'per_person',
          others: all.filter((o) => o.key !== r.key),
        });
        expect(lints.filter((l) => l.level !== 'note')).toEqual([]);
      }
    },
  );

  it('care_team installs no rules: its crisis line is fixed', () => {
    expect(templateSentences('care_team')).toEqual([]);
  });
});

// RX1 H6: the Waiting list's sheet rule "Every reply → at most one question" runs today, but only
// the phase 1 four installed rules.
describe('the Waiting list template', () => {
  it('installs its one-question rule', () => {
    expect(templateSentences('waitlist').map((r) => r.key)).toEqual([
      'one_question',
    ]);
  });
});

// RX1 H6: the Services sheet's "never say whether someone qualifies" had no reply check to install.
describe('the Services template', () => {
  it('installs the no-eligibility-verdict check', () => {
    const rules = templateSentences('services');
    expect(rules.map((r) => r.key)).toEqual(['no_eligibility_verdict']);
    expect(rules[0].def).toEqual({
      when: { id: 'when.every_reply' },
      check: { id: 'check.no_eligibility_verdict' },
    });
  });

  it('is a registry check, said in plain words', () => {
    const check = checkById('check.no_eligibility_verdict');
    expect(check?.instruction).toMatch(/qualif/i);
    expect(planText(templateSentences('services')[0].def)).toBe(
      'It never says whether someone qualifies.',
    );
  });
});

import { lintSentence } from '../../sentences/lints';
import type { Sentence } from '../../sentences/sentence.types';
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

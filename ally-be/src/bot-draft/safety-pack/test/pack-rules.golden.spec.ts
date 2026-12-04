import { SafetyPackId } from '../../enum/bot-draft.enum';
import {
  BASE_SAFETY_RULES,
  MINORS_SAFETY_RULES,
  SAFETY_PACKS,
  isHealthPack,
  packRulesBlock,
} from '../safety-packs';
import { FINAL_ONLY_PACKS } from '../../../chatbot/engine/live-reply';
import { DIAGNOSIS_PACKS } from '../../../chatbot/engine/caring-decline';
import {
  HOPELESS_PACKS,
  MEDICAL_PACKS,
  upsetByKeywords,
} from '../../../chatbot/engine/emergency-keywords';
import { isHelplinePack } from '../../../chatbot/bot-page/bot-page-public.service';
import { prechatFor } from '../../../chatbot/bot-page/prechat-minors';
import { PrechatFieldType } from '../../../chatbot/enum/bot-page.enum';
import { diagnosisDecline } from '../../../chatbot/engine/caring-decline';
import { packsWithCheck, replyChecksFor } from '../pack-rules';
import * as golden from './pack-rules.golden.json';

/**
 * GR1: packs became rule data with no behaviour change. Compared with what master gave before
 * (`pack-rules.golden.json`, recorded by `capture-golden.ts`): every pack's lines, the base and
 * minors lines, every safety block an assistant can get, and which packs each engine set holds.
 */
describe('GR1 packs as rules: no behaviour change from master', () => {
  const ids = Object.values(SafetyPackId) as string[];
  const members = (has: (id: string) => boolean) => ids.filter(has).sort();
  const sorted = (set: ReadonlySet<string>) => [...set].sort();

  it.each(ids)(
    '%s gives the assistant the same lines, in the same order',
    (id) => {
      expect(SAFETY_PACKS[id as SafetyPackId].rules).toEqual(
        (golden.rules as Record<string, string[]>)[id],
      );
    },
  );

  it('keeps the base and minors lines', () => {
    expect([...BASE_SAFETY_RULES]).toEqual(golden.base);
    expect([...MINORS_SAFETY_RULES]).toEqual(golden.minors);
  });

  it('gives every assistant the same safety block (pack × audience × helpline × create tool)', () => {
    const blocks = golden.blocks as Record<string, string>;
    expect(Object.keys(blocks)).toHaveLength(112);
    for (const [key, block] of Object.entries(blocks)) {
      const [pack, audience, helpline, create] = key.split('|');
      expect(
        packRulesBlock(pack === 'null' || pack === '' ? null : pack, [], {
          audienceAge: (audience === 'null' || audience === ''
            ? null
            : audience) as never,
          helpline: helpline === 'helpline' ? '1800 123 4567' : null,
          hasCreateTool: create === 'create',
        }),
      ).toBe(block);
    }
  });

  it('keeps every engine pack set', () => {
    expect(sorted(FINAL_ONLY_PACKS)).toEqual(golden.sets.finalOnly);
    expect(sorted(DIAGNOSIS_PACKS)).toEqual(golden.sets.diagnosis);
    expect(sorted(packsWithCheck('gate.diagnosis_decline.tele_manas'))).toEqual(
      golden.sets.mind,
    );
    expect(sorted(MEDICAL_PACKS)).toEqual(golden.sets.medical);
    expect(sorted(HOPELESS_PACKS)).toEqual(golden.sets.hopeless);
    expect(sorted(packsWithCheck('keywords.distress'))).toEqual(
      golden.sets.hopeless,
    );
    expect(members(isHealthPack)).toEqual(golden.sets.health);
    expect(members(isHelplinePack)).toEqual(golden.sets.helpline);
    expect(
      members(
        (id) =>
          SAFETY_PACKS[id as SafetyPackId].requiredSettings
            .crisisClassifierEnabled,
      ),
    ).toEqual(golden.sets.requiredClassifier);
  });

  it('marks the health packs the same way everywhere (memory, notice, classifier)', () => {
    expect(sorted(packsWithCheck('memory.health'))).toEqual(golden.sets.health);
    expect(sorted(packsWithCheck('page.disclaimer'))).toEqual(
      golden.sets.health,
    );
    const required = sorted(packsWithCheck('classifier.required'));
    expect(required).toEqual(golden.sets.requiredClassifier);
  });

  it('sends ally-ai the same reply checks it chose by pack id before', () => {
    expect(
      members((id) => replyChecksFor(id).includes('reply.clinical_advice')),
    ).toEqual(golden.sets.clinicalAdviceCheck);
    expect(
      members((id) => replyChecksFor(id).includes('reply.eligibility')),
    ).toEqual(golden.sets.eligibilityCheck);
    expect(replyChecksFor(null)).toEqual([]);
    expect(replyChecksFor('not-a-pack')).toEqual([]);
  });

  it('drops personal pre-chat questions only on the young-people pack', () => {
    const fields = [
      { type: PrechatFieldType.PHONE, label: 'Phone' },
      { type: PrechatFieldType.TEXT, label: 'Your name' },
    ] as never[];
    for (const id of ids) {
      expect(prechatFor(fields, id).length < fields.length).toBe(
        golden.sets.prechatMinors.includes(id),
      );
    }
    expect(prechatFor(fields, null)).toHaveLength(2);
  });

  it('names Tele-MANAS in the diagnosis decline on the same packs', () => {
    for (const id of ids) {
      const text = diagnosisDecline({
        question: 'Do I have diabetes?',
        language: 'en',
        organisation: 'Asha',
        contact: null,
        pack: id,
      });
      expect(text.includes('14416')).toBe(golden.sets.mind.includes(id));
    }
  });

  it('treats distress as upset only on the same packs', () => {
    for (const id of ids) {
      expect(
        Boolean(upsetByKeywords("I'm so stressed and tired of everything", id)),
      ).toBe(golden.sets.hopeless.includes(id));
    }
  });
});

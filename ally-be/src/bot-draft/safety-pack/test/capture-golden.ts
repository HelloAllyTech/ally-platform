/**
 * GR1: records what every safety pack gives the assistant and which packs each hard-coded pack
 * set held, on master before packs became rule data. `pack-rules.golden.spec.ts` compares the
 * current code with this record, so "no behaviour change" is checked, not assumed.
 *
 *   npx ts-node -r tsconfig-paths/register src/bot-draft/safety-pack/test/capture-golden.ts
 *
 * Run it only to re-record on purpose (an approved behaviour change), and say so in the commit.
 */
import { writeFileSync } from 'fs';
import { join } from 'path';
import { SafetyPackId } from '../../enum/bot-draft.enum';
import {
  SAFETY_PACKS,
  packRulesBlock,
  isHealthPack,
  BASE_SAFETY_RULES,
  MINORS_SAFETY_RULES,
} from '../safety-packs';
import { FINAL_ONLY_PACKS } from '../../../chatbot/engine/live-reply';
import { DIAGNOSIS_PACKS } from '../../../chatbot/engine/caring-decline';
import {
  HOPELESS_PACKS,
  MEDICAL_PACKS,
} from '../../../chatbot/engine/emergency-keywords';
import { isHelplinePack } from '../../../chatbot/bot-page/bot-page-public.service';

const packs: (string | null)[] = [...Object.values(SafetyPackId), null];
const audiences = ['unstated', 'adults', 'includes_minors', null] as const;

const blocks: Record<string, string> = {};
for (const pack of packs) {
  for (const audienceAge of audiences) {
    for (const helpline of [null, '1800 123 4567']) {
      for (const hasCreateTool of [false, true]) {
        const key = [
          pack,
          audienceAge,
          helpline ? 'helpline' : '-',
          hasCreateTool ? 'create' : '-',
        ].join('|');
        blocks[key] = packRulesBlock(pack, [], {
          audienceAge,
          helpline,
          hasCreateTool,
        });
      }
    }
  }
}

const ids = Object.values(SafetyPackId) as string[];
const members = (has: (id: string) => boolean) => ids.filter(has).sort();

const golden = {
  note: 'Recorded on master c647a1697 before GR1 (packs as rule data). Do not edit by hand.',
  rules: Object.fromEntries(
    ids.map((id) => [id, SAFETY_PACKS[id as SafetyPackId].rules]),
  ),
  base: BASE_SAFETY_RULES,
  minors: MINORS_SAFETY_RULES,
  sets: {
    finalOnly: members((id) => FINAL_ONLY_PACKS.has(id)),
    diagnosis: members((id) => DIAGNOSIS_PACKS.has(id)),
    mind: ['mental_health', 'minors'], // MIND_PACKS (not exported on master)
    medical: members((id) => MEDICAL_PACKS.has(id)),
    hopeless: members((id) => HOPELESS_PACKS.has(id)),
    health: members(isHealthPack),
    helpline: members(isHelplinePack),
    prechatMinors: ['minors'], // prechatFor: `safetyPack !== 'minors'` on master
    requiredClassifier: members(
      (id) =>
        SAFETY_PACKS[id as SafetyPackId].requiredSettings
          .crisisClassifierEnabled,
    ),
    clinicalAdviceCheck: ['medical', 'mental_health', 'pharmacy'], // ally-ai HEALTH_PACKS on master
    eligibilityCheck: ['legal_financial'], // ally-ai guards_eligibility on master (plus the services template)
  },
  blocks,
};

writeFileSync(
  join(__dirname, 'pack-rules.golden.json'),
  JSON.stringify(golden, null, 2) + '\n',
);
console.log(`recorded ${Object.keys(blocks).length} blocks`);

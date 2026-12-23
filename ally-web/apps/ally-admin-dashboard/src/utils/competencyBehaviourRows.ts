import { BEHAVIOUR_STATES } from "@constants";
import {
  CompetencyBehavioursResponse,
  enumBehaviourInstructionCategory,
  HelperTagItem,
} from "@types";

const behaviourRow = (
  category: enumBehaviourInstructionCategory,
  behaviours: HelperTagItem[],
  competencyId: string,
) => ({
  // A stable per-row id is required: the behaviour table identifies the row
  // to mutate by id (rowId), and its edit handler ignores changes whose
  // rowId is null — so without this, the × (remove) and + (add) controls on
  // auto-populated rows would be no-ops.
  id: `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  category,
  behaviors: behaviours,
  competencyId,
  instructions: [] as string[],
  stateInstructions: BEHAVIOUR_STATES.map(state => ({
    stateId: state.stateId,
    instruction: "",
  })),
});

/**
 * The scoring rubric rows a competency contributes, as the Competency picker writes them: one
 * "should do" row with its helpful behaviours and one "should not do" row with its unhelpful
 * ones, each tagged with the competency so a later edit is attributable to it.
 */
export const competencyBehaviourRows = (
  competencyId: string,
  mapping: CompetencyBehavioursResponse,
) => {
  const rows = [];
  if (mapping.helpful.length) {
    rows.push(
      behaviourRow(
        enumBehaviourInstructionCategory.HELPER_SHOULD_DO,
        mapping.helpful,
        competencyId,
      ),
    );
  }
  if (mapping.unhelpful.length) {
    rows.push(
      behaviourRow(
        enumBehaviourInstructionCategory.HELPER_SHOULD_NOT_DO,
        mapping.unhelpful,
        competencyId,
      ),
    );
  }
  return rows;
};

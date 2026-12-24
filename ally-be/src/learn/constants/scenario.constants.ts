import { DynamicBranchShortcut } from '../enum/dynamic-branch-shortcut.enum';

export const MAX_CUSTOM_FIELDS_COUNT = 3;
export const MAX_TERMINATION_EVENT_COUNT = 10;

export const BRANCHING_INSTRUCTION_DYNAMIC_SHORTCUTS: string[] = [
  DynamicBranchShortcut.CHAT_SUMMARY,
  DynamicBranchShortcut.LAST_HELPER_UTTERANCE,
  DynamicBranchShortcut.LLM_RESPONSE,
  DynamicBranchShortcut.YOUR_CONTEXT,
];

// Timer validation constants
export const LOWER_MAX_TIMER_VALUE = '00:05:00'; // 5 minutes
export const UPPER_MAX_TIMER_VALUE = '02:00:00'; // 2 hours

export const MAX_KNOWLEDGE_SOURCES_COUNT = 50;

export const SCENARIO_FIELDS = {
  TITLE: 'title',
  DESCRIPTION: 'description',
};

/** A Lab roleplay plays from the Lab's code, which a copy can't take along. */
export const LAB_ROLEPLAY_DUPLICATE_MESSAGE =
  "This roleplay is built in the Roleplay Lab and can't be copied. Turn it into a normal roleplay first, or build a new one in the Lab.";

/** A Lab roleplay is taken away from learners by withdrawing it in the Lab. */
export const LAB_ROLEPLAY_DELETE_MESSAGE =
  'This roleplay is built in the Roleplay Lab. Withdraw it in Roleplay Lab → Releases instead of deleting it here.';

/** A Lab roleplay has no Studio versions: it changes in the Lab. */
export const LAB_ROLEPLAY_VERSION_MESSAGE =
  'This roleplay is built in the Roleplay Lab and changes there. Turn it into a normal roleplay before making versions of it.';

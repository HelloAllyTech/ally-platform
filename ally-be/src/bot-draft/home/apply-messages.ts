/**
 * What the owner is told when a change to their instructions is refused or can't be checked
 * (deck §25). A leaf module: the Apply-time safety checks (`working-copy/`) need these words, and
 * importing them from `assistant-home.service` closed an import cycle through the publish service
 * that left Nest a provider undefined at boot.
 */

/** "Your instructions" refused because they'd weaken a safety rule. */
export const SAFETY_CONFLICT_MESSAGE =
  "That would weaken a safety rule, so it can't be saved. Safety rules always come first.";

/** "Your instructions" couldn't be checked, so they weren't saved. */
export const CHECK_UNAVAILABLE_MESSAGE =
  "Couldn't check this right now. Try again in a minute.";

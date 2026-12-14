/**
 * Which runtime engine plays a scenario.
 *
 * - SIMULATION — the studio scenario (prompt + metadata fan-out, dispatched to
 *   the default LiveKit agent).
 *
 * - ROLEPLAY_LAB — a Roleplay Lab roleplay (code in ally-ai-learn
 *   `app/roleplays/`) that Ally staff released to organizations from the Lab.
 *   The scenario row is a shell for the Simulations list, Courses and the org
 *   and cohort controls: no prompt, no metadata fan-out. It is played through
 *   `POST /v1/learn/lab-roleplays/:scenarioId/sessions` (dispatch kind
 *   `roleplay_lab`), never `scenario-session-start`; its link to the Lab
 *   roleplay is `roleplay_lab_releases` (src/roleplay-lab-release/).
 *
 * `scenarios.engine` is a bare varchar, so a new value needs no migration on
 * a hot table.
 *
 * Stored as a bare varchar on `scenarios.engine` (default 'SIMULATION').
 */
export enum ScenarioEngine {
  SIMULATION = 'SIMULATION',
  ROLEPLAY_LAB = 'ROLEPLAY_LAB',
}

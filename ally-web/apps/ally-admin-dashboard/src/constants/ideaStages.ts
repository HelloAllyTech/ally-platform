/**
 * The ONE set of Roadmap stage words (US-01, owner 2026-11-28), keyed by the server's `ideaStage`.
 * `en.roadmapV2.stages` is this object; surfaces that can't import the whole `en` bundle (the PM
 * Agent's Suggested drafts) import it from here. Nothing else may spell a stage.
 */
export const IDEA_STAGE_WORDS: Record<string, string> = {
  rough_idea: "Rough idea",
  drafted: "Drafted",
  planning: "Planning",
  planned: "Planned",
  building: "Building",
  released: "Released",
  not_pursuing: "Not pursuing",
  // Put away by hand from its card (2026-12-02); its own tab, left out of All.
  archived: "Archived",
};

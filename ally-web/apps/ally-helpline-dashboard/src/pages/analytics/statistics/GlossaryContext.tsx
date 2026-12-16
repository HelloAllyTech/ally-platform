import { createContext, useContext } from "react";

/** Opens the "How Statistics counts things" panel, optionally at one term. */
export interface GlossaryControls {
  openGlossary: (term?: string) => void;
}

export const GlossaryContext = createContext<GlossaryControls>({ openGlossary: () => undefined });

export const useGlossary = (): GlossaryControls => useContext(GlossaryContext);

/** The defined words, in the order the panel lists them. Each has strings under `statisticsLibrary.glossary.terms`. */
export const GLOSSARY_TERM_ORDER = [
  "learnersCounted",
  "periodButtons",
  "activeLearner",
  "completedSession",
  "scoredSession",
  "learnerStatusActivity",
  "courseStarted",
  "typical",
  "change",
  "cohort",
  "moduleLevel",
  "skillLevel",
  "trust",
  "smallSample",
] as const;

import React from "react";

import { useSearchParams } from "react-router-dom";

import { OnboardingFlow } from "./flow/OnboardingFlow";
import { OnboardingSession } from "./OnboardingSession";

/**
 * `/assistants/new/:draftId`: the new onboarding (UX3 Part 2). `?classic` opens the Build screen
 * that came before it, for a setup that was started there (it keeps its laptop-only gate).
 */
export const NewAssistantSession: React.FC = () => {
  const [params] = useSearchParams();
  return params.has("classic") ? <OnboardingSession /> : <OnboardingFlow />;
};

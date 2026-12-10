import React from "react";

import { useParams, useSearchParams } from "react-router-dom";

import { useGetWorkingCopyQuery } from "@api";
import { Orb } from "@components/v2";

import { OnboardingFlow } from "./flow/OnboardingFlow";
import { OnboardingSession } from "./OnboardingSession";
import { TEMPLATE_PARAM } from "./TemplateLanding";

import "./create/build.css";

/**
 * `/assistants/new/:draftId`: which screen a setup opens on.
 *
 * - The Create and Build screen (copilot, form and the test chatbot) for a good bot started from a
 *   template with the saved copilot on (`?template=` on its first visit, and the build mode stored
 *   on the draft for every later one), for one started on that screen before, and on `?classic`.
 * - Otherwise the new onboarding (UX3 Part 2), one question per screen: Start from scratch, and
 *   everything started while the copilot is off.
 *
 * `?classic` keeps its laptop-only gate when the copilot is off.
 */
export const NewAssistantSession: React.FC = () => {
  const { draftId = "" } = useParams<{ draftId: string }>();
  const [params] = useSearchParams();
  const asked = params.has("classic") || params.has(TEMPLATE_PARAM);
  // The same query the build screen reads, so nothing is fetched twice.
  const copy = useGetWorkingCopyQuery(draftId, { skip: !draftId || asked });

  if (asked || copy.data?.buildMode) return <OnboardingSession />;
  // Read before choosing, so neither screen flashes before the other.
  if (copy.isLoading) {
    return (
      <div className="ally-v2 ally-gb ally-build ally-build--loading" aria-busy="true">
        <Orb size={48} working />
      </div>
    );
  }
  return <OnboardingFlow />;
};

import React from "react";

import { OnboardingSession } from "./OnboardingSession";

/**
 * `/assistants/new/:draftId`: a new good bot's workspace, opening on the copilot's start (Good Bots
 * phase 3: the seven-screen New form is retired). `?classic`, from before, lands here too.
 */
export const NewAssistantSession: React.FC = () => <OnboardingSession />;

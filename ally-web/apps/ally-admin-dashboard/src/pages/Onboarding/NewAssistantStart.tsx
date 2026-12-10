import React, { useMemo } from "react";

import { useSearchParams } from "react-router-dom";

import { useGetAssistantCopilotStatusQuery, useGetTemplateCatalogueQuery } from "@api";
import { Orb } from "@components/v2";

import { SCRATCH } from "./flow/groups";
import { OnboardingFlow } from "./flow/OnboardingFlow";
import { startTemplates } from "./flow/startList";
import { TemplateLanding } from "./TemplateLanding";

import "./create/build.css";

/**
 * `/assistants/new`: where a pick on the Create tab (or the landing page, carried through sign-in)
 * arrives as `?start=<template id>&go=1`. With the saved copilot on and a template that is on offer,
 * it goes straight to the copilot-and-preview screen (`TemplateLanding`). Anything else — Start
 * from scratch, no `go`, an unknown id, the copilot off — opens the one-question-per-screen setup,
 * as before.
 */
export const NewAssistantStart: React.FC = () => {
  const [params] = useSearchParams();
  const start = params.get("start");
  const carriesOn = params.get("go") === "1" && Boolean(start) && start !== SCRATCH;
  const status = useGetAssistantCopilotStatusQuery(undefined, { skip: !carriesOn });
  const catalogue = useGetTemplateCatalogueQuery(undefined, { skip: !carriesOn });
  const offered = useMemo(
    () => (carriesOn ? startTemplates(catalogue.data).some(t => t.id === start) : false),
    [carriesOn, catalogue.data, start],
  );

  if (!carriesOn) return <OnboardingFlow />;
  if (status.isLoading || catalogue.isLoading) {
    return (
      <div className="ally-v2 ally-gb ally-build ally-build--loading" aria-busy="true">
        <Orb size={48} working />
      </div>
    );
  }
  if (status.data?.enabled && offered && start) return <TemplateLanding templateId={start} />;
  return <OnboardingFlow />;
};

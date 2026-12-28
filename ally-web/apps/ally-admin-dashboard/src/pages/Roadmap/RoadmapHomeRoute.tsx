import React from "react";

import { Navigate } from "react-router-dom";

import { hubClosesOldRoadmap } from "@utils";

import { hubPath } from "../ProductHub/hubRoutes";
import { useRoadmapAccess } from "./hooks/useRoadmapAccess";

/** The old Roadmap's list and voting: a Product Hub holder lands on the Hub's Roadmap (12-28). */
export const RoadmapHomeRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { features } = useRoadmapAccess();
  return hubClosesOldRoadmap(features) ? (
    <Navigate to={hubPath.roadmap()} replace />
  ) : (
    <>{children}</>
  );
};

import React from "react";

import { MotionConfig, motion } from "framer-motion";
import { Link, Navigate, useLocation } from "react-router-dom";

import { ROUTES, en } from "@constants";
import { hubTakesOverOldRoadmap } from "@utils";

import { motionTransition, useReducedMotionPreference } from "../../motion";
import { hubPath } from "../ProductHub/hubRoutes";
import { DraftView } from "./drafts/DraftView";
import { useCanFileIdeas } from "./hooks/useCanFileIdeas";
import { useRoadmapAccess } from "../Opportunity/access/useRoadmapAccess";
import { useRoadmapBreakpoint } from "../Opportunity/hooks/useRoadmapBreakpoint";

/**
 * `/roadmap/new`: New idea (§4.2). An empty draft page, private from the start; the first words
 * make the draft and its code, and the page moves to `/roadmap/i/:code` without a jump. The
 * decline note's "New idea" arrives with the author's text in router state (never in the URL).
 */
export const RoadmapNewIdeaPage: React.FC = () => {
  const breakpoint = useRoadmapBreakpoint();
  const reduced = useReducedMotionPreference();
  const location = useLocation();
  const initialText = (location.state as { text?: string } | null)?.text ?? "";
  const canFile = useCanFileIdeas();
  const { features } = useRoadmapAccess();
  // Someone with the Product Hub adds ideas there (12-28).
  if (hubTakesOverOldRoadmap(features)) return <Navigate to={hubPath.home()} replace />;
  // Same rule as the bulb and the server (US-10): without it the page says why, once, instead of
  // offering a form whose every save fails.
  if (!canFile) {
    const copy = en.roadmapV2.draft.cannotFile;
    return (
      <div className="flex h-full min-h-0 flex-col gap-3 bg-white p-6" role="alert">
        <h1 className="m-0 text-base font-semibold text-typography-primary">{copy.title}</h1>
        <p className="m-0 max-w-prose text-sm text-typography-secondary">{copy.body}</p>
        <Link
          to={ROUTES.ROADMAP}
          className="inline-flex h-11 items-center text-sm text-primary-700"
        >
          ‹ {copy.back}
        </Link>
      </div>
    );
  }
  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
      <motion.div
        className="flex h-full min-h-0 flex-col overflow-hidden bg-white"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={motionTransition("fast", "productive", reduced)}
      >
        <div className="flex h-12 items-center px-2">
          <Link
            to={ROUTES.ROADMAP}
            className="inline-flex h-11 items-center px-2 text-sm text-primary-700"
          >
            ‹ {en.roadmapV2.backToQueue}
          </Link>
        </div>
        <DraftView breakpoint={breakpoint} initialText={initialText} />
      </motion.div>
    </MotionConfig>
  );
};

import React, { useEffect, useState } from "react";

import { Close } from "@icons";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";

import { en } from "@constants";

import { RoadmapTopNav } from "./components/RoadmapTopNav";
import { MovedState, movedStateOf } from "./utils/redirects";
import { motionTransition, useReducedMotionPreference } from "../../../motion/index";
import { RoadmapIconButton } from "../../Opportunity/components/RoadmapIconButton";
import { useRoadmapBreakpoint } from "../../Opportunity/hooks/useRoadmapBreakpoint";

/** "Builder is now Roadmap → Needs you", for a page an old link landed on (§4.15). */
export const MovedBanner: React.FC<{ moved: MovedState; onDismiss: () => void }> = ({
  moved,
  onDismiss,
}) => {
  const reduced = useReducedMotionPreference();
  const copy = en.roadmapV2Tools.moved;
  return (
    <motion.div
      role="status"
      className="flex items-center gap-2 border-b border-primary-200 bg-primary-50 px-4 py-2 text-sm text-typography-900"
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={motionTransition("moderate", "productive", reduced)}
    >
      <span className="min-w-0 flex-1">
        {copy.banner(copy.from[moved.from] ?? moved.from, copy.landed[moved.landed] ?? "")}
      </span>
      <RoadmapIconButton label={copy.dismiss} onClick={onDismiss} large>
        <Close size={16} aria-hidden />
      </RoadmapIconButton>
    </motion.div>
  );
};

/**
 * Wraps the two pages left of the old Roadmap (Agent, Settings): their top bar, drawn once so it
 * never remounts between them, and the banner an old link lands with (§4.15).
 */
export const RoadmapFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const breakpoint = useRoadmapBreakpoint();

  const [moved, setMoved] = useState<MovedState | null>(() => movedStateOf(location.state));
  useEffect(() => {
    const next = movedStateOf(location.state);
    if (next) setMoved(next);
  }, [location.state]);
  const dismissMoved = () => {
    setMoved(null);
    // Drop the state so Back/refresh doesn't bring the banner back.
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* A phone's pages draw their own title bar instead. */}
      {breakpoint !== "phone" && <RoadmapTopNav phone={false} />}
      <AnimatePresence initial={false}>
        {moved && <MovedBanner key="moved" moved={moved} onDismiss={dismissMoved} />}
      </AnimatePresence>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
};

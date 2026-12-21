import React from "react";

import { Link } from "react-router-dom";

import { hubPath } from "../hubRoutes";
import { strategyHubCopy as c } from "./copy";

/**
 * Strategy's questions are answered in Decisions and nowhere else (owner, 2026-12-19), so the
 * Questions view of the Strategy page, for someone who holds the Hub, only says where they went.
 */
export const StrategyQuestionsMoved: React.FC = () => (
  <section
    data-testid="strategy-questions-moved"
    className="flex flex-col gap-2 border border-solid border-border-light bg-white p-5"
  >
    <p className="m-0 text-sm text-typography-900">{c.questionsMoved}</p>
    <Link to={hubPath.needsYou()} className="self-start text-sm text-primary-500">
      {c.openDecisions}
    </Link>
  </section>
);

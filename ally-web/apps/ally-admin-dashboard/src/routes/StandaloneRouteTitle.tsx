import React from "react";

import { matchPath, useLocation } from "react-router-dom";

import { ROUTES, en } from "@constants";

import { useDocumentTitle } from "./useDocumentTitle";

/**
 * Address → tab name for the pages AdminShell does not title: those outside the shell, and the
 * few inside it that its page table lacks (the public directory and the Roadmap pick write their own). Built on use, so a test that mocks `@constants`
 * with only a few routes still loads.
 */
const titles = (): [string | undefined, string][] => {
  const p = en.nav?.pages;
  return [
    [ROUTES.LOGIN, p?.signIn],
    [ROUTES.MAGIC_VERIFY, p?.signIn],
    [ROUTES.ASSISTANT_INVITE, p?.invite],
    [ROUTES.TERMS, p?.terms],
    [ROUTES.PRIVACY, p?.privacy],
    [ROUTES.EVALUATE, p?.evaluatorSignIn],
    [ROUTES.EVALUATE_RECORDS, p?.evaluatorRecords],
    [ROUTES.EVALUATE_RECORD?.(":assignmentId"), p?.evaluatorRecord],
    [ROUTES.SIMULATION_PREVIEW?.(":id"), p?.roleplayPreview],
    // Inside the shell, but not in its page table (`routeMeta`), so it leaves their names alone.
    [ROUTES.DESIGN_SYSTEM, p?.designSystem],
    [ROUTES.LANDING_PAGES, p?.landingPages],
    [ROUTES.LANDING_PAGE, p?.landingPage],
    [ROUTES.BUG_HUNTER_V2_REPORT?.(":id"), p?.bugReport],
    [ROUTES.COURSE_LAB, p?.courseLab],
    [ROUTES.CONNECT_CLAUDE_CODE, p?.connectClaudeCode],
  ];
};

export const StandaloneRouteTitle: React.FC = () => {
  const { pathname } = useLocation();
  const title = titles().find(([path]) => path && matchPath(path, pathname))?.[1];
  useDocumentTitle(title, Boolean(title));
  return null;
};

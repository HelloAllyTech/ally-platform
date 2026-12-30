import React from "react";

import { matchPath, useLocation } from "react-router-dom";

import { ROUTES, en } from "@constants";

import { useDocumentTitle } from "./useDocumentTitle";

/**
 * Address → tab name for the pages outside the shell (AdminShell titles the rest; the public
 * directory and the Roadmap pick write their own). Built on use, so a test that mocks `@constants`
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
    // Inside the shell, but not in its page table (`routeMeta`).
    [ROUTES.BUG_HUNTER_V2_REPORT?.(":id"), p?.bugReport],
  ];
};

export const StandaloneRouteTitle: React.FC = () => {
  const { pathname } = useLocation();
  const title = titles().find(([path]) => path && matchPath(path, pathname))?.[1];
  useDocumentTitle(title, Boolean(title));
  return null;
};

import { FC, useEffect } from "react";

import { useTranslation } from "react-i18next";
import { matchPath, useLocation } from "react-router-dom";

import { ROUTES } from "@constants";

import { setTitlePage } from "../../branding/documentTitle";

/**
 * Address → the translation key of the page's name. Pages that write their own title (blog,
 * self-checks, the Handbook, course and landing pages, the text-helpline talker page) are left
 * out. Built on use, so a test that mocks `@constants` with only a few routes still loads.
 */
const titleKeys = (): [string | undefined, string][] => [
  [ROUTES.LOGIN, "homeV2.suggestions.signin"],
  [ROUTES.MAGIC_VERIFY, "homeV2.suggestions.signin"],
  [ROUTES.PARTNER_SSO_COMPLETE, "homeV2.suggestions.signin"],
  [ROUTES.HOME_V2, "homeV2.suggestions.signin"],
  [ROUTES.SUSPENDED_USER, "suspended.title"],
  [ROUTES.TERMS, "terms.title"],
  [ROUTES.PRIVACY, "homeV2.index.privacy"],
  [ROUTES.LEARN, "nav.tabs.learn"],
  [ROUTES.SCENARIO, "nav.tabs.learn"],
  [ROUTES.PATHWAY, "nav.tabs.learn"],
  [ROUTES.CASE, "nav.tabs.learn"],
  [ROUTES.TRACK, "nav.tabs.learn"],
  [ROUTES.TRACK_ITEM, "nav.tabs.learn"],
  [ROUTES.JOURNEY, "nav.tabs.learn"],
  [ROUTES.TRACK_PROGRESS, "tracks2.progressDashboard.title"],
  [ROUTES.SIMULATION, "statisticsLibrary.roleplay.title"],
  [ROUTES.SIMULATION_SUMMARY_FULL, "statisticsLibrary.roleplay.title"],
  [ROUTES.LAB_ROLEPLAY, "statisticsLibrary.roleplay.title"],
  [ROUTES.LAB_ROLEPLAY_RESULTS, "statisticsLibrary.roleplay.title"],
  [ROUTES.AUDIO_CALL, "nav.tabs.sessions"],
  [ROUTES.SUMMARY, "nav.tabs.sessions"],
  [ROUTES.SCRIBE_LOGS, "nav.tabs.scribeLogs"],
  [ROUTES.ROLEPLAY_LOGS, "nav.tabs.roleplayLogs"],
  [ROUTES.ARCHIVES, "calls.archives.title"],
  [ROUTES.ANALYTICS, "nav.tabs.statistics"],
  [ROUTES.STRESS_BUSTER, "tracks2.breathing.title"],
  [ROUTES.SEARCH, "nav.tabs.search"],
  [ROUTES.REVIEW, "nav.tabs.review"],
  [ROUTES.SIMULATION_REVIEW_DETAILS, "nav.tabs.review"],
  [ROUTES.SCRIBE_REVIEW_DETAILS, "nav.tabs.review"],
  [ROUTES.ACHIEVEMENTS_VIEW_ALL, "achievements.title"],
  [ROUTES.COMMUNITY_LEADERBOARD, "nav.tabs.community"],
  [ROUTES.PROGRESS, "nav.tabs.progress"],
  [ROUTES.CHARACTER_LIBRARY, "nav.tabs.characterLibrary"],
  [ROUTES.CHARACTER_LIBRARY_INTERVIEW, "nav.tabs.characterLibrary"],
  [ROUTES.ORG_BRANDING, "nav.tabs.branding"],
  [ROUTES.HELPLINE, "nav.tabs.helpline"],
  [ROUTES.HELPLINE_CHAT, "nav.tabs.helpline"],
  [ROUTES.HELPLINE_HISTORY, "helplineWorkspace.history.title"],
  [ROUTES.HELPLINE_MONITOR, "helplineWorkspace.monitor.title"],
  [ROUTES.HELPLINE_QA, "helplineWorkspace.qa.title"],
  [ROUTES.HELPLINE_QA_DETAIL, "helplineWorkspace.qa.title"],
  [ROUTES.HELPLINE_TEAM, "helplineWorkspace.team.title"],
];

/** Keeps the tab title on the current page. Mount before `<Routes>`, so a page's own title wins. */
export const RouteTitle: FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const match = titleKeys().find(([path]) => path && matchPath(path, pathname));
  const name = match ? t(match[1]) : "";

  useEffect(() => {
    setTitlePage(name);
  }, [name, pathname]);

  return null;
};

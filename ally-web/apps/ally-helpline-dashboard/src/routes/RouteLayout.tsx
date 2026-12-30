import { lazy, Suspense } from "react";

import { Route, Routes, BrowserRouter } from "react-router-dom";

import { ROUTES } from "@constants";
import {
  Health,
  Login,
  Learn,
  MagicLinkVerify,
  PartnerSsoComplete,
  Scenario,
  CaseTrackDetails,
  TrackOverview,
  TrackPlayer,
  TrackProgress,
  CourseLandingSwitch,
  GuidedCourseGate,
  CourseChat,
  SuspendedUser,
  ImpersonateHandler,
  Terms,
  Privacy,
  Blog,
  BlogPost,
  BlogReview,
  Changelog,
  Roadmap,
  Sjt1,
  SjtEdit,
  SjtReport1,
  HelplineTalk,
  HomeV2,
  LandingPublicPage,
} from "@pages";

import { PageviewTracker } from "../analytics";
import { RouteTitle } from "./components/RouteTitle";
import HybridRouteLayout from "./HybridRouteLayout";
import PrivateRouteLayout from "./PrivateRouteLayout";
import PublicLayout from "./PublicRouteLayout";

// The Handbook reader is its own chunk: its Markdown renderer and (lazily) mermaid
// never weigh on the rest of the app.
const BookApp = lazy(() => import("../pages/book/BookApp"));

const RouteLayout = () => {
  return (
    <BrowserRouter>
      {/* Fires $pageview to PostHog on every route transition */}
      <PageviewTracker />
      <RouteTitle />
      <Routes>
        {/* Public Routes */}
        <Route element={<PublicLayout />}>
          <Route path={ROUTES.LOGIN} element={<Login />} />
          <Route path={ROUTES.IMPERSONATE} element={<ImpersonateHandler />} />
          <Route path={ROUTES.HEALTH} element={<Health />} />
          <Route path={ROUTES.MAGIC_VERIFY} element={<MagicLinkVerify />} />
          <Route path={ROUTES.PARTNER_SSO_COMPLETE} element={<PartnerSsoComplete />} />
          {/* Legal pages — public, accessible whether or not signed in */}
          <Route path={ROUTES.TERMS} element={<Terms />} />
          <Route path={ROUTES.PRIVACY} element={<Privacy />} />
          {/* Blog — public, accessible whether or not signed in */}
          <Route path={ROUTES.BLOG} element={<Blog />} />
          <Route path={ROUTES.BLOG_REVIEW} element={<BlogReview />} />
          <Route path={ROUTES.BLOG_POST} element={<BlogPost />} />
          <Route path={ROUTES.CHANGELOG} element={<Changelog />} />
          <Route path={ROUTES.ROADMAP} element={<Roadmap />} />
          {/* Standalone situational-judgement self-check — no nav, no sign-in */}
          <Route path={ROUTES.SJT1} element={<Sjt1 />} />
          {/* Same page, every line editable in place — see SjtEdit */}
          <Route path={ROUTES.SJT1_EDIT} element={<SjtEdit />} />
          {/* Teacher readiness report for school leadership — no nav, no sign-in */}
          <Route path={ROUTES.SJT_REPORT1} element={<SjtReport1 />} />
          {/* Text helpline talker page — anonymous, no nav, no sign-in. Uses its
              own API slice so a rejected guest token never logs anyone out. */}
          <Route path={ROUTES.TALK} element={<HelplineTalk />} />
          {/* Conversational homepage, trialled beside /login — no nav, sign-in
              happens inside the conversation */}
          <Route path={ROUTES.HOME_V2} element={<HomeV2 />} />
          {/* The public Handbook — no nav, no sign-in; its own theme island */}
          <Route
            path={ROUTES.BOOK}
            element={
              <Suspense fallback={null}>
                <BookApp />
              </Suspense>
            }
          />
          {/* An admin-designed landing page at /<tenant code>/<slug>. Not a landing page (an app
              address, or nothing published there)? Then it is the app's own route. */}
          <Route
            path={ROUTES.LANDING_PAGE}
            element={<LandingPublicPage fallback={<PrivateRouteLayout />} />}
          />
        </Route>

        {/* Hybrid routes - routes which are public but have navbar upon login */}
        <Route element={<HybridRouteLayout />}>
          <Route path={ROUTES.LEARN} element={<Learn />} />
          <Route path={ROUTES.SCENARIO} element={<Scenario />} />
          <Route path={ROUTES.PATHWAY} element={<CaseTrackDetails type="track" />} />
          <Route path={ROUTES.CASE} element={<CaseTrackDetails type="case" />} />
          {/* Track 2.0 (multi-component learning tracks) */}
          <Route path={ROUTES.TRACK} element={<TrackOverview />} />
          <Route path={ROUTES.TRACK_ITEM} element={<TrackPlayer />} />
          <Route path={ROUTES.TRACK_PROGRESS} element={<TrackProgress />} />
          {/* A course's public share link — outline for anyone, login on Start */}
          {/* A guided course opens as Ally's journey; `?view=classic` keeps the landing. */}
          <Route path={ROUTES.COURSE_LANDING} element={<CourseLandingSwitch />} />
          {/* Ally's guided journey (dark launch): opens only when the guide is on
              for the course, otherwise the classic course */}
          <Route path={ROUTES.JOURNEY} element={<GuidedCourseGate />} />
          <Route path={ROUTES.COURSE_CHAT} element={<CourseChat />} />
        </Route>

        {/* Private Routes */}
        <Route path="/*" element={<PrivateRouteLayout />} />
        <Route path={ROUTES.SUSPENDED_USER} element={<SuspendedUser />} />
      </Routes>
    </BrowserRouter>
  );
};

export default RouteLayout;

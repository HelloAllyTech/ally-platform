import { FC } from "react";

import { useTranslation } from "react-i18next";
import { Outlet, useLocation } from "react-router-dom";

import { ColorModeToggle } from "@ally-ui-mono/design-system";
import { ROUTES } from "@constants";

import { MainRegion, SkipToContent } from "./components/MainLandmark";

// "/book/:slug/*" -> "/book/": every address under it.
const BOOK_PREFIX = ROUTES.BOOK.split(":")[0];

/**
 * Every public page (sign-in, legal, blog, self-checks) has no sidebar, so the light/dark switch lives
 * in the shell. The sign-in page is a full-bleed picture: there it floats in the top-right corner, on
 * a surface of its own, because a bare icon would be swallowed. Every other page gets a strip of its
 * own above the content, so the switch never sits on a page's toolbar or header at any width.
 */
const PublicLayout: FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // The blog has a header of its own, with the switch in it; a second one would sit on its button.
  const hasOwnSwitch = pathname === ROUTES.BLOG || pathname.startsWith(`${ROUTES.BLOG}/`);
  const floats = pathname === ROUTES.LOGIN;
  // The Handbook is its own app: its skip link and its `<main>` are drawn by its own shell.
  const ownsMain = pathname.startsWith(BOOK_PREFIX);
  const toggle = (
    <div
      className="rounded-ds-control border border-ds-line bg-ds-surface"
      data-testid="public-color-mode"
    >
      <ColorModeToggle
        switchToDarkLabel={t("nav.colorMode.switchToDark")}
        switchToLightLabel={t("nav.colorMode.switchToLight")}
        testId="public-color-mode-toggle"
      />
    </div>
  );
  return (
    <div>
      {!ownsMain && <SkipToContent />}
      {!hasOwnSwitch &&
        (floats ? (
          <div className="fixed right-3 top-3 z-50">{toggle}</div>
        ) : (
          <div
            className="flex justify-end px-3 pt-3 bg-ds-paper"
            data-testid="public-color-mode-strip"
          >
            {toggle}
          </div>
        ))}
      {ownsMain ? (
        <Outlet />
      ) : (
        <MainRegion>
          <Outlet />
        </MainRegion>
      )}
    </div>
  );
};

export default PublicLayout;

import { FC } from "react";

import { useTranslation } from "react-i18next";
import { Outlet, useLocation } from "react-router-dom";

import { ColorModeToggle } from "@ally-ui-mono/design-system";
import { ROUTES } from "@constants";

/**
 * Every public page (sign-in, legal, blog, self-checks) has no sidebar, so the light/dark switch sits in
 * the top-right corner, on a surface of its own: the sign-in picture would swallow a bare icon.
 */
const PublicLayout: FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // The blog has a header of its own, with the switch in it; a floating one would sit on its button.
  const hasOwnSwitch = pathname === ROUTES.BLOG || pathname.startsWith(`${ROUTES.BLOG}/`);
  return (
    <div>
      {!hasOwnSwitch && (
        <div
          className="fixed right-3 top-3 z-50 rounded-ds-control border border-ds-line bg-ds-surface"
          data-testid="public-color-mode"
        >
          <ColorModeToggle
            switchToDarkLabel={t("nav.colorMode.switchToDark")}
            switchToLightLabel={t("nav.colorMode.switchToLight")}
            testId="public-color-mode-toggle"
          />
        </div>
      )}
      <Outlet />
    </div>
  );
};

export default PublicLayout;

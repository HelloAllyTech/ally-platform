import React from "react";

import { Link } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";
import { ColorModeToggle } from "@components/color-mode-toggle/ColorModeToggle";
import { ROUTES } from "@constants";
import { useUser } from "@hooks";

import { DIR } from "./copy";

/** The frame around the directory, which has no side navigation: the product name and who is signed in. */
export const DirectoryHeader: React.FC = () => {
  const { user, logout } = useUser();
  return (
    <header
      data-testid="directory-header"
      className="flex h-12 shrink-0 items-center gap-3 border-b border-border-light bg-white px-4"
    >
      <Link
        to={ROUTES.DIRECTORY}
        className="flex min-h-10 items-center gap-2 font-secondary text-lg font-semibold tracking-[-0.03em]"
      >
        <span>{DIR.wordmarkName}</span>
        <span className="bg-ds-accent px-2 pb-0.5 leading-tight text-ds-on-accent">
          {DIR.product}
        </span>
      </Link>
      {/* One group at the far end, so on a phone (no address) the switch and Log out still sit at
          the right edge instead of beside the name. */}
      <div className="ml-auto flex items-center gap-3">
        <span className="ds-type-caption text-typography-600 max-md:hidden">
          {user?.email ?? ""}
        </span>
        <ColorModeToggle />
        <Button variant="ghost" onClick={() => logout()} data-testid="directory-logout">
          {DIR.logOut}
        </Button>
      </div>
    </header>
  );
};

import React from "react";

import { useHref, useNavigate, type To } from "react-router-dom";

import { Link } from "@ally-ui-mono/design-system";

/**
 * The library link for an in-app route: a real anchor (so it opens in a new tab or is copied), and a
 * plain left click goes there through the router without a page load.
 */
export const RouteLink: React.FC<{ to: To; children: React.ReactNode }> = ({ to, children }) => {
  const href = useHref(to);
  const navigate = useNavigate();
  return (
    <Link
      href={href}
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
          return;
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </Link>
  );
};

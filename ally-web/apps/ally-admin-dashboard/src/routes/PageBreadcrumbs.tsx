import React from "react";

import { Link } from "react-router-dom";

import { en } from "@constants";

import type { Crumb } from "./routeMeta";

const liClass = (oneLine: boolean, index: number, isLast: boolean, count: number): string => {
  if (!oneLine) return "";
  if (isLast) return "min-w-0";
  // The section heads the trail; a phone has no room for it (the Hub's tabs say where you are).
  if (index === 0 && count > 2) return "shrink-0 max-sm:hidden";
  return "shrink-0";
};

/**
 * A slim "Section › Page › Detail" trail above the page. The last crumb is the current page.
 * `oneLine` (the Product Hub's top): the trail never wraps. On a phone the section ("Product") is
 * left out, and the last crumb truncates with its full text on hover.
 */
export const PageBreadcrumbs: React.FC<{ crumbs: Crumb[]; oneLine?: boolean }> = ({
  crumbs,
  oneLine = false,
}) => {
  if (crumbs.length === 0) return null;
  return (
    <nav
      aria-label={en.nav.breadcrumbLabel}
      data-testid="admin-breadcrumbs"
      className="shrink-0 border-b border-border-light bg-white px-4 py-2 font-primary text-sm text-typography-600 lg:px-6"
    >
      <ol
        className={`m-0 flex list-none items-center gap-1.5 p-0 ${
          oneLine ? "flex-nowrap whitespace-nowrap" : "flex-wrap"
        }`}
      >
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          return (
            <li
              key={`${index}-${crumb.label}`}
              className={`flex items-center gap-1.5 ${liClass(oneLine, index, isLast, crumbs.length)}`}
            >
              {index > 0 && (
                <span aria-hidden="true" className={oneLine && index === 1 ? "max-sm:hidden" : ""}>
                  ›
                </span>
              )}
              {crumb.to && !isLast ? (
                <Link to={crumb.to} className="hover:text-typography-900 hover:underline">
                  {crumb.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  title={oneLine && isLast ? crumb.label : undefined}
                  className={
                    isLast
                      ? `font-medium text-typography-900 ${oneLine ? "block min-w-0 truncate" : ""}`
                      : undefined
                  }
                >
                  {crumb.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

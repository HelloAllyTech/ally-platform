import React from "react";

import { Outlet, useLocation } from "react-router-dom";

import { HUB_SEGMENTS, hubPath } from "../hubRoutes";
import { MyLists } from "./MyLists";

/**
 * The Ideas tab: My ideas on the left, and on the right either the capture box (`/product-hub`) or
 * the open idea (`/product-hub/ideas/:id`). The list stays put while ideas open beside it, so
 * moving between ideas is one click and never a trip back to a list page. Each pane scrolls on its
 * own and fills the height under the header.
 *
 * On a phone there is room for one pane: the capture box with My ideas under it, or the open idea
 * alone with a link back.
 */
export const HubWorkspace: React.FC = () => {
  const { pathname } = useLocation();
  const onIdea = pathname.startsWith(`${hubPath.home()}/${HUB_SEGMENTS.ideas}/`);
  return (
    <div data-testid="hub-workspace" className="flex flex-col md:h-full md:flex-row">
      <MyLists
        className={`md:w-[340px] md:shrink-0 md:border-r md:border-border-light lg:w-[400px] xl:w-[440px] ${
          onIdea
            ? "hidden md:flex"
            : "order-last border-t border-border-light md:order-none md:border-t-0"
        }`}
      />
      <div className="min-w-0 flex-1 md:overflow-y-auto">
        <Outlet />
      </div>
    </div>
  );
};

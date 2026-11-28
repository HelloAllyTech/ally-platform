import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

/* eslint-disable import/first */
import { ROUTES } from "@constants";

import { PmAgentRedirect } from "../PmAgentRedirect";
/* eslint-enable import/first */

const Where = () => {
  const l = useLocation();
  return <div data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</div>;
};

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path={ROUTES.PM_AGENT} element={<PmAgentRedirect />} />
        <Route path={ROUTES.ROADMAP_SUGGESTED} element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe("the PM Agent's old address", () => {
  it("opens Suggested drafts in the Roadmap and keeps the view, query and hash", () => {
    renderAt("/pm-agent?view=tracking&card=c1#top");
    expect(screen.getByTestId("where")).toHaveTextContent(
      "/roadmap/suggested?view=tracking&card=c1#top",
    );
  });

  it("opens Suggested drafts with nothing to keep", () => {
    renderAt("/pm-agent");
    expect(screen.getByTestId("where")).toHaveTextContent("/roadmap/suggested");
  });
});

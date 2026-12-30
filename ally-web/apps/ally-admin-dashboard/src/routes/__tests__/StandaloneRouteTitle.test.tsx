import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { ROUTES } from "@constants";

import { StandaloneRouteTitle } from "../StandaloneRouteTitle";

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <StandaloneRouteTitle />
    </MemoryRouter>,
  );

describe("StandaloneRouteTitle", () => {
  it("names a page outside the shell", () => {
    at(ROUTES.TERMS);
    expect(document.title).toBe("Terms · Ally Admin");
  });

  it("names the pages inside the shell that its page table lacks", () => {
    at(ROUTES.DESIGN_SYSTEM);
    expect(document.title).toBe("Design system · Ally Admin");
  });

  it("leaves every other page's title to its owner", () => {
    document.title = "Users · Ally Admin";
    at(ROUTES.USER_MANAGEMENT);
    expect(document.title).toBe("Users · Ally Admin");
  });
});

import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setTitleBrand, setTitlePage } from "../../branding/documentTitle";
import { RouteTitle } from "../components/RouteTitle";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@constants", () => ({ ROUTES: { LEARN: "/learn", HELPLINE_CHAT: "/helpline/chat/:id" } }));

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <RouteTitle />
    </MemoryRouter>,
  );

describe("RouteTitle", () => {
  beforeEach(() => {
    setTitlePage("");
    setTitleBrand("");
  });

  it("names the page before the brand", () => {
    at("/learn");
    expect(document.title).toBe("nav.tabs.learn · Ally");
  });

  it("matches a parameterised address and keeps the organization's name when it arrives", () => {
    at("/helpline/chat/42");
    setTitleBrand("Acme Helpline");
    expect(document.title).toBe("nav.tabs.helpline · Acme Helpline");
  });

  it("leaves a public page's own title alone", () => {
    document.title = "A post";
    at("/blog/a-post");
    expect(document.title).toBe("A post");
  });
});

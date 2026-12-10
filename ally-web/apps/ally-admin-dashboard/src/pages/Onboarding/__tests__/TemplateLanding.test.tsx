import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({ create: vi.fn(), mode: vi.fn() }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useCreateBlankBotDraftMutation: () => [() => ({ unwrap: () => h.create() })],
  useSetBuildModeMutation: () => [(arg: unknown) => ({ unwrap: () => h.mode(arg) })],
}));

// eslint-disable-next-line import/first
import { BUILD_COPY } from "../create/copy";
// eslint-disable-next-line import/first
import { TemplateLanding } from "../TemplateLanding";

const Where: React.FC = () => {
  const location = useLocation();
  return <div data-testid="where">{`${location.pathname}${location.search}`}</div>;
};

const renderLanding = () =>
  render(
    <React.StrictMode>
      <MemoryRouter initialEntries={["/assistants/new?start=helpline&go=1"]}>
        <Routes>
          <Route path="/assistants/new" element={<TemplateLanding templateId="helpline" />} />
          <Route path="/assistants/new/:id" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </React.StrictMode>,
  );

describe("a template picked on the Create tab: the good bot is made at the click", () => {
  beforeEach(() => {
    h.create.mockReset();
    h.mode.mockReset();
    h.mode.mockResolvedValue({ mode: "copilot", touched: true });
  });

  it("makes one draft, stores the copilot mode with a path, and opens the screen on it with the template", async () => {
    h.create.mockResolvedValue({ id: "d1", blank: true, reused: false });
    renderLanding();
    expect((await screen.findByTestId("where")).textContent).toBe(
      "/assistants/new/d1?template=helpline",
    );
    // StrictMode runs effects twice: one create still.
    expect(h.create).toHaveBeenCalledTimes(1);
    // A path touches the blank, so the next Start from scratch gets its own.
    expect(h.mode).toHaveBeenCalledWith({ id: "d1", mode: "copilot", path: "template" });
  });

  it("says plainly when the builder already holds three empty good bots, and can retry", async () => {
    h.create.mockRejectedValueOnce({
      status: 403,
      data: { errorCode: "too_many_blanks", message: "x" },
    });
    renderLanding();
    expect(await screen.findByText(BUILD_COPY.tooManyBlanks)).toBeTruthy();
    expect(h.mode).not.toHaveBeenCalled();
    h.create.mockResolvedValueOnce({ id: "d2", blank: true, reused: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: BUILD_COPY.retry }));
    });
    expect((await screen.findByTestId("where")).textContent).toBe(
      "/assistants/new/d2?template=helpline",
    );
  });
});

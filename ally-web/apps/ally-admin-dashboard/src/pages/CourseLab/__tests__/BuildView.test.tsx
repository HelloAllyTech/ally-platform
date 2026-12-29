import React from "react";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BuildView } from "../BuildView";

vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: () => ({}), subscribe: vi.fn() },
}));

const builds = vi.fn();
const build = vi.fn();
const create = vi.fn();
const say = vi.fn();
const stop = vi.fn();
vi.mock("@api", () => ({
  useGetCourseLabBuildsQuery: () => builds(),
  useGetCourseLabBuildQuery: (id: string) => build(id),
  useCreateCourseLabBuildMutation: () => [create, { isLoading: false }],
  useSayToCourseLabBuildMutation: () => [say, { isLoading: false }],
  useStopCourseLabBuildMutation: () => [stop, { isLoading: false }],
}));

const VIEW = {
  id: "b1",
  brief: "A 20-minute course on reflecting feelings for new volunteers.",
  status: "waiting",
  title: "Reflecting Feelings",
  trackId: null,
  error: null,
  report: {
    ready: false,
    estimatedMinutes: 35,
    checks: [
      { id: 1, name: "Loads cleanly", status: "pass", blocking: true, problems: [] },
      {
        id: 3,
        name: "Length fits",
        status: "fail",
        blocking: true,
        problems: ["About 35 min; the budget is 20 min"],
      },
    ],
  },
  file: null,
  turns: [
    { who: "builder", text: "Outlining first." },
    { who: "tool", text: "Wrote the course file: 2 sections, 5 items" },
    { who: "builder", text: "The outline is 15 minutes long. Shall I write the content?" },
  ],
  model: "gpt-5.4",
  inputTokens: 12000,
  outputTokens: 3000,
  passes: 4,
  maxPasses: 120,
  createdAt: "2026-12-28T05:00:00Z",
  updatedAt: "2026-12-28T05:01:00Z",
};

const SUMMARY = { ...VIEW, ready: false };

const renderView = () =>
  render(
    <MemoryRouter>
      <BuildView />
    </MemoryRouter>,
  );

describe("Course Lab Build tab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    builds.mockReturnValue({ data: [SUMMARY], isLoading: false, isError: false });
    build.mockReturnValue({ data: VIEW, isLoading: false, isError: false });
  });

  it("opens the newest build with its conversation, tool lines and checks", () => {
    renderView();
    expect(build).toHaveBeenCalledWith("b1");
    expect(screen.getByText("Outlining first.")).toBeTruthy();
    expect(screen.getByTestId("course-lab-tool-line").textContent).toContain(
      "Wrote the course file",
    );
    expect(screen.getByText("About 35 min; the budget is 20 min")).toBeTruthy();
    expect(screen.getByText("The builder is waiting for you.")).toBeTruthy();
    expect(screen.getByText("4 of 120 model steps used · 15k tokens")).toBeTruthy();
  });

  it("does not send a blank reply, and sends a real one", async () => {
    say.mockResolvedValue({ data: VIEW });
    renderView();
    const send = screen.getByRole("button", { name: "Send" });
    expect(send).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText("Reply to the builder (Ctrl+Enter to send)"), {
      target: { value: "   " },
    });
    expect(send).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText("Reply to the builder (Ctrl+Enter to send)"), {
      target: { value: "Yes, write it" },
    });
    fireEvent.click(send);
    expect(say).toHaveBeenCalledWith({ id: "b1", message: "Yes, write it" });
  });

  it("offers Stop and locks the reply box while the builder works", () => {
    build.mockReturnValue({ data: { ...VIEW, status: "working" }, isLoading: false });
    renderView();
    expect(screen.getByLabelText("Reply to the builder (Ctrl+Enter to send)")).toHaveProperty(
      "disabled",
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(stop).toHaveBeenCalledWith("b1");
  });

  it("links to the loaded draft", () => {
    build.mockReturnValue({
      data: { ...VIEW, status: "loaded", trackId: "track-9" },
      isLoading: false,
    });
    renderView();
    expect(screen.getByTestId("course-lab-build-draft").getAttribute("href")).toContain("track-9");
  });

  it("starts a build only from a brief long enough to build from", async () => {
    create.mockResolvedValue({ data: { ...VIEW, id: "b2" } });
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "New build" }));
    const start = screen.getByRole("button", { name: "Start building" });
    fireEvent.change(screen.getByLabelText("Anything else"), { target: { value: "short" } });
    expect(start).toHaveProperty("disabled", true);
    expect(screen.getByText("Write at least 20 characters.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Anything else"), {
      target: { value: "A 20-minute course on reflecting feelings." },
    });
    fireEvent.click(start);
    expect(create).toHaveBeenCalledWith({ brief: "A 20-minute course on reflecting feelings." });
  });

  it("sends the brief form's fields with the notes", async () => {
    create.mockResolvedValue({ data: { ...VIEW, id: "b3" } });
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "New build" }));
    fireEvent.change(screen.getByLabelText("Who it is for"), {
      target: { value: "New helpline volunteers" },
    });
    fireEvent.change(screen.getByLabelText("What they should be able to do afterwards"), {
      target: { value: "Reflect a caller's feeling" },
    });
    fireEvent.change(screen.getByLabelText("Time (minutes)"), { target: { value: "25" } });
    // The form alone is enough to start; the notes box can stay empty.
    const start = screen.getByRole("button", { name: "Start building" });
    expect(start).toHaveProperty("disabled", false);
    fireEvent.click(start);
    expect(create).toHaveBeenCalledWith({
      brief: "",
      fields: {
        learners: "New helpline volunteers",
        outcomes: "Reflect a caller's feeling",
        skills: undefined,
        languages: undefined,
        minutes: 25,
      },
    });
  });

  it("explains a build stopped by an error", () => {
    build.mockReturnValue({
      data: { ...VIEW, status: "failed", error: "The model did not answer in time." },
      isLoading: false,
    });
    renderView();
    expect(screen.getByText("The model did not answer in time.")).toBeTruthy();
  });
});

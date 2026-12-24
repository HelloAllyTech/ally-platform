import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { CopilotAnalysisCard, labelOf } from "../CopilotAnalysisCard";

const CAMPS = "/assistants/23a1c7f2-029b-47df-a875-19661e3be668?section=overview";

const show = (analysis: Parameters<typeof CopilotAnalysisCard>[0]["analysis"]) =>
  render(
    <MemoryRouter>
      <CopilotAnalysisCard analysis={analysis} />
    </MemoryRouter>,
  );

describe("CopilotAnalysisCard (AF3)", () => {
  it("shows the bots table with an Open link per bot", () => {
    show({
      kind: "table",
      name: "your_bots",
      title: "your_bots",
      columns: ["bot", "messages", "waiting_for_person"],
      rows: [["Sahyog Health Camps", 1210, 1]],
      total_rows: 1,
      opens: [{ bot: "Sahyog Health Camps", open: CAMPS }],
    });
    expect(screen.getByText("Your bots")).toBeTruthy();
    expect(screen.getByText("Waiting for person")).toBeTruthy();
    expect(screen.getByText("1,210")).toBeTruthy();
    const link = screen.getByTestId("copilot-analysis-open");
    expect(link.getAttribute("href")).toBe(CAMPS);
  });

  it("draws a chart as an image, never into the page", () => {
    const { container } = show({
      kind: "chart",
      name: "weekly",
      title: "Each week",
      columns: ["week", "n"],
      rows: [["W1", 4]],
      svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>',
    });
    const img = screen.getByAltText("Chart: Each week") as HTMLImageElement;
    expect(img.src.startsWith("data:image/svg+xml")).toBe(true);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("drops an Open link that is not this dashboard's bot screen", () => {
    show({
      kind: "table",
      name: "t",
      title: "t",
      columns: ["bot"],
      rows: [["X"]],
      opens: [{ bot: "X", open: "https://example.com/phish" }],
    });
    expect(screen.queryByTestId("copilot-analysis-open")).toBeNull();
  });

  it("says when a table was cut", () => {
    show({
      kind: "table",
      name: "t",
      title: "t",
      columns: ["n"],
      rows: [[1], [2]],
      total_rows: 90,
    });
    expect(screen.getByText("The first 2 of 90 rows")).toBeTruthy();
  });

  it("labels keys in words", () => {
    expect(labelOf("open_unanswered")).toBe("Open unanswered");
  });
});

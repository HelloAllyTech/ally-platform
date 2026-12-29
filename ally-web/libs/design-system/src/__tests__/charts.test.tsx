import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  AreaChart,
  ColumnChart,
  ComboChart,
  DonutChart,
  LineChart,
  ScatterChart,
  pointsFromRows,
} from "../charts";

const data = [
  { x: "Mon", y: 8, series: "Chats" },
  { x: "Tue", y: 12, series: "Chats" },
  { x: "Mon", y: 1, series: "Escalations" },
  { x: "Tue", y: 0, series: "Escalations" },
];

/** Recharts measures its container; a fixed width and height lets jsdom draw it. */
const size = { width: 400, height: 240 };

describe("charts", () => {
  it.each([
    ["line", <LineChart key="l" title="Chats" data={data} {...size} />],
    ["area", <AreaChart key="a" title="Chats" data={data} stacked {...size} />],
    ["columns", <ColumnChart key="c" title="Chats" data={data} mode="stacked" {...size} />],
    [
      "combo",
      <ComboChart
        key="m"
        title="Chats"
        data={data}
        series={{ Escalations: { kind: "line", tone: "danger" } }}
        {...size}
      />,
    ],
  ])("%s chart names itself, lists its series and carries a table of its numbers", (_n, chart) => {
    render(chart);
    expect(screen.getByRole("img", { name: "Chats" })).toBeInTheDocument();
    expect(screen.getByText("Escalations", { selector: "li" })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Chats" });
    expect(within(table).getByRole("row", { name: /Tue 12 0/ })).toBeInTheDocument();
  });

  it("uses a series label and one table column per series", () => {
    render(
      <LineChart title="Chats" data={data} series={{ Chats: { label: "All chats" } }} {...size} />,
    );
    expect(screen.getByRole("columnheader", { name: "All chats" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Escalations" })).toBeInTheDocument();
  });

  it("hides the legend for a single series unless asked", () => {
    const one = data.filter(d => d.series === "Chats");
    const { rerender } = render(<LineChart title="Chats" data={one} {...size} />);
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
    rerender(<LineChart title="Chats" data={one} legend {...size} />);
    expect(screen.getByRole("listitem")).toHaveTextContent("Chats");
  });

  it("formats numbers with the unit in the table", () => {
    render(<ColumnChart title="Rate" data={[{ x: "Mon", y: 40 }]} unit="%" {...size} />);
    expect(screen.getByRole("cell", { name: "40%" })).toBeInTheDocument();
  });

  it("says so instead of drawing an empty chart", () => {
    render(<LineChart title="Chats" data={[]} emptyMessage="Nothing yet." />);
    expect(screen.getByRole("status")).toHaveTextContent("Nothing yet.");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("scatter lists each point in its table", () => {
    render(
      <ScatterChart
        title="Score"
        xTitle="Sessions"
        yTitle="Score"
        data={[
          { x: 2, y: 61, series: "A" },
          { x: 5, y: 72, series: "B" },
        ]}
        {...size}
      />,
    );
    expect(screen.getByRole("row", { name: "A 2 61" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "B 5 72" })).toBeInTheDocument();
  });

  it("donut shows the total and each part", () => {
    render(
      <DonutChart
        title="Outcome"
        centerLabel="chats"
        data={[
          { label: "Resolved", value: 62, tone: "success" },
          { label: "Escalated", value: 9, tone: "danger" },
        ]}
        {...size}
      />,
    );
    expect(screen.getByText("71")).toBeInTheDocument();
    expect(screen.getByText("chats")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "Resolved 62" })).toBeInTheDocument();
  });
});

describe("charts: hidden title", () => {
  it("keeps the name for screen readers without showing it twice", () => {
    render(<LineChart title="Chats" hideTitle data={data} {...size} />);
    expect(screen.queryByText("Chats", { selector: "figcaption" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Chats" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Chats" })).toBeInTheDocument();
  });
});

describe("charts: axis range and second axis", () => {
  it("draws a grid line at each requested tick", () => {
    const { container } = render(
      <LineChart
        title="Score"
        data={[
          { x: "Mon", y: 72 },
          { x: "Tue", y: 80 },
        ]}
        yDomain={[0, 100]}
        yTicks={[0, 50, 100]}
        {...size}
      />,
    );
    // jsdom cannot measure text, so the ticks show as the grid lines drawn at each one.
    expect(container.querySelectorAll(".recharts-cartesian-grid-horizontal line")).toHaveLength(3);
  });

  it("draws a right-hand axis for a running total beside bars", () => {
    const { container } = render(
      <ComboChart
        title="Users"
        data={[
          { x: "Jan", y: 4, series: "New" },
          { x: "Feb", y: 6, series: "New" },
          { x: "Jan", y: 4, series: "Total" },
          { x: "Feb", y: 10, series: "Total" },
        ]}
        series={{ Total: { kind: "line", axis: "right" } }}
        yRightTitle="Total users"
        {...size}
      />,
    );
    expect(container.querySelectorAll(".recharts-yAxis").length).toBe(2);
    expect(screen.getByRole("columnheader", { name: "Total" })).toBeInTheDocument();
  });

  it("stacks areas under a line in a combo", () => {
    const { container } = render(
      <ComboChart
        title="Index"
        data={[
          { x: "Jan", y: 30, series: "A" },
          { x: "Jan", y: 20, series: "B" },
          { x: "Jan", y: 50, series: "Sum" },
        ]}
        series={{ A: { kind: "area" }, B: { kind: "area" }, Sum: { kind: "line" } }}
        {...size}
      />,
    );
    expect(container.querySelectorAll(".recharts-area").length).toBe(2);
  });
});

describe("pointsFromRows", () => {
  it("turns keyed rows into series points, lone groups into categories, and keeps gaps as gaps", () => {
    expect(
      pointsFromRows([
        { group: "Chats", key: "Mon", value: 8 },
        { group: "Chats", key: "Tue", value: null },
        { group: "English", value: 3 },
      ]),
    ).toEqual([
      { x: "Mon", y: 8, series: "Chats" },
      { x: "Tue", y: null, series: "Chats" },
      { x: "English", y: 3 },
    ]);
  });
});

describe("line chart point labels", () => {
  it("prints the label a screen asks for beside a point", () => {
    // Recharts draws labels once its entrance animation ends; reduced motion skips it.
    window.matchMedia = ((q: string) => ({
      matches: q.includes("reduce"),
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      onchange: null,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    const { container } = render(
      <LineChart
        title="Scores"
        data={data}
        pointLabel={p => (p.series === "Chats" ? { text: `n=${p.y}` } : null)}
        {...size}
      />,
    );
    const labels = [...container.querySelectorAll("text")].map(t => t.textContent);
    expect(labels).toEqual(expect.arrayContaining(["n=8", "n=12"]));
    expect(labels.some(t => t === "n=1")).toBe(false);
  });
});

describe("thresholds on sideways bars", () => {
  it("draws a vertical reference line with its label", () => {
    const { container } = render(
      <ColumnChart
        title="WER"
        horizontal
        data={[{ x: "Voice A", y: 24 }]}
        thresholds={[{ value: 20, label: "20 — warn above", tone: "warning" }]}
        {...size}
      />,
    );
    expect(container.querySelector(".recharts-reference-line")).toBeTruthy();
    expect(container.textContent).toContain("20 — warn above");
  });
});

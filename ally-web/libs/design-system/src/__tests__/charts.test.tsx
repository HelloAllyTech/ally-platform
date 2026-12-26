import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AreaChart, ColumnChart, ComboChart, DonutChart, LineChart, ScatterChart } from "../charts";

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

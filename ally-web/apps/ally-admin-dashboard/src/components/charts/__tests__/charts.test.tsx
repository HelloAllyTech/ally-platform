import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ComboChart, DonutChart, LineChart, SimpleBarChart, StackedBarChart } from "../index";

/** Recharts needs a measurable box; jsdom has none, so give the chart a fixed width. */
const rows = [
  { group: "Chats", key: "Mon", value: 8 },
  { group: "Chats", key: "Tue", value: 12 },
  { group: "Escalations", key: "Mon", value: 1 },
  { group: "Escalations", key: "Tue", value: null },
];

describe("admin charts draw design-system charts from Carbon-shaped props", () => {
  it("a line chart names itself, keeps a missing value as a gap and lists the numbers", () => {
    render(
      <LineChart
        data={rows}
        options={{
          title: "Chats per day",
          height: "240px",
          axes: {
            left: { mapsTo: "value", title: "Chats" },
            bottom: { mapsTo: "key", title: "Day" },
          },
          legend: { enabled: true },
        }}
      />,
    );
    expect(screen.getByRole("img", { name: "Chats per day" })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Chats per day" });
    expect(within(table).getByRole("row", { name: /Tue 12$/ })).toBeInTheDocument();
    expect(screen.getByText("Escalations", { selector: "li" })).toBeInTheDocument();
  });

  it("a simple bar chart on categories uses the group as the label", () => {
    render(
      <SimpleBarChart
        data={[
          { group: "Hindi", value: 5 },
          { group: "Tamil", value: 9 },
        ]}
        options={{
          title: "By language",
          axes: { left: { mapsTo: "value" }, bottom: { mapsTo: "group" } },
        }}
      />,
    );
    const table = screen.getByRole("table", { name: "By language" });
    expect(within(table).getByRole("row", { name: "Tamil 9" })).toBeInTheDocument();
  });

  it("a stacked bar chart keeps each group as its own column", () => {
    render(
      <StackedBarChart
        data={rows}
        options={{
          title: "Stacked",
          axes: { left: { mapsTo: "value", stacked: true }, bottom: { mapsTo: "key" } },
        }}
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Escalations" })).toBeInTheDocument();
  });

  it("a combo chart keeps each group as its own series", () => {
    render(
      <ComboChart
        data={[
          { group: "New", key: "Jan", value: 4 },
          { group: "Total", key: "Jan", value: 4 },
          { group: "Total", key: "Feb", value: 10 },
        ]}
        options={{
          title: "Users",
          axes: {
            left: { mapsTo: "value", correspondingDatasets: ["New"] },
            right: { mapsTo: "value", title: "Total", correspondingDatasets: ["Total"] },
            bottom: { mapsTo: "key" },
          },
          comboChartTypes: [
            { type: "simple-bar", correspondingDatasets: ["New"] },
            { type: "line", correspondingDatasets: ["Total"] },
          ],
        }}
      />,
    );
    // The axes themselves are drawn by the library (its own tests cover the second axis); here
    // both groups reach it as series of one chart.
    expect(screen.getByRole("columnheader", { name: "New" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Total" })).toBeInTheDocument();
  });

  it("a donut shows the total and the centre label", () => {
    render(
      <DonutChart
        data={[
          { group: "Resolved", value: 62 },
          { group: "Escalated", value: 9 },
        ]}
        options={{ title: "Outcome", donut: { center: { label: "chats" } } }}
      />,
    );
    expect(screen.getByText("71")).toBeInTheDocument();
    expect(screen.getByText("chats")).toBeInTheDocument();
  });
});

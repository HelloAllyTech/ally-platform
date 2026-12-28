import { beforeAll, describe, expect, it } from "vitest";

import {
  pixels,
  registerChartColours,
  toneForColour,
  translateCartesian,
  translateCombo,
  translateDonut,
  translateLine,
  translateScatter,
} from "../translate";

describe("Carbon options to library chart props", () => {
  beforeAll(() => registerChartColours({ "Brand-Blue": "accent", "ok-green": "success" }));

  it("reads pixel heights and leaves anything else to the library", () => {
    expect(pixels("300px")).toBe(300);
    expect(pixels(460)).toBe(460);
    expect(pixels("100%")).toBeUndefined();
  });

  it("maps the colours an app registered to design-system colours, and nothing else", () => {
    expect(toneForColour("brand-blue")).toBe("accent");
    expect(toneForColour("ok-green")).toBe("success");
    expect(toneForColour("never-registered")).toBeUndefined();
  });

  it("turns long-form rows into points, dropping missing values so the line shows a gap", () => {
    const t = translateCartesian(
      [
        { group: "A", key: "Mon", value: 1 },
        { group: "A", key: "Tue", value: null },
        { group: "B", key: "Mon", value: 3 },
      ],
      {
        title: "T",
        height: "240px",
        axes: {
          left: { mapsTo: "value", title: "Count", domain: [0, 10], ticks: { values: [0, 5, 10] } },
          bottom: { mapsTo: "key", title: "Day" },
        },
        color: { scale: { A: "ok-green" } },
        legend: { enabled: true },
      },
    );
    expect(t.data).toEqual([
      { x: "Mon", y: 1, series: "A" },
      { x: "Mon", y: 3, series: "B" },
    ]);
    expect(t).toMatchObject({
      title: "T",
      height: 240,
      xTitle: "Day",
      yTitle: "Count",
      yDomain: [0, 10],
      yTicks: [0, 5, 10],
      legend: true,
    });
    expect(t.series).toEqual({ A: { tone: "success" }, B: {} });
  });

  it("uses the group as the label when the bottom axis maps to it", () => {
    const t = translateCartesian([{ group: "Hindi", value: 5 }], {
      axes: { left: { mapsTo: "value" }, bottom: { mapsTo: "group" } },
    });
    expect(t.data).toEqual([{ x: "Hindi", y: 5 }]);
  });

  it("reads a horizontal bar chart: labels on the left, values along the bottom", () => {
    const t = translateCartesian(
      [{ group: "Org", value: 7 }],
      {
        axes: {
          left: { mapsTo: "group", title: "Org" },
          bottom: { mapsTo: "value", title: "Chats", domain: [0, 20] },
        },
      },
      true,
    );
    expect(t.data).toEqual([{ x: "Org", y: 7 }]);
    expect(t).toMatchObject({ xTitle: "Org", yTitle: "Chats", yDomain: [0, 20] });
  });

  it("reads labels down the left even when they map to a key rather than a group", () => {
    const t = translateCartesian(
      [{ group: "Has a chance", key: "Empathy", value: 4 }],
      {
        axes: {
          left: { mapsTo: "key", scaleType: "labels" },
          bottom: { mapsTo: "value", scaleType: "linear", title: "Learners" },
        },
      },
      true,
    );
    expect(t.data).toEqual([{ x: "Empathy", y: 4, series: "Has a chance" }]);
    expect(t.yTitle).toBe("Learners");
  });

  it("draws straight lines unless Carbon was told to curve, and keeps the dots setting", () => {
    expect(translateLine([], {}).straight).toBe(true);
    expect(translateLine([], { curve: "curveMonotoneX" }).straight).toBe(false);
    expect(translateLine([], { points: { enabled: false } }).dots).toBe(false);
  });

  it("reads thresholds from the value axis", () => {
    const t = translateCartesian([], {
      axes: { left: { mapsTo: "value", thresholds: [{ value: 5, label: "Limit" }] } },
    });
    expect(t.thresholds).toEqual([{ value: 5, label: "Limit" }]);
  });

  it("sends the running total to the right-hand axis and stacked areas under a line", () => {
    const t = translateCombo(
      [
        { group: "New", key: "Jan", value: 4 },
        { group: "Total", key: "Jan", value: 4 },
        { group: "A", key: "Jan", value: 1 },
      ],
      {
        axes: {
          left: { mapsTo: "value" },
          right: {
            mapsTo: "value",
            title: "Total users",
            ticks: { values: [0, 100] },
            correspondingDatasets: ["Total"],
          },
        },
        comboChartTypes: [
          { type: "simple-bar", correspondingDatasets: ["New"] },
          { type: "line", correspondingDatasets: ["Total"] },
          { type: "stacked-area", correspondingDatasets: ["A"] },
        ],
      },
    );
    expect(t.series).toEqual({
      New: { kind: "bar" },
      Total: { kind: "line", axis: "right" },
      A: { kind: "area" },
    });
    expect(t).toMatchObject({ yRightTitle: "Total users", yRightTicks: [0, 100] });
  });

  it("reads scatter points and a donut's parts and centre label", () => {
    expect(
      translateScatter([
        { group: "g", x: 1, y: 2 },
        { group: "g", x: 3, y: null },
      ]).data,
    ).toEqual([{ x: 1, y: 2, series: "g" }]);
    const d = translateDonut([{ group: "Done", value: 3 }], {
      donut: { center: { label: "chats" } },
      color: { scale: { Done: "ok-green" } },
    });
    expect(d).toMatchObject({
      centerLabel: "chats",
      data: [{ label: "Done", value: 3, tone: "success" }],
    });
  });
});

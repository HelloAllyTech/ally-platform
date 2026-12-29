import { describe, expect, it } from "vitest";

import {
  barProps,
  comboProps,
  donutData,
  hBarProps,
  lineProps,
  px,
  scatterPoints,
  seriesOf,
  stackedBarProps,
  timeBarProps,
  toneOf,
} from "../chartProps";
import { PALETTE } from "../chartScales";

describe("chart props", () => {
  it("keeps what each analytics colour means", () => {
    expect(toneOf(PALETTE.blue)).toBe("accent");
    expect(toneOf(PALETTE.green)).toBe("success");
    expect(toneOf(PALETTE.red)).toBe("danger");
    expect(toneOf(PALETTE.gray)).toBe("muted");
    expect(toneOf("#123456")).toBeUndefined();
  });

  it("reads a pixel height and leaves the rest to the library", () => {
    expect(px("240px")).toBe(240);
    expect(px(300)).toBe(300);
    expect(px("100%")).toBeUndefined();
  });

  it("a line chart is straight, titled for screen readers only and coloured by its scale", () => {
    const p = lineProps({
      leftTitle: "Rating",
      bottomTitle: "Week",
      colorScale: { Rating: PALETTE.blue },
      domain: [1, 5],
      dots: true,
    });
    expect(p).toMatchObject({
      title: "Rating",
      hideTitle: true,
      height: 300,
      straight: true,
      dots: true,
      yDomain: [1, 5],
      xTitle: "Week",
      yTitle: "Rating",
      series: { Rating: { tone: "accent" } },
    });
  });

  it("time bars have no legend by default, stacked bars do and stack", () => {
    const scale = { A: PALETTE.blue, B: PALETTE.teal };
    expect(timeBarProps({ colorScale: scale }).legend).toBe(false);
    const stacked = stackedBarProps({ colorScale: scale, height: "240px" });
    expect(stacked).toMatchObject({ mode: "stacked", legend: true, height: 240 });
  });

  it("category bars carry one unnamed series in the first colour", () => {
    const bars = barProps({ leftTitle: "Count", colorScale: { Spend: PALETTE.teal } });
    expect(bars.series).toEqual({ "": { label: "Count", tone: 5 } });
    const h = hBarProps({ bottomTitle: "Sessions", colorScale: {} });
    expect(h.horizontal).toBe(true);
    expect(h.yTitle).toBe("Sessions");
  });

  it("a combo draws the total as a line on the right axis", () => {
    const p = comboProps({
      barGroup: "Units",
      lineGroup: "Total",
      leftTitle: "Units",
      rightTitle: "Total units",
      colorScale: { Units: PALETTE.blue, Total: PALETTE.gray },
    });
    expect(p.series.Total).toMatchObject({ kind: "line", axis: "right", tone: "muted" });
    expect(p.series.Units).toMatchObject({ kind: "bar" });
    expect(p.yRightTitle).toBe("Total units");
  });

  it("builds series meta, donut slices and scatter points from rows", () => {
    expect(seriesOf({ A: PALETTE.red })).toEqual({ A: { tone: "danger" } });
    expect(
      donutData(
        [
          { group: "A", value: 3 },
          { group: "B", value: null },
        ],
        { A: PALETTE.green },
      ),
    ).toEqual([{ label: "A", value: 3, tone: "success" }]);
    expect(
      scatterPoints([
        { group: "g", x: 1, y: 2 },
        { group: "g", x: 3, y: null },
      ]),
    ).toEqual([{ x: 1, y: 2, series: "g" }]);
  });
});

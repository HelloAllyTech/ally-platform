import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { metricRow } from "./shelfFixture";
import { refused, shelfApi } from "./shelfMock";

vi.mock("@api/productHubShelf", async () => (await import("./shelfMock")).module());
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { MetricsSettings } = await import("../settings/Metrics");

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const openFirst = () =>
  fireEvent.click(within(screen.getAllByTestId("hub-metric")[0]).getAllByRole("button")[0]);

beforeEach(() => {
  for (const f of [shelfApi.add, shelfApi.change, shelfApi.measure, shelfApi.remove]) f.mockReset();
  shelfApi.metricsError.current = false;
  shelfApi.metrics.current = { canEdit: true, metrics: [metricRow()] };
});

describe("Settings › Metrics (12-29)", () => {
  it("with none, says what adding the first one does", () => {
    shelfApi.metrics.current = { canEdit: true, metrics: [] };
    render(<MetricsSettings />);
    expect(screen.getByTestId("hub-metrics-empty").textContent).toContain(
      "Adding the first metric switches the Hub to a shelf of three PRDs",
    );
    expect(screen.getByRole("button", { name: "Add a metric" })).toBeTruthy();
  });

  it("adds one with its first value", async () => {
    shelfApi.metrics.current = { canEdit: true, metrics: [] };
    render(<MetricsSettings />);
    press("Add a metric");
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    type(/^Name/, " Beds watered ");
    type("Unit", "%");
    fireEvent.click(screen.getByLabelText("Should go down"));
    expect(screen.queryByText("Measured on")).toBeNull();
    type("Value today", "0");
    expect(screen.getByText("Measured on")).toBeTruthy();
    press("Save");
    await waitFor(() => expect(shelfApi.add).toHaveBeenCalled());
    expect(shelfApi.add.mock.calls[0][0]).toMatchObject({
      name: "Beds watered",
      unit: "%",
      direction: "down",
      value: 0,
      measuredOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it("leaves the value out when nobody has measured it", async () => {
    render(<MetricsSettings />);
    press("Add a metric");
    type(/^Name/, "Tools lent");
    press("Save");
    await waitFor(() => expect(shelfApi.add).toHaveBeenCalled());
    expect(shelfApi.add.mock.calls[0][0]).not.toHaveProperty("value");
  });

  it("shows today's value, how it is measured and its history", () => {
    render(<MetricsSettings />);
    expect(screen.getByText("40% on 4 Jan 2027 · Should go up")).toBeTruthy();
    openFirst();
    expect(screen.getByText("Beds watered by 9 am, from the watering log.")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getByText("4 Dec 2026")).toBeTruthy();
  });

  it("adds a value and edits the metric", async () => {
    render(<MetricsSettings />);
    openFirst();
    press("Add a value");
    type("Value", "42.5");
    press("Save");
    await waitFor(() => expect(shelfApi.measure).toHaveBeenCalled());
    expect(shelfApi.measure.mock.calls[0][0]).toMatchObject({ id: "m1", value: 42.5 });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    press("Edit");
    type("Unit", "beds");
    press("Save");
    await waitFor(() => expect(shelfApi.change).toHaveBeenCalled());
    expect(shelfApi.change.mock.calls[0][0]).toMatchObject({ id: "m1", unit: "beds" });
  });

  it("lets Ally read one, once the whole rule is filled in (12-30)", async () => {
    render(<MetricsSettings />);
    press("Add a metric");
    type(/^Name/, "Active gardens");
    fireEvent.click(screen.getByLabelText("Ally, every week"));
    // Its first value is read, not typed.
    expect(screen.queryByLabelText("Value today")).toBeNull();
    const save = () => screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save().disabled).toBe(true);
    type(/^At least this many learners/, "2");
    type(/^And at least this %/, "5");
    type(/^In at least this many weeks/, "1");
    type(/^Out of the last full weeks/, "4");
    expect(screen.getByText(/at least 2 learners, and at least 5% of them/)).toBeTruthy();
    press("Save");
    await waitFor(() => expect(shelfApi.add).toHaveBeenCalled());
    expect(shelfApi.add.mock.calls[0][0]).toMatchObject({
      reading: { key: "active_orgs", people: 2, share: 5, weeks: 1, of: 4 },
    });
    expect(shelfApi.add.mock.calls[0][0]).not.toHaveProperty("value");
  });

  it("warns that a new way of counting can't be compared, and sends it only when it changed", async () => {
    render(<MetricsSettings />);
    openFirst();
    press("Edit");
    fireEvent.click(screen.getByLabelText("Ally, every week"));
    fireEvent.click(screen.getByLabelText("AI cost of a practice session ($)"));
    expect(screen.getByText(/can't be compared with the new ones/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("People, by hand"));
    press("Save");
    await waitFor(() => expect(shelfApi.change).toHaveBeenCalled());
    expect(shelfApi.change.mock.calls[0][0]).not.toHaveProperty("reading");
  });

  it("says how Ally counts it, that Ally added a value, and when there was too little to go on", () => {
    shelfApi.metrics.current = {
      canEdit: true,
      metrics: [metricRow({ reading: { key: "practice_cost" }, readProblem: "too_few" })],
    };
    render(<MetricsSettings />);
    openFirst();
    expect(
      screen.getByText(/Ally reads this every week\. What AI cost for the practice/),
    ).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Ally" })).toBeTruthy();
    expect(screen.getByText(/isn't enough use yet/)).toBeTruthy();
  });

  it("says when the strategy behind it changed, and lets you keep it (12-30)", async () => {
    const goal = {
      section: "Aims",
      statement: "New aim",
      was: "Old aim",
      changed: "changed" as const,
    };
    shelfApi.metrics.current = {
      canEdit: true,
      goals: [],
      metrics: [metricRow({ goalId: "s1", goal })],
    };
    render(<MetricsSettings />);
    // Seen without opening it.
    expect(screen.getByText(/Should go up · strategy changed/)).toBeTruthy();
    openFirst();
    expect(screen.getByText("Old aim")).toBeTruthy();
    expect(screen.getByText("New aim")).toBeTruthy();
    press("Still right");
    await waitFor(() => expect(shelfApi.change).toHaveBeenCalledWith({ id: "m1", goalId: "s1" }));
  });

  it("one the strategy no longer says has nothing to keep", () => {
    const goal = { section: null, statement: null, was: "Old aim", changed: "removed" as const };
    shelfApi.metrics.current = { canEdit: true, goals: [], metrics: [metricRow({ goal })] };
    render(<MetricsSettings />);
    openFirst();
    expect(screen.getByText(/The strategy no longer says this/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Still right" })).toBeNull();
  });

  it("asks for a new value only when people keep it and it is old", () => {
    const old = { measuredOn: "2020-01-04" };
    shelfApi.metrics.current = {
      canEdit: true,
      goals: [],
      metrics: [
        metricRow(old),
        metricRow({ ...old, id: "m2", reading: { key: "practice_cost" } }),
        metricRow({ id: "m3", measuredOn: "2099-01-04" }),
      ],
    };
    render(<MetricsSettings />);
    expect(screen.getAllByText(/needs a new value/)).toHaveLength(1);
  });

  it("warns before the last one goes, and says why it was refused", async () => {
    shelfApi.remove.mockReturnValue(refused("Someone changed this list."));
    render(<MetricsSettings />);
    openFirst();
    press("Take off the list");
    expect(screen.getByText(/goes back to how it worked before the shelf/)).toBeTruthy();
    press("Take it off");
    expect(await screen.findByText("Someone changed this list.")).toBeTruthy();
    expect(shelfApi.remove).toHaveBeenCalledWith("m1");
  });

  it("someone who can't change them reads them, history and all", () => {
    shelfApi.metrics.current = { canEdit: false, metrics: [metricRow()] };
    render(<MetricsSettings />);
    openFirst();
    expect(screen.getByText("4 Dec 2026")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add a metric" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a value" })).toBeNull();
  });

  it("a failed read never looks like an empty list", () => {
    shelfApi.metricsError.current = true;
    render(<MetricsSettings />);
    expect(screen.getByRole("alert").textContent).toContain("The metrics didn't load.");
    expect(screen.queryByTestId("hub-metrics-empty")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a metric" })).toBeNull();
  });
});

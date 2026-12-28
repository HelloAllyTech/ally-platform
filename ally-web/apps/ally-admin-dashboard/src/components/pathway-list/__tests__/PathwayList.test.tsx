import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SimulationStatus } from "@constants";
import { ScenarioPath } from "@types";

import { PathwayList } from "../PathwayList";

const course = (id: number, status: string) =>
  ({ id, title: `Course ${id}`, status, totalScenarios: 3, updatedAt: "" }) as ScenarioPath;

/** The list row holding a course's title. */
const row = (title: string) => within(screen.getByText(title).closest(".group") as HTMLElement);

describe("PathwayList archive actions (OPP-0675)", () => {
  const pathways = [course(1, SimulationStatus.ACTIVE), course(2, SimulationStatus.ARCHIVED)];

  it("offers Archive on a live course and Unarchive on an archived one", () => {
    const onArchive = vi.fn();
    const onUnarchive = vi.fn();
    render(<PathwayList pathways={pathways} onArchive={onArchive} onUnarchive={onUnarchive} />);

    const live = row("Course 1");
    expect(live.queryByRole("button", { name: "Unarchive" })).toBeNull();
    fireEvent.click(live.getByRole("button", { name: "Archive" }));
    expect(onArchive).toHaveBeenCalledWith(pathways[0]);

    const archived = row("Course 2");
    expect(archived.queryByRole("button", { name: "Archive" })).toBeNull();
    expect(archived.queryByRole("button", { name: "Unpublish" })).toBeNull();
    fireEvent.click(archived.getByRole("button", { name: "Unarchive" }));
    expect(onUnarchive).toHaveBeenCalledWith(pathways[1]);
  });

  it("pathways and cases, which pass no archive handlers, show neither", () => {
    render(<PathwayList pathways={pathways} />);
    expect(screen.queryByRole("button", { name: "Archive" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Unarchive" })).toBeNull();
  });
});

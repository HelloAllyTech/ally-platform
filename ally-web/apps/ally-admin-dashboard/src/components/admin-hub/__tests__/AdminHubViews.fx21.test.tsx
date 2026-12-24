import React from "react";

import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { AdminHub, type HubSection } from "../AdminHub";

/**
 * FX21 TA-27: the Good Bots admin's nine view labels were squeezed to single letters at 390 and cut
 * at 1440. The switcher now sits in its own row that scrolls sideways (adminHub.css), with every
 * label whole.
 */
const LABELS = [
  "Launch checklist",
  "Models and routing",
  "Model bench",
  "Costs",
  "Templates",
  "Shelf parts",
  "Suggestions",
  "Safety packs",
  "Data and retention",
];

const SECTIONS: HubSection[] = [
  { id: "overview", label: "Overview", purpose: "", allowed: () => true, views: [] },
  {
    id: "launch",
    label: "Launch",
    purpose: "Get ready.",
    allowed: () => true,
    views: LABELS.map((label, i) => ({ id: `v${i}`, label, Panel: () => <div>{label}</div> })),
  },
].map(s =>
  s.views.length ? s : { ...s, views: [{ id: "main", label: "Overview", Panel: () => null }] },
);

describe("AdminHub view switcher (TA-27)", () => {
  it("puts the switcher in its own scrolling row, with every label whole", () => {
    render(
      <MemoryRouter initialEntries={["/hub/launch"]}>
        <Routes>
          <Route
            path="/hub/:section"
            element={
              <AdminHub
                base="/hub"
                copy={{ title: "Good Bots", subtitle: "", viewsLabel: "Views", noAccessTitle: "" }}
                sections={SECTIONS}
                testId="hub"
                testIdPrefix="h"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    const row = screen.getByTestId("h-views-row");
    expect(row).toHaveClass("hub__views-row");
    LABELS.forEach(label => {
      expect(within(row).getByRole("tab", { name: label })).toHaveTextContent(label);
    });
  });
});

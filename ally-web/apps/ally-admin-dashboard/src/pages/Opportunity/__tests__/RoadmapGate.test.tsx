import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRole = vi.fn();

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoadmapMeRoleQuery: () => mockRole(),
}));

import { RoadmapGate, useRoadmapRole } from "../access/RoadmapGate";

const Role: React.FC = () => <p>role:{useRoadmapRole().role}</p>;

describe("RoadmapGate", () => {
  beforeEach(() => mockRole.mockReset());

  it("shows the fallback when the role read fails", () => {
    mockRole.mockReturnValue({
      isLoading: false,
      isError: true,
      data: undefined,
      error: { status: 403 },
    });
    render(
      <RoadmapGate fallback={<p>not found</p>}>
        <Role />
      </RoadmapGate>,
    );
    expect(screen.getByText("not found")).toBeInTheDocument();
  });

  it("shows the fallback for someone with no Roadmap role", () => {
    mockRole.mockReturnValue({ isLoading: false, isError: false, data: { role: "none", can: {} } });
    render(
      <RoadmapGate fallback={<p>not found</p>}>
        <Role />
      </RoadmapGate>,
    );
    expect(screen.getByText("not found")).toBeInTheDocument();
  });

  it("renders the page with the caller's role for a Roadmap role", () => {
    mockRole.mockReturnValue({
      isLoading: false,
      isError: false,
      data: { role: "builder", can: {} },
    });
    render(
      <RoadmapGate fallback={<p>not found</p>}>
        <Role />
      </RoadmapGate>,
    );
    expect(screen.getByText("role:builder")).toBeInTheDocument();
  });
});

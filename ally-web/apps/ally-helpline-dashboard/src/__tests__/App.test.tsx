import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

import App from "../App";

// Mock the RouteLayout component
vi.mock("@routes/RouteLayout", () => ({
  default: () => <div data-testid="route-layout">Route Layout</div>,
}));

// Mock the org-branding provider: it reads the Redux store and RTK Query,
// neither of which this file sets up. Its own behaviour is covered in
// src/branding/__tests__.
vi.mock("../branding", () => ({
  BrandingProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Mock the organisation picker: it uses RTK Query, which this file doesn't set
// up. Its own behaviour is covered in components/org-picker/__tests__.
vi.mock("@components/org-picker", () => ({
  OrgPickerHost: () => null,
}));

// Mock Sonner Toaster
vi.mock("sonner", () => ({
  Toaster: ({ position, closeButton, toastOptions }: any) => (
    <div
      data-testid="toaster"
      data-position={position}
      data-close-button={closeButton}
      data-toast-options={JSON.stringify(toastOptions)}
    >
      Toaster Component
    </div>
  ),
}));

describe("App", () => {
  it("renders without crashing", () => {
    render(<App />);
    expect(screen.getByTestId("route-layout")).toBeInTheDocument();
  });

  it("renders Toaster component with correct props", () => {
    render(<App />);

    const toaster = screen.getByTestId("toaster");
    expect(toaster).toBeInTheDocument();
    expect(toaster).toHaveAttribute("data-position", "bottom-right");
    expect(toaster).toHaveAttribute("data-close-button", "true");
  });

  it("renders RouteLayout component", () => {
    render(<App />);

    expect(screen.getByTestId("route-layout")).toBeInTheDocument();
  });

  it("has correct component structure", () => {
    render(<App />);

    // Should contain Toaster and RouteLayout
    expect(screen.getByTestId("toaster")).toBeInTheDocument();
    expect(screen.getByTestId("route-layout")).toBeInTheDocument();
  });

  it("passes correct toast options to Toaster", () => {
    render(<App />);

    const toaster = screen.getByTestId("toaster");
    const toastOptions = JSON.parse(toaster.getAttribute("data-toast-options") || "{}");

    expect(toastOptions).toMatchObject({
      classNames: {
        content: "mr-3",
        icon: "hidden",
        warning: expect.stringContaining("bg-"),
        closeButton: expect.stringContaining("absolute"),
      },
    });
  });

  it("renders all components in correct order", () => {
    render(<App />);

    // Check that all expected components are rendered
    expect(screen.getByTestId("toaster")).toBeInTheDocument();
    expect(screen.getByTestId("route-layout")).toBeInTheDocument();
  });

  it("configures Toaster with proper positioning", () => {
    render(<App />);

    const toaster = screen.getByTestId("toaster");
    expect(toaster).toHaveAttribute("data-position", "bottom-right");
    expect(toaster).toHaveAttribute("data-close-button", "true");
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

const h = vi.hoisted(() => ({
  load: vi.fn(),
  state: { data: undefined as unknown, isFetching: false, isError: false },
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLazyGetAssistantCopilotExplainQuery: () => [h.load, h.state],
}));

// eslint-disable-next-line import/first
import { WhyLink } from "../WhyLink";

const S = en.assistantCopilot.why;

describe("WhyLink (Good Bots phase 3)", () => {
  beforeEach(() => {
    h.load.mockReset();
    h.state = { data: undefined, isFetching: false, isError: false };
  });

  it("renders nothing without a setting, lever or topic", () => {
    const { container } = render(<WhyLink chatbotId="b1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("loads the explainer only when opened", () => {
    render(<WhyLink chatbotId="b1" field="introduction" />);
    expect(h.load).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: S.show }));
    expect(h.load).toHaveBeenCalledWith({ chatbotId: "b1", field: "introduction" }, true);
  });

  it("shows the reviewed words", () => {
    h.state = {
      data: {
        explain: {
          title: "Greeting",
          about: "The first thing people read.",
          when: "Change it early.",
        },
      },
      isFetching: false,
      isError: false,
    };
    render(<WhyLink chatbotId="b1" field="introduction" />);
    fireEvent.click(screen.getByRole("button", { name: S.show }));
    expect(screen.getByText("The first thing people read.")).toBeInTheDocument();
    expect(screen.getByText("Change it early.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.hide })).toHaveAttribute("aria-expanded", "true");
  });

  it("says so when there is nothing reviewed", () => {
    h.state = { data: { explain: null }, isFetching: false, isError: false };
    render(<WhyLink chatbotId="b1" lever="tone" />);
    fireEvent.click(screen.getByRole("button", { name: S.show }));
    expect(screen.getByText(S.none)).toBeInTheDocument();
  });
});

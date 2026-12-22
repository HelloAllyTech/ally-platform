import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { StatisticsChartBasis } from "@types";

import en from "../../../../i18n/locales/en.json";
import { BasisDisclosure } from "../BasisNote";
import { GlossaryContext, GLOSSARY_TERM_ORDER } from "../GlossaryContext";
import { GlossaryPanel } from "../GlossaryPanel";
import { StatCard } from "../StatCard";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key} ${JSON.stringify(options)}` : key,
  }),
}));
vi.mock("@ally-ui-mono/ui-shared", () => ({
  Button: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
  InlineNotification: () => null,
  SkeletonPlaceholder: () => null,
}));

const basis: StatisticsChartBasis = {
  counts: "scoredSessions",
  period: "allTime",
  terms: ["scoredSession", "typical", "learnersCounted"],
};

describe("the how-this-is-counted note", () => {
  it("is closed until asked, then says what, when and who", () => {
    render(
      <StatCard title="How do scores spread?" basis={basis}>
        <p>chart</p>
      </StatCard>,
    );
    expect(screen.queryByTestId("statistics-basis")).toBeNull();
    fireEvent.click(screen.getByTestId("statistics-basis-toggle"));
    const note = screen.getByTestId("statistics-basis");
    expect(note.textContent).toContain("statisticsLibrary.basis.counts.scoredSessions");
    expect(note.textContent).toContain("statisticsLibrary.basis.period.allTime");
    expect(note.textContent).toContain("statisticsLibrary.basis.who");
    fireEvent.click(screen.getByTestId("statistics-basis-toggle"));
    expect(screen.queryByTestId("statistics-basis")).toBeNull();
  });

  it("is absent on a card the backend sent no explanation for", () => {
    render(
      <StatCard title="Anything">
        <p>chart</p>
      </StatCard>,
    );
    expect(screen.queryByTestId("statistics-basis-toggle")).toBeNull();
  });

  it("lists the defined words, except the always-true 'who is counted'", () => {
    render(
      <StatCard title="t" basis={basis}>
        <p>chart</p>
      </StatCard>,
    );
    fireEvent.click(screen.getByTestId("statistics-basis-toggle"));
    expect(screen.getByTestId("statistics-basis-term-scoredSession")).toBeTruthy();
    expect(screen.getByTestId("statistics-basis-term-typical")).toBeTruthy();
    expect(screen.queryByTestId("statistics-basis-term-learnersCounted")).toBeNull();
  });

  it("opens the glossary at the word that was clicked, or at the top", () => {
    const openGlossary = vi.fn();
    render(
      <GlossaryContext.Provider value={{ openGlossary }}>
        <StatCard title="t" basis={basis}>
          <p>chart</p>
        </StatCard>
      </GlossaryContext.Provider>,
    );
    fireEvent.click(screen.getByTestId("statistics-basis-toggle"));
    fireEvent.click(screen.getByTestId("statistics-basis-more-typical"));
    expect(openGlossary).toHaveBeenLastCalledWith("typical");
    fireEvent.click(screen.getByTestId("statistics-basis-glossary"));
    expect(openGlossary).toHaveBeenLastCalledWith();
  });

  it("serves the headline tiles, which draw their own surface", () => {
    render(<BasisDisclosure basis={basis} title="Headline" />);
    expect(screen.queryByTestId("statistics-basis")).toBeNull();
    fireEvent.click(screen.getByTestId("statistics-basis-toggle"));
    expect(screen.getByTestId("statistics-basis")).toBeTruthy();
  });
});

describe("the glossary", () => {
  it("defines every word once and opens the one that was asked for", () => {
    const onClose = vi.fn();
    render(<GlossaryPanel focus="typical" onClose={onClose} />);
    GLOSSARY_TERM_ORDER.forEach(term =>
      expect(screen.getByTestId(`statistics-glossary-term-${term}`)).toBeTruthy(),
    );
    expect(screen.getByTestId("statistics-glossary-term-typical").hasAttribute("open")).toBe(true);
    expect(screen.getByTestId("statistics-glossary-term-cohort").hasAttribute("open")).toBe(false);
    fireEvent.click(screen.getByTestId("statistics-glossary-close"));
    expect(onClose).toHaveBeenCalled();
  });

  it("has English text for every word, for every count and period the backend can name", () => {
    const lib = en.statisticsLibrary as unknown as {
      glossary: { terms: Record<string, { title: string; short: string; body: string }> };
      basis: { counts: Record<string, string>; period: Record<string, string> };
    };
    expect(Object.keys(lib.glossary.terms).sort()).toEqual([...GLOSSARY_TERM_ORDER].sort());
    Object.values(lib.glossary.terms).forEach(term => {
      expect(term.title && term.short && term.body).toBeTruthy();
    });
    expect(Object.keys(lib.basis.counts).sort()).toEqual(
      [
        "activity",
        "behaviours",
        "courseAssignments",
        "courseAudience",
        "courseItems",
        "courseList",
        "learnerActivity",
        "learnerProfile",
        "ratings",
        "reviews",
        "scoredSessions",
        "skills",
      ].sort(),
    );
    expect(Object.keys(lib.basis.period).sort()).toEqual(
      ["allTime", "last90", "selected", "today"].sort(),
    );
  });
});

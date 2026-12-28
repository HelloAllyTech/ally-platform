import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../i18n/locales/en.json";
import hi from "../../../i18n/locales/hi.json";
import kn from "../../../i18n/locales/kn.json";
import mr from "../../../i18n/locales/mr.json";
import ta from "../../../i18n/locales/ta.json";
import { TrackItemType, UserRole } from "../../../types";
import { LearnerTour } from "../LearnerTour";
import { WELCOME_TOUR, isLearnerOnly, itemTourKey, tourStepKeys } from "../tours";

const tour = { open: true, close: vi.fn() };
vi.mock("../useLearnerTour", () => ({ useLearnerTour: () => tour }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { current?: number; total?: number }) =>
      key === "learnerTour.stepOf" ? `${opts?.current} of ${opts?.total}` : key,
  }),
}));

const lookup = (bundle: unknown, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], bundle);

/** OPP-0508: first-time tours for learners. */
describe("learner tours", () => {
  it("are for learners only, not anyone who also runs or reviews", () => {
    expect(isLearnerOnly({ roles: [UserRole.LEARNER] })).toBe(true);
    expect(isLearnerOnly({ role: UserRole.LEARNER })).toBe(true);
    expect(isLearnerOnly({ roles: [UserRole.LEARNER, UserRole.ADMIN] })).toBe(false);
    expect(isLearnerOnly({ roles: [UserRole.LEARNER, UserRole.PLATFORM_ADMIN] })).toBe(false);
    expect(isLearnerOnly({ roles: [UserRole.LEARNER, UserRole.SIMULATION_REVIEWER] })).toBe(false);
    expect(isLearnerOnly({ roles: [UserRole.COUNSELLOR] })).toBe(false);
    expect(isLearnerOnly(null)).toBe(false);
  });

  it("has a tour for every kind of course item, and no other", () => {
    expect(tourStepKeys(WELCOME_TOUR)).toHaveLength(4);
    Object.values(TrackItemType).forEach(type => {
      expect(tourStepKeys(itemTourKey(type))).toHaveLength(2);
    });
    expect(tourStepKeys("item:NOPE")).toBeNull();
    expect(tourStepKeys("nope")).toBeNull();
  });

  it("has every card's words, in every language", () => {
    const keys = [WELCOME_TOUR, ...Object.values(TrackItemType).map(itemTourKey)].flatMap(
      key => tourStepKeys(key) ?? [],
    );
    for (const bundle of [en, hi, mr, ta, kn]) {
      for (const key of keys) {
        expect(lookup(bundle, `${key}.title`)).toBeTruthy();
        expect(lookup(bundle, `${key}.body`)).toBeTruthy();
      }
      for (const word of ["next", "back", "skip", "done", "stepOf", "replay"]) {
        expect(lookup(bundle, `learnerTour.${word}`)).toBeTruthy();
      }
    }
  });
});

describe("LearnerTour", () => {
  beforeEach(() => {
    tour.open = true;
    tour.close = vi.fn();
  });
  afterEach(() => vi.clearAllMocks());

  it("walks forward and back, and Done marks it seen", () => {
    render(<LearnerTour tourKey={itemTourKey(TrackItemType.QUIZ)} />);
    expect(screen.getByText("learnerTour.item.QUIZ.what.title")).toBeTruthy();
    expect(screen.getByText("1 of 2")).toBeTruthy();
    expect(screen.queryByText("learnerTour.back")).toBeNull();

    fireEvent.click(screen.getByTestId("learner-tour-next"));
    expect(screen.getByText("learnerTour.item.QUIZ.how.title")).toBeTruthy();
    expect(screen.getByText("learnerTour.done")).toBeTruthy();
    expect(screen.queryByTestId("learner-tour-skip")).toBeNull();

    fireEvent.click(screen.getByText("learnerTour.back"));
    expect(screen.getByText("learnerTour.item.QUIZ.what.title")).toBeTruthy();
    expect(tour.close).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("learner-tour-next"));
    fireEvent.click(screen.getByTestId("learner-tour-next"));
    expect(tour.close).toHaveBeenCalledTimes(1);
  });

  it("Skip counts as seen", () => {
    render(<LearnerTour tourKey={WELCOME_TOUR} />);
    fireEvent.click(screen.getByTestId("learner-tour-skip"));
    expect(tour.close).toHaveBeenCalledTimes(1);
  });

  it("shows nothing when already seen, not ready, or unknown", () => {
    tour.open = false;
    const { container, rerender } = render(<LearnerTour tourKey={WELCOME_TOUR} />);
    expect(container.innerHTML).toBe("");
    tour.open = true;
    rerender(<LearnerTour tourKey={null} />);
    expect(screen.queryByTestId("learner-tour")).toBeNull();
    rerender(<LearnerTour tourKey="item:NOPE" />);
    expect(screen.queryByTestId("learner-tour")).toBeNull();
  });
});

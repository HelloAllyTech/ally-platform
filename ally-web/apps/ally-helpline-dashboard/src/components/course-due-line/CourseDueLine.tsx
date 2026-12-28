import { FC } from "react";

import { CalendarDays } from "lucide-react";
import { useTranslation } from "react-i18next";

import { courseDueState } from "./courseDue";

interface CourseDueLineProps {
  /** The organisation's due date (ISO), or null for none. */
  dueAt?: string | null;
  /** A finished course shows no due date. */
  isComplete: boolean;
  className?: string;
}

/**
 * "Due 15 Jan", "Due in 3 days", "Due today" or "Overdue · 15 Jan" (OPP-0916).
 * Renders nothing without a due date or once the course is done. Past the
 * date nothing is locked; the line only turns to the warning colour.
 */
export const CourseDueLine: FC<CourseDueLineProps> = ({ dueAt, isComplete, className = "" }) => {
  const { t, i18n } = useTranslation();
  const state = courseDueState(dueAt, isComplete);
  if (!state) return null;

  const sameYear = state.date.getFullYear() === new Date().getFullYear();
  const day = new Intl.DateTimeFormat(i18n.language || undefined, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(state.date);

  const text =
    state.kind === "overdue"
      ? t("tracks2.due.overdue", { date: day })
      : state.kind === "today"
        ? t("tracks2.due.today")
        : state.kind === "tomorrow"
          ? t("tracks2.due.tomorrow")
          : state.kind === "soon"
            ? t("tracks2.due.inDays", { count: state.days })
            : t("tracks2.due.on", { date: day });

  const urgent = state.kind === "overdue" || state.kind === "today";
  return (
    <div
      className={`inline-flex items-center gap-1 text-sm ${urgent ? "text-ds-danger font-medium" : "text-typography-700"} ${className}`}
      data-testid="course-due-line"
    >
      <CalendarDays aria-hidden className="h-3.5 w-3.5 flex-shrink-0" />
      <span>{text}</span>
    </div>
  );
};

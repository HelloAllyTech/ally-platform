import { FC } from "react";

import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { useGetMyCourseReminderQuery, useUpdateMyCourseReminderMutation } from "@api";
import { Button } from "@src/design-system-v2/adapters/Button";

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/**
 * Course reminders on the course page (OPP-1055): when the learner's organisation reminds
 * them about this course, say so (with the due date) and let them stop the reminders for this
 * course only. Nothing shows when the organisation hasn't turned reminders on.
 */
export const CourseReminderLine: FC<{ trackId: string }> = ({ trackId }) => {
  const { t } = useTranslation();
  const { data } = useGetMyCourseReminderQuery(trackId);
  const [update, { isLoading }] = useUpdateMyCourseReminderMutation();

  if (!data?.enabled) return null;

  const overdue = !!data.dueAt && new Date(data.dueAt).getTime() < Date.now();
  const status = data.optedOut
    ? t("tracks2.reminders.off")
    : data.dueAt
      ? t(overdue ? "tracks2.reminders.onOverdue" : "tracks2.reminders.onWithDue", {
          date: formatDate(data.dueAt),
        })
      : t("tracks2.reminders.on");

  const onToggle = async () => {
    try {
      await update({ trackId, optedOut: !data.optedOut }).unwrap();
    } catch {
      toast.error(t("tracks2.reminders.error"));
    }
  };

  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-2 text-sm text-typography-700"
      data-testid="course-reminder-line"
    >
      <span>{status}</span>
      <Button
        kind="ghost"
        size="sm"
        onClick={onToggle}
        disabled={isLoading}
        data-testid="course-reminder-toggle"
      >
        {data.optedOut ? t("tracks2.reminders.turnOn") : t("tracks2.reminders.stop")}
      </Button>
    </div>
  );
};
